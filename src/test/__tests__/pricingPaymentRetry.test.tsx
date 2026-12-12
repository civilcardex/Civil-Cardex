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
import { limpiarPedidoPendiente } from '../../lib/subscriptions/pendingOrder.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';

/**
 * Reintento de una orden ANULADA en /pricing (H-09): al pulsar «Intentar de nuevo» se crea
 * una orden nueva conservando modo y puestos; sin puestos guardados o si el reintento reduce
 * el cupo vigente, NO hay reintento directo (exige confirmación en la página).
 * Setup y resets replicados de pricingPaymentRecovery.test.tsx (sin estado compartido).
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

describe('PricingSuscripciones: reintento de orden anulada', () => {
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
