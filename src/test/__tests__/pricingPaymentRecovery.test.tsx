// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { ReactNode } from 'react';
import { renderEnJsdom } from '../render.tsx';
import {
  guardarPagoPendiente,
  leerPagoPendiente,
  limpiarPagoPendiente,
} from '../../lib/subscriptions/pendingPayment.ts';
import { limpiarPedidoPendiente } from '../../lib/subscriptions/pendingOrder.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';

/**
 * Recuperación de la ORDEN de pago en /pricing: hidratación y referencia.
 *  1. orden guardada en localStorage SIN ?ref= → el banner «Verificando» reaparece (recarga);
 *  2. con ?ref= y orden pendiente, el URL NO se limpia hasta RESOLVER (antes se borraba en la
 *     primera verificación y una recarga perdía la orden);
 *  3. una referencia NUEVA no hereda módulos ni período de la orden guardada de otra compra;
 *  4. H-08: con la sesión hidratándose, la orden se relee por cuenta al llegar el usuario.
 * El reintento de anuladas vive en pricingPaymentRetry.test.tsx y la limpieza al aprobarse
 * (más el guardado al abrir el checkout) en pricingPaymentApproval.test.tsx.
 */

const mockRpc: Mock = vi.fn();
const mockInvoke: Mock = vi.fn();
const mockFrom: Mock = vi.fn();
const mockCargarPaddle: Mock = vi.fn();
const mockAbrirCheckout: Mock = vi.fn();
let mockUser: { id: string; email?: string } | null = null;
let mockAuthLoading = false;
let mockRows: SuscripcionRow[] = [];

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (table: string) => mockFrom(table),
    functions: {
      invoke: (...args: unknown[]) => mockInvoke(...args),
    },
  },
}));
vi.mock('../../lib/subscriptions/paddleCheckout.ts', () => ({
  cargarPaddle: () => mockCargarPaddle(),
  abrirCheckout: (...args: unknown[]) => mockAbrirCheckout(...args),
}));
vi.mock('../../context/AuthContext.tsx', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({ user: mockUser, loading: mockAuthLoading }),
}));
vi.mock('../../hooks/useSubscriptions.ts', () => ({
  useSuscripciones: () => ({
    rows: mockRows,
    activos: new Set(),
    loading: false,
    bloqueando: false,
    decidido: true,
  }),
}));

/** Precio LISTA (los literales del catálogo): confirmado → Pagar habilitado. */
const PRECIOS_LISTA = {
  flow: { precioMensualCentavos: 2500, precioSemestralCentavos: 15000, precioAnualCentavos: 30000 },
  manage: {
    precioMensualCentavos: 2500,
    precioSemestralCentavos: 15000,
    precioAnualCentavos: 30000,
  },
};

const RESP_PENDIENTE = {
  data: { aprobado: false, estado: 'pendiente', entorno: 'sandbox' },
  error: null,
};

/** Sonda del URL real (MemoryRouter): para probar que ?ref= NO se borra antes de resolver. */
function SondaRuta() {
  const { pathname, search } = useLocation();
  return (
    <span data-testid="ruta">
      {pathname}
      {search}
    </span>
  );
}

/** Remonta /pricing como módulo fresco: stubEnv + resetModules + import dinámico, porque
 *  el entorno se lee al cargar el módulo; el flush sondea hasta que aparece el banner. */
async function montarPricing(urlInicial = '/pricing') {
  vi.stubEnv('VITE_SUSCRIPCIONES', 'true');
  vi.resetModules();
  const { default: PricingPage } = await import('../../pages/PricingPage.tsx');
  const vista = await renderEnJsdom(
    <MemoryRouter initialEntries={[urlInicial]}>
      <SondaRuta />
      <PricingPage />
    </MemoryRouter>,
  );
  const flush = async () => {
    for (let i = 0; i < 100; i++) {
      await vista.flush();
      if (vista.container.querySelector('[data-estado-pago]')) break;
    }
  };
  await flush();
  return { ...vista, flush };
}

/** Monta con la sesión COMO AuthContext al cargar (user null + loading true) y permite
 *  hidratarla en el MISMO montaje: `hidratar(user)` fija mockUser/loading=false y fuerza
 *  un re-render vía tick de la envoltura (H-08: la orden debe releerse por cuenta). */
async function montarPricingHidratable(urlInicial = '/pricing') {
  vi.stubEnv('VITE_SUSCRIPCIONES', 'true');
  vi.resetModules();
  const { default: PricingPage } = await import('../../pages/PricingPage.tsx');
  let refrescar: () => void = () => {};
  function Envoltura() {
    const [, setTick] = useState(0);
    useEffect(() => {
      refrescar = () => setTick((t) => t + 1);
    });
    return <PricingPage />;
  }
  const vista = await renderEnJsdom(
    <MemoryRouter initialEntries={[urlInicial]}>
      <SondaRuta />
      <Envoltura />
    </MemoryRouter>,
  );
  const flush = async () => {
    for (let i = 0; i < 100; i++) {
      await vista.flush();
      if (vista.container.querySelector('[data-estado-pago]')) break;
    }
  };
  await flush();
  const hidratar = async (user: { id: string; email?: string } | null) => {
    mockUser = user;
    mockAuthLoading = false;
    await act(async () => {
      refrescar();
    });
    await flush();
  };
  return { ...vista, flush, hidratar };
}

function rutaDe(container: HTMLElement): string {
  return container.querySelector('[data-testid="ruta"]')?.textContent ?? '';
}

/** Cadena from().select().limit() que resuelve con mockRows (fetchSuscripciones del aprobado). */
function resultadoFrom(filas: unknown[]) {
  const enc: Record<string, unknown> = {};
  enc.select = () => enc;
  enc.eq = () => enc;
  enc.order = () => enc;
  enc.limit = () => enc;
  enc.maybeSingle = async () => ({ data: filas[0] ?? null, error: null });
  const p = Promise.resolve({ data: filas, error: null });
  return Object.assign(enc, {
    then: p.then.bind(p),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  });
}

function bannerDe(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[data-estado-pago]');
}

beforeEach(() => {
  mockRpc.mockReset();
  mockInvoke.mockReset();
  mockFrom.mockReset();
  mockCargarPaddle.mockReset();
  mockAbrirCheckout.mockReset();
  mockUser = null;
  mockAuthLoading = false;
  mockRows = [];
  mockRpc.mockResolvedValue({ data: PRECIOS_LISTA, error: null });
  mockInvoke.mockResolvedValue(RESP_PENDIENTE);
  mockFrom.mockImplementation(() => resultadoFrom(mockRows));
  mockCargarPaddle.mockResolvedValue({ Checkout: { open: vi.fn() } });
  limpiarPagoPendiente();
  limpiarPagoPendiente('u-1');
  limpiarPedidoPendiente();
});

afterEach(() => {
  limpiarPagoPendiente();
  limpiarPagoPendiente('u-1');
  limpiarPedidoPendiente();
  vi.unstubAllEnvs();
});

describe('PricingSuscripciones: orden de pago recuperable', () => {
  it('orden guardada SIN ?ref= (tras recargar) restaura el banner «Verificando»', async () => {
    guardarPagoPendiente({ referencia: 'REF-REC', modulos: ['flow'], periodo: 'mensual' });
    const { container, unmount } = await montarPricing('/pricing');

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('verificando');
    expect(banner?.textContent).toContain('REF-REC');
    expect(rutaDe(container)).toBe('/pricing');

    await unmount();
  });

  it('?ref= con orden pendiente: el URL NO se limpia y el banner sigue tras «recargar»', async () => {
    guardarPagoPendiente({ referencia: 'REF-U', modulos: ['flow'], periodo: 'mensual' });
    const { container, unmount } = await montarPricing('/pricing?ref=REF-U');
    expect(bannerDe(container)?.textContent).toContain('REF-U');
    await unmount();

    // «Recarga»: remonta con el mismo URL (?ref= sigue ahí — antes se borraba al instante).
    const recargada = await montarPricing('/pricing?ref=REF-U');
    expect(bannerDe(recargada.container)?.getAttribute('data-estado-pago')).toBe('verificando');
    expect(rutaDe(recargada.container)).toBe('/pricing?ref=REF-U');

    await recargada.unmount();
  });

  it('una referencia NUEVA no hereda módulos ni período de la orden guardada de otra compra', async () => {
    // Otra orden de la misma cuenta: Civil Flow anual. Abrir REF-B no debe anunciar flow/anual.
    guardarPagoPendiente({ referencia: 'REF-A', modulos: ['flow'], periodo: 'anual' });
    const { container, unmount } = await montarPricing('/pricing?ref=REF-B');
    expect(bannerDe(container)?.textContent).toContain('REF-B');
    const adoptada = leerPagoPendiente();
    expect(adoptada?.referencia).toBe('REF-B');
    expect(adoptada?.modulos).toEqual([]); // desconocidos: no se atribuyen a REF-B
    await unmount();
  });

  it('H-08 · hidratación asíncrona SIN ?ref=: al llegar el usuario se relee la orden de su cuenta', async () => {
    mockAuthLoading = true;
    mockUser = null;
    guardarPagoPendiente({ referencia: 'REF-GLOBAL', modulos: ['manage'], periodo: 'mensual' });
    guardarPagoPendiente({ referencia: 'REF-CUENTA', modulos: ['flow'], periodo: 'anual' }, 'u-1');
    const { container, hidratar, unmount } = await montarPricingHidratable('/pricing');

    await hidratar({ id: 'u-1', email: 'ana@civilcardex.com' });
    expect(bannerDe(container)?.textContent).toContain('REF-CUENTA');
    expect(bannerDe(container)?.textContent).not.toContain('REF-GLOBAL');
    expect(leerPagoPendiente(Date.now(), 'u-1')?.referencia).toBe('REF-CUENTA');

    await unmount();
  });

  it('H-08 · hidratación asíncrona CON ?ref=: mientras carga no se adopta la referencia en clave global', async () => {
    mockAuthLoading = true;
    mockUser = null;
    guardarPagoPendiente(
      {
        referencia: 'REF-REAL',
        modulos: ['flow'],
        periodo: 'anual',
        modo: 'empresarial',
        puestos: { flow: 3 },
      },
      'u-1',
    );
    const { container, hidratar, unmount } = await montarPricingHidratable('/pricing?ref=REF-REAL');

    // Con loading=true la adopción no corrió: ni clave global escrita ni orden de la
    // cuenta pisada con módulos vacíos.
    expect(leerPagoPendiente()).toBeNull();
    const duranteCarga = leerPagoPendiente(Date.now(), 'u-1');
    expect(duranteCarga?.modulos).toEqual(['flow']);
    expect(duranteCarga?.periodo).toBe('anual');

    await hidratar({ id: 'u-1', email: 'ana@civilcardex.com' });
    expect(bannerDe(container)?.textContent).toContain('REF-REAL');
    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('verificando');
    const orden = leerPagoPendiente(Date.now(), 'u-1');
    expect(orden?.modulos).toEqual(['flow']);
    expect(orden?.periodo).toBe('anual');
    expect(orden?.modo).toBe('empresarial');
    expect(orden?.puestos).toEqual({ flow: 3 });
    expect(leerPagoPendiente()).toBeNull();

    await unmount();
  });
});
