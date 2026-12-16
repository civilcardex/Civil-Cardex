// @vitest-environment jsdom
import { act } from 'react';
import { MemoryRouter } from 'react-router';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { ReactNode } from 'react';
import { renderEnJsdom } from '../render.tsx';
import {
  guardarPedidoPendiente,
  leerPedidoPendiente,
  limpiarPedidoPendiente,
} from '../../lib/subscriptions/pendingOrder.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';

/**
 * Camino crítico de la ronda de pagos (2026-12-03) en /pricing MODO SUSCRIPCIONES:
 *  1. visitante sin sesión elige plan → el borrador (pedido pendiente) sobrevive a /login y
 *     al volver la selección está restaurada con el aviso «Recuperamos tu pedido»;
 *  2. sin precios CONFIRMADOS por app_precios el total lleva «≈ (precio de referencia)» y
 *     Pagar está deshabilitado; al confirmar, se habilita;
 *  3. ?modulo=X&tipo=renovacion siembra módulo + período actual (incluso vencido) y marca tipo;
 *  4. CheckoutModal en 409 precio_cambiado muestra «$X → $Y», reintenta UNA sola vez con el
 *     importe nuevo y llama onExitoso (limpiar borrador) SOLO al abrir Paddle.
 * El E2E completo del viaje (login real) queda anotado en e2e/checkout-mock.spec.ts para R2.
 */

const mockRpc: Mock = vi.fn();
const mockInvoke: Mock = vi.fn();
const mockCargarPaddle: Mock = vi.fn();
const mockAbrirCheckout: Mock = vi.fn();
let mockRows: SuscripcionRow[] = [];

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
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
  useAuth: () => ({ user: null, loading: false }),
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

/** Precio LISTA (los literales del catálogo): al confirmar, el total no cambia de valor. */
const PRECIOS_LISTA = {
  flow: { precioMensualCentavos: 2500, precioSemestralCentavos: 15000, precioAnualCentavos: 30000 },
  manage: {
    precioMensualCentavos: 2500,
    precioSemestralCentavos: 15000,
    precioAnualCentavos: 30000,
  },
};

const BORRADOR = {
  modulos: ['flow', 'manage'] as ('flow' | 'manage')[],
  periodo: 'semestral' as const,
  modo: 'empresarial' as const,
  puestos: { flow: 3, manage: 2 },
  tipo: 'nueva' as const,
};

/** Monta /pricing con la ronda de microtareas suficiente para effects + rpc de mentira. */
async function montarPricing(urlInicial = '/pricing') {
  vi.stubEnv('VITE_SUSCRIPCIONES', 'true');
  vi.stubEnv('VITE_SITE_TARGET', 'app');
  vi.resetModules();
  const [{ default: PricingPage }, catalogo] = await Promise.all([
    import('../../pages/PricingPage.tsx'),
    import('../../lib/subscriptions/catalog.ts'),
  ]);
  const vista = await renderEnJsdom(
    <MemoryRouter initialEntries={[urlInicial]}>
      <PricingPage />
    </MemoryRouter>,
  );
  const flush = async () => {
    for (let i = 0; i < 4; i++) await vista.flush();
  };
  await flush();
  return { ...vista, flush, catalogo };
}

function botonPorTexto(container: HTMLElement, rx: RegExp): HTMLButtonElement | null {
  const botones = [...container.querySelectorAll('button')];
  return botones.find((b) => rx.test(b.textContent ?? '')) ?? null;
}

function tarjetasModulo(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('[role="checkbox"]')];
}

function errorHttp(status: number, body: Record<string, unknown>): FunctionsHttpError {
  return new FunctionsHttpError(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

beforeEach(() => {
  mockRpc.mockReset();
  mockInvoke.mockReset();
  mockCargarPaddle.mockReset();
  mockAbrirCheckout.mockReset();
  mockRows = [];
  mockInvoke.mockResolvedValue({ data: null, error: { message: 'sin red en tests' } });
  limpiarPedidoPendiente();
});

afterEach(() => {
  limpiarPedidoPendiente();
  vi.unstubAllEnvs();
});

describe('PricingSuscripciones: borrador de compra + precios confirmados + renovación', () => {
  it('restaura el borrador (módulos, período, modo, puestos) sobre el URL y avisa; Pagar deshabilitado sin confirmación', async () => {
    // BD responde ERROR (p. ej. RPC aún sin el grant a anon): estado 'referencia'.
    mockRpc.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    guardarPedidoPendiente(BORRADOR);
    // ?modulo=manage en el URL NO debe ganar: el borrador (2 módulos) tiene prioridad.
    const { container, unmount } = await montarPricing('/pricing?modulo=manage');

    expect(container.textContent).toContain('Recuperamos tu pedido');
    const tarjetas = tarjetasModulo(container);
    expect(tarjetas).toHaveLength(2);
    for (const t of tarjetas) expect(t.getAttribute('aria-checked')).toBe('true');

    const periodoBtn = botonPorTexto(container, /^semestral/);
    expect(periodoBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Precios POR PUESTO'); // modo empresarial restaurado

    const pagar = botonPorTexto(container, /Inicia sesión y paga/);
    expect(pagar?.disabled).toBe(true);
    expect(container.textContent).toContain('≈ (precio de referencia)');
    // Total con BD aún NO confirmada: literales (flow 3 + manage 2 semestral → US$510.00).
    expect(container.textContent).toContain('US$510.00');

    // Enlace "Crear cuenta" del visitante, junto al botón de pago.
    const crearCuenta = container.querySelector<HTMLAnchorElement>('a[href="/register"]');
    expect(crearCuenta).not.toBeNull();
    expect(crearCuenta?.textContent).toContain('Crear cuenta');

    await unmount();
  });

  it('con precios confirmados: se habilita Pagar, desaparece el sufijo y el clic guarda el borrador y manda a /login', async () => {
    mockRpc.mockResolvedValue({ data: PRECIOS_LISTA, error: null });
    guardarPedidoPendiente(BORRADOR);
    const { container, flush, unmount } = await montarPricing('/pricing');

    expect(container.textContent).not.toContain('precio de referencia');
    expect(mockRpc).toHaveBeenCalledWith('obtener_catalogo');
    const pagar = botonPorTexto(container, /Inicia sesión y paga/);
    expect(pagar?.disabled).toBe(false);

    await act(async () => {
      pagar?.click();
    });
    await flush();

    // pagar() sin sesión: borrador re-guardado con la selección VIVA y destino /login.
    const pedido = leerPedidoPendiente();
    expect(pedido?.modulos).toEqual(['flow', 'manage']);
    expect(pedido?.periodo).toBe('semestral');
    expect(pedido?.modo).toBe('empresarial');
    expect(pedido?.puestos).toEqual({ flow: 3, manage: 2 });
    expect(pedido?.tipo).toBe('nueva');

    await unmount();
  });

  it('?modulo=flow&tipo=renovacion siembra módulo + período actual (incluso fila vencida) y guarda tipo renovacion', async () => {
    mockRpc.mockResolvedValue({ data: PRECIOS_LISTA, error: null });
    mockRows = [
      {
        id: 7,
        modulo: 'flow',
        periodo: 'anual',
        estado: 'activa',
        fecha_fin: new Date(Date.now() - 86_400_000).toISOString(), // vencida ayer
      },
    ];
    const { container, flush, unmount } = await montarPricing(
      '/pricing?modulo=flow&tipo=renovacion',
    );

    const anualBtn = botonPorTexto(container, /^anual/);
    expect(anualBtn?.getAttribute('aria-pressed')).toBe('true');

    const pagar = botonPorTexto(container, /Inicia sesión y paga/);
    expect(pagar?.disabled).toBe(false);
    await act(async () => {
      pagar?.click();
    });
    await flush();

    const guardado = leerPedidoPendiente();
    expect(guardado?.modulos).toEqual(['flow']);
    expect(guardado?.periodo).toBe('anual');
    expect(guardado?.tipo).toBe('renovacion');

    await unmount();
  });

  it('sin borrador no hay aviso de recuperación y el URL sigue sembrando la selección', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    const { container, unmount } = await montarPricing('/pricing?modulo=flow');

    expect(container.textContent).not.toContain('Recuperamos tu pedido');
    const tarjetas = tarjetasModulo(container);
    const flow = tarjetas.find((t) => t.textContent?.includes('Civil Flow'));
    const manage = tarjetas.find((t) => t.textContent?.includes('Civil Manager'));
    expect(flow?.getAttribute('aria-checked')).toBe('true');
    expect(manage?.getAttribute('aria-checked')).toBe('false');

    await unmount();
  });
});

describe('CheckoutModal: confirmación 409 precio_cambiado y limpieza en éxito', () => {
  it('en 409 muestra "$X → $Y", reintenta con el total nuevo y llama onExitoso solo al abrir Paddle', async () => {
    vi.resetModules();
    const { default: CheckoutModal } =
      await import('../../components/subscriptions/CheckoutModal.tsx');
    mockRpc.mockResolvedValue({ data: PRECIOS_LISTA, error: null });
    mockInvoke
      .mockResolvedValueOnce({
        data: null,
        error: errorHttp(409, {
          error: 'precio_cambiado',
          totalCentavos: 3000,
          moneda: 'USD',
        }),
      })
      .mockResolvedValueOnce({
        data: {
          transactionId: 'txn_01aaaaaaaaaaaaaaaaaaaaaaaa',
          referencia: 'ref-ok-1',
          totalCentavos: 3000,
          moneda: 'USD',
        },
        error: null,
      });
    mockCargarPaddle.mockResolvedValue({ Checkout: { open: vi.fn() } });
    const onExitoso = vi.fn();
    const onClose = vi.fn();

    const { container, flush, unmount } = await renderEnJsdom(
      <CheckoutModal
        open
        onClose={onClose}
        onExitoso={onExitoso}
        email="ana@civilcardex.com"
        modulos={['flow']}
        periodo="mensual"
        importeEsperadoCentavos={2500}
      />,
    );
    for (let i = 0; i < 4; i++) await flush();

    // Primer intento: envió 2500, recibió 409 → aviso exacto y onExitoso aún NO llamado.
    expect(mockInvoke).toHaveBeenCalledWith('crear-checkout', {
      body: {
        modulos: ['flow'],
        periodo: 'mensual',
        puestosPorModulo: {},
        importeEsperadoCentavos: 2500,
      },
    });
    expect(container.textContent).toContain(
      'El precio cambió: US$25.00 → US$30.00. Confirma para continuar.',
    );
    expect(onExitoso).not.toHaveBeenCalled();

    // Confirmación del usuario: reintenta con 3000 → éxito → abre Paddle y limpia borrador.
    const confirmar = botonPorTexto(container, /Confirmar y continuar/);
    expect(confirmar).not.toBeNull();
    await act(async () => {
      confirmar?.click();
    });
    for (let i = 0; i < 4; i++) await flush();

    expect(mockInvoke).toHaveBeenNthCalledWith(2, 'crear-checkout', {
      body: {
        modulos: ['flow'],
        periodo: 'mensual',
        puestosPorModulo: {},
        importeEsperadoCentavos: 3000,
      },
    });
    expect(mockAbrirCheckout).toHaveBeenCalledTimes(1);
    expect(onExitoso).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    await unmount();
  });

  it('un segundo 409 consecutivo corta el bucle (máx 1 re-confirmación) y no llama onExitoso', async () => {
    vi.resetModules();
    const { default: CheckoutModal } =
      await import('../../components/subscriptions/CheckoutModal.tsx');
    mockRpc.mockResolvedValue({ data: PRECIOS_LISTA, error: null });
    mockInvoke
      .mockResolvedValueOnce({
        data: null,
        error: errorHttp(409, { error: 'precio_cambiado', totalCentavos: 3000, moneda: 'USD' }),
      })
      .mockResolvedValueOnce({
        data: null,
        error: errorHttp(409, { error: 'precio_cambiado', totalCentavos: 3500, moneda: 'USD' }),
      });
    const onExitoso = vi.fn();

    const { container, flush, unmount } = await renderEnJsdom(
      <CheckoutModal
        open
        onClose={() => {}}
        onExitoso={onExitoso}
        modulos={['flow']}
        periodo="mensual"
        importeEsperadoCentavos={2500}
      />,
    );
    for (let i = 0; i < 4; i++) await flush();
    const confirmar = botonPorTexto(container, /Confirmar y continuar/);
    await act(async () => {
      confirmar?.click();
    });
    for (let i = 0; i < 4; i++) await flush();

    expect(container.textContent).toContain('volvió a cambiar');
    expect(botonPorTexto(container, /Confirmar y continuar/)).toBeNull();
    expect(onExitoso).not.toHaveBeenCalled();

    await unmount();
  });

  it('error HTTP 400 venta_manual lee el JSON en una sola pasada y muestra el mensaje específico', async () => {
    vi.resetModules();
    const { default: CheckoutModal } =
      await import('../../components/subscriptions/CheckoutModal.tsx');
    mockInvoke.mockResolvedValueOnce({
      data: null,
      error: errorHttp(400, { error: 'venta_manual' }),
    });

    const { container, flush, unmount } = await renderEnJsdom(
      <CheckoutModal
        open
        onClose={() => {}}
        modulos={['flow']}
        periodo="mensual"
        importeEsperadoCentavos={2500}
      />,
    );
    for (let i = 0; i < 4; i++) await flush();

    expect(container.textContent).toContain('25 o más puestos');
    await unmount();
  });
});
