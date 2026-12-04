// @vitest-environment jsdom
import { act } from 'react';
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
  useAuth: () => ({ user: mockUser, loading: false }),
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
    for (let i = 0; i < 4; i++) await vista.flush();
  };
  await flush();
  return { ...vista, flush };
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
  mockRows = [];
  mockRpc.mockResolvedValue({ data: PRECIOS_LISTA, error: null });
  mockInvoke.mockResolvedValue(RESP_PENDIENTE);
  mockFrom.mockImplementation(() => resultadoFrom(mockRows));
  mockCargarPaddle.mockResolvedValue({ Checkout: { open: vi.fn() } });
  limpiarPagoPendiente();
  limpiarPedidoPendiente();
});

afterEach(() => {
  limpiarPagoPendiente();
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
    const orden = leerPagoPendiente();
    expect(orden?.referencia).toBe('REF-N2');
    expect(orden?.modulos).toEqual(['flow']);
    expect(orden?.periodo).toBe('mensual');
    // El borrador ya no hace falta y el banner de verificación quedó montado.
    expect(leerPedidoPendiente()).toBeNull();
    expect(bannerDe(container)?.textContent).toContain('REF-N2');
    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('verificando');

    await unmount();
  });
});
