import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, vi, type Mock } from 'vitest';
import type { ReactNode } from 'react';
import { renderEnJsdom } from '../render.tsx';
import { limpiarPagoPendiente } from '../../lib/subscriptions/pendingPayment.ts';
import { limpiarPedidoPendiente } from '../../lib/subscriptions/pendingOrder.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';

/** Las tres suites reinstalan el estado antes de cada compra. Por ejemplo, una aprobación no deja una sesión activa en el siguiente caso. */
const mockRpc: Mock = vi.fn();
export const mockInvoke: Mock = vi.fn();
const mockFrom: Mock = vi.fn();
const mockCargarPaddle: Mock = vi.fn();
export const mockAbrirCheckout: Mock = vi.fn();
export const sesion: {
  user: { id: string; email?: string } | null;
  loading: boolean;
  rows: SuscripcionRow[];
} = { user: null, loading: false, rows: [] };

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
  useAuth: () => ({ user: sesion.user, loading: sesion.loading }),
}));
vi.mock('../../hooks/useSubscriptions.ts', () => ({
  useSuscripciones: () => ({
    rows: sesion.rows,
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

export const RESP_PENDIENTE = {
  data: { aprobado: false, estado: 'pendiente', entorno: 'sandbox' },
  error: null,
};

/** Sonda del URL real (MemoryRouter): para probar que ?ref= NO se borra antes de resolver. */
export function SondaRuta() {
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
export async function montarPricing(urlInicial = '/pricing') {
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

export function rutaDe(container: HTMLElement): string {
  return container.querySelector('[data-testid="ruta"]')?.textContent ?? '';
}

/** Cadena from().select().limit() que resuelve con sesion.rows (fetchSuscripciones del aprobado). */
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

export function bannerDe(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[data-estado-pago]');
}

export function botonPorTexto(container: HTMLElement, rx: RegExp): HTMLButtonElement | null {
  const botones = [...container.querySelectorAll('button')];
  return botones.find((b) => rx.test(b.textContent ?? '')) ?? null;
}

beforeEach(() => {
  mockRpc.mockReset();
  mockInvoke.mockReset();
  mockFrom.mockReset();
  mockCargarPaddle.mockReset();
  mockAbrirCheckout.mockReset();
  sesion.user = null;
  sesion.loading = false;
  sesion.rows = [];
  mockRpc.mockResolvedValue({ data: PRECIOS_LISTA, error: null });
  mockInvoke.mockResolvedValue(RESP_PENDIENTE);
  mockFrom.mockImplementation(() => resultadoFrom(sesion.rows));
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
