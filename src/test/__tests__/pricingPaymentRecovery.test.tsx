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
import {
  limpiarPedidoPendiente,
  leerPedidoPendiente,
} from '../../lib/subscriptions/pendingOrder.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';

/**
 * Recuperación de la ORDEN de pago en /pricing (ronda 2 de pagos):
 *  1. orden guardada en localStorage SIN ?ref= → el banner «Verificando» reaparece (recarga);
 *  2. con ?ref= y orden pendiente, el URL NO se limpia hasta RESOLVER (antes se borraba en la
 *     primera verificación y una recarga perdía la orden);
 *  3. al aprobarse: storage + URL limpios y el mensaje aprobado sigue visible con «Activo hasta»;
 *  4. al ABRIR el checkout se guarda la orden {referencia, modulos, periodo} (onExitoso).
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

/** verificar-pago responde «anulada» (el banner muestra «Intentar de nuevo» si hay CTA). */
function mockPagoAnulado() {
  mockInvoke.mockImplementation((nombre: string) => {
    if (nombre === 'verificar-pago') {
      return Promise.resolve({
        data: { aprobado: false, estado: 'anulada', entorno: 'sandbox' },
        error: null,
      });
    }
    return Promise.resolve(RESP_PENDIENTE);
  });
}

/** Espera hasta que el banner llegue a la fase `anulada` (sondeo mock de por medio). */
async function esperarAnulada(container: HTMLElement, flush: () => Promise<void>) {
  for (let i = 0; i < 30; i++) {
    if (
      container.querySelector('[data-estado-pago]')?.getAttribute('data-estado-pago') === 'anulada'
    )
      break;
    await flush();
  }
  expect(container.querySelector('[data-estado-pago]')?.getAttribute('data-estado-pago')).toBe(
    'anulada',
  );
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

function botonPorTexto(container: HTMLElement, rx: RegExp): HTMLButtonElement | null {
  const botones = [...container.querySelectorAll('button')];
  return botones.find((b) => rx.test(b.textContent ?? '')) ?? null;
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

  it('al APROBARSE: limpia storage + URL y el mensaje aprobado sigue visible con «Activo hasta»', async () => {
    const fechaFin = new Date(Date.now() + 20 * 86_400_000).toISOString();
    mockRows = [
      { id: 1, modulo: 'flow', periodo: 'mensual', estado: 'activa', fecha_fin: fechaFin },
    ];
    mockInvoke.mockResolvedValue({
      data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' },
      error: null,
    });
    guardarPagoPendiente({ referencia: 'REF-OK', modulos: ['flow'], periodo: 'mensual' });
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-OK');

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('aprobado');
    expect(banner?.textContent).toContain('¡Pago aprobado!');
    expect(banner?.textContent).toContain('Civil Flow');
    expect(banner?.textContent).toContain('Activo hasta');
    // Orden resuelta fuera de storage; URL sin ?ref= (mismo componente montado: banner vivo).
    expect(leerPagoPendiente()).toBeNull();
    expect(rutaDe(container)).toBe('/pricing');
    await flush();

    await unmount();
  });

  it('al abrir el checkout se GUARDA la orden (referencia + módulos + período) y aparece el banner', async () => {
    mockUser = { id: 'u-1', email: 'ana@civilcardex.com' };
    mockInvoke.mockImplementation((nombre: string) => {
      if (nombre === 'crear-checkout') {
        return Promise.resolve({
          data: {
            transactionId: 'txn_01E2ETEST00000000000000000',
            referencia: 'REF-N2',
            totalCentavos: 2500,
            moneda: 'USD',
          },
          error: null,
        });
      }
      return Promise.resolve(RESP_PENDIENTE);
    });
    const { container, flush, unmount } = await montarPricing('/pricing');

    // Selecciona Civil Flow y paga (usuario con sesión → botón «Pagar ahora»).
    const tarjetaFlow = [...container.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
      (t) => t.textContent?.includes('Civil Flow'),
    );
    await act(async () => {
      tarjetaFlow?.click();
    });
    await flush();
    const pagar = botonPorTexto(container, /Pagar ahora/);
    expect(pagar?.disabled).toBe(false);
    await act(async () => {
      pagar?.click();
    });
    await flush();

    // El checkout abrió (mock de Paddle): orden registrada con la selección VIVA.
    expect(mockAbrirCheckout).toHaveBeenCalledTimes(1);
    // A-03: la orden se guarda aislada por cuenta.
    const orden = leerPagoPendiente(Date.now(), mockUser?.id ?? null);
    expect(orden?.referencia).toBe('REF-N2');
    expect(orden?.modulos).toEqual(['flow']);
    expect(orden?.periodo).toBe('mensual');
    expect(orden?.modo).toBe('individual');
    expect(orden?.puestos).toBeUndefined();
    // El borrador ya no hace falta y el banner de verificación quedó montado.
    expect(leerPedidoPendiente()).toBeNull();
    expect(bannerDe(container)?.textContent).toContain('REF-N2');
    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('verificando');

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

  it('H-09 · reintentar una anulada empresarial conserva modo y puestos en el checkout', async () => {
    mockUser = { id: 'u-1', email: 'ana@civilcardex.com' };
    mockInvoke.mockImplementation(
      (nombre: string, opciones?: { body?: { referencia?: string } }) => {
        if (nombre === 'verificar-pago') {
          // Solo la orden ORIGINAL está anulada; la nueva (REF-N2) queda pendiente: si el
          // mock la anulara también, EstadoPago resolvería y limpiaría su storage recién creado.
          const estado = opciones?.body?.referencia === 'REF-ANUL' ? 'anulada' : 'pendiente';
          return Promise.resolve({
            data: { aprobado: false, estado, entorno: 'sandbox' },
            error: null,
          });
        }
        if (nombre === 'crear-checkout') {
          return Promise.resolve({
            data: {
              transactionId: 'txn_01E2ETEST00000000000000000',
              referencia: 'REF-N2',
              totalCentavos: 6750,
              moneda: 'USD',
            },
            error: null,
          });
        }
        return Promise.resolve(RESP_PENDIENTE);
      },
    );
    guardarPagoPendiente(
      {
        referencia: 'REF-ANUL',
        modulos: ['flow'],
        periodo: 'mensual',
        modo: 'empresarial',
        puestos: { flow: 3 },
      },
      'u-1',
    );
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-ANUL');
    await esperarAnulada(container, flush);

    const reintentar = botonPorTexto(container, /Intentar de nuevo/);
    expect(reintentar).not.toBeNull();
    await act(async () => {
      reintentar?.click();
    });
    await flush();
    await flush();

    expect(mockInvoke).toHaveBeenCalledWith('crear-checkout', {
      body: expect.objectContaining({
        modulos: ['flow'],
        periodo: 'mensual',
        puestosPorModulo: { flow: 3 },
        modo: 'empresarial',
      }),
    });
    expect(mockAbrirCheckout).toHaveBeenCalledTimes(1);
    // La nueva orden también persiste modo/puestos: otro reintento conserva la orden.
    const orden = leerPagoPendiente(Date.now(), 'u-1');
    expect(orden?.referencia).toBe('REF-N2');
    expect(orden?.modo).toBe('empresarial');
    expect(orden?.puestos).toEqual({ flow: 3 });

    await unmount();
  });

  it('H-09 · anulada empresarial SIN puestos guardados no ofrece reintento directo', async () => {
    mockUser = { id: 'u-1', email: 'ana@civilcardex.com' };
    mockPagoAnulado();
    guardarPagoPendiente(
      { referencia: 'REF-SIN', modulos: ['flow'], periodo: 'mensual', modo: 'empresarial' },
      'u-1',
    );
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-SIN');
    await esperarAnulada(container, flush);

    expect(botonPorTexto(container, /Intentar de nuevo/)).toBeNull();
    expect(mockInvoke.mock.calls.some(([nombre]) => nombre === 'crear-checkout')).toBe(false);

    await unmount();
  });

  it('H-09 · reintento que reduce cupo no abre checkout directo (exige confirmación en página)', async () => {
    mockUser = { id: 'u-1', email: 'ana@civilcardex.com' };
    mockRows = [
      {
        id: 1,
        modulo: 'flow',
        periodo: 'mensual',
        estado: 'activa',
        fecha_fin: new Date(Date.now() + 20 * 86_400_000).toISOString(),
        puestos: 5,
      },
    ];
    mockPagoAnulado();
    // Orden individual (1 puesto) contra una activa empresarial de 5: reducir cupo.
    guardarPagoPendiente(
      { referencia: 'REF-RED', modulos: ['flow'], periodo: 'mensual', modo: 'individual' },
      'u-1',
    );
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-RED');
    await esperarAnulada(container, flush);

    expect(botonPorTexto(container, /Intentar de nuevo/)).toBeNull();
    expect(mockInvoke.mock.calls.some(([nombre]) => nombre === 'crear-checkout')).toBe(false);

    await unmount();
  });
});
