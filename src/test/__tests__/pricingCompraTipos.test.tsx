// @vitest-environment jsdom
import { act } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { ReactNode } from 'react';
import { renderEnJsdom } from '../render.tsx';
import { limpiarPedidoPendiente } from '../../lib/subscriptions/pendingOrder.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';

/**
 * Tipos de compra en /pricing (ronda compra-tipos, 2026-12-03): con una suscripción ACTIVA,
 *  1. empresarial activa (3) + pedido empresarial con puestos iguales → «Renovación»;
 *  2. empresarial activa (3) + pedido con MÁS puestos → «Ampliación (prorrateada hasta …)»,
 *     aviso del prorrateo y total = solo puestos adicionales a los días restantes;
 *  3. empresarial activa (5) + pedido INDIVIDUAL (cruce de modalidad) → aviso de CAMBIO DE
 *     PLAN con efecto hoy + reducción de cupo que exige el checkbox «Entiendo el efecto»;
 *  4. sin suscripción activa → compra normal (sin etiquetas de tipo).
 */

const mockRpc: Mock = vi.fn();
const mockInvoke: Mock = vi.fn();
const mockCargarPaddle: Mock = vi.fn();
const mockAbrirCheckout: Mock = vi.fn();
let mockRows: SuscripcionRow[] = [];
let mockUser: { id: string } | null = null;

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

/** Precio LISTA: BD confirma los literales, así que el total es determinista. */
const PRECIOS_LISTA = {
  flow: { precioMensualCentavos: 2500, precioSemestralCentavos: 15000, precioAnualCentavos: 30000 },
  manage: {
    precioMensualCentavos: 2500,
    precioSemestralCentavos: 15000,
    precioAnualCentavos: 30000,
  },
};

/** Activa empresarial de manage con N puestos que vence en D días (para el prorrateo). */
function filaEmpresarial(puestos: number, dias: number): SuscripcionRow {
  return {
    id: 1,
    modulo: 'manage',
    periodo: 'mensual',
    estado: 'activa',
    fecha_fin: new Date(Date.now() + dias * 86_400_000).toISOString(),
    puestos,
  };
}

async function montarPricing(ruta = '/pricing') {
  vi.stubEnv('VITE_SUSCRIPCIONES', 'true');
  vi.resetModules();
  const { default: PricingPage } = await import('../../pages/PricingPage.tsx');
  const vista = await renderEnJsdom(
    <MemoryRouter initialEntries={[ruta]}>
      <PricingPage />
    </MemoryRouter>,
  );
  const flush = async () => {
    for (let i = 0; i < 4; i++) await vista.flush();
  };
  await flush();
  return { ...vista, flush };
}

function botonPorTexto(container: HTMLElement, rx: RegExp): HTMLButtonElement | null {
  const botones = [...container.querySelectorAll('button')];
  return botones.find((b) => rx.test(b.textContent ?? '')) ?? null;
}

/** Botón por aria-label (los steppers de puestos son iconos «+»/«−» con etiqueta). */
function botonPorAria(container: HTMLElement, rx: RegExp): HTMLButtonElement | null {
  const botones = [...container.querySelectorAll('button')];
  return botones.find((b) => rx.test(b.getAttribute('aria-label') ?? '')) ?? null;
}

function tarjetaModulo(container: HTMLElement, nombre: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>('[role="checkbox"]')].find((t) =>
    t.textContent?.includes(nombre),
  );
}

beforeEach(() => {
  mockRpc.mockReset();
  mockInvoke.mockReset();
  mockCargarPaddle.mockReset();
  mockAbrirCheckout.mockReset();
  mockRows = [];
  mockUser = null;
  mockRpc.mockImplementation(async (nombre: string) => {
    if (nombre !== 'equipo_suscripcion') return { data: PRECIOS_LISTA, error: null };
    const fila = mockRows[0];
    return {
      data: fila
        ? {
            cupo: fila.puestos,
            fecha_fin: fila.fecha_fin,
            fin_ampliacion: fila.fecha_fin,
            miembros: [{ user_id: 'miembro-1' }, { user_id: 'miembro-2' }],
          }
        : null,
      error: null,
    };
  });
  mockInvoke.mockResolvedValue({ data: null, error: { message: 'sin red en tests' } });
  limpiarPedidoPendiente();
});

describe('PricingSuscripciones: tipos de compra (renovación / ampliación / cambio de plan)', () => {
  it('empresarial activa (3) + pedido empresarial con puestos iguales → Renovación', async () => {
    mockRows = [filaEmpresarial(3, 20)];
    const { container, flush, unmount } = await montarPricing();

    // Activa empresarial → modo EMPRESARIAL (mismo plan), 3 puestos y seleccionar manage.
    await act(async () => {
      botonPorTexto(container, /^empresarial/)?.click();
    });
    await flush();
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        botonPorAria(container, /Más puestos de Civil Manager/)?.click();
      });
      await flush();
    }
    await act(async () => {
      tarjetaModulo(container, 'Civil Manager')?.click();
    });
    await flush();

    expect(container.textContent).toContain('Renovación');
    expect(container.textContent).not.toContain('Ampliación');
    expect(container.textContent).not.toContain('Cambio de plan');
    expect(container.querySelector('[data-testid="aviso-reduccion"]')).toBeNull();

    await unmount();
  });

  it('empresarial activa (3) + 5 puestos → «Ampliación (prorrateada hasta …)» y total prorrateado', async () => {
    mockRows = [filaEmpresarial(3, 15)]; // mitad exacta del período mensual (30 días)
    const { container, flush, unmount } = await montarPricing();

    await act(async () => {
      botonPorTexto(container, /^empresarial/)?.click();
    });
    await flush();
    await act(async () => {
      tarjetaModulo(container, 'Civil Manager')?.click();
    });
    await flush();
    // 1 → 5 puestos con el stepper (4 clics en «Más puestos de Civil Manager»).
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        botonPorAria(container, /Más puestos de Civil Manager/)?.click();
      });
      await flush();
    }

    expect(container.textContent).toContain('Ampliación (prorrateada hasta');
    expect(container.textContent).toContain('hora de Bogotá');
    expect(container.textContent).toContain('de 3 a 5 puestos');
    // Prorrateo: 15/30 × US$25.00 = US$12.50 por cada uno de los 2 puestos adicionales
    // → 2500 × (1 − 0.15 volumen por 5 puestos) = US$21.25.
    expect(container.textContent).toContain('US$21.25');
    expect(container.textContent).not.toContain('Cambio de plan');

    await unmount();
  });

  it('empresarial activa (5) + pedido individual → aviso de cambio de plan y bloqueo por reducción', async () => {
    mockRows = [filaEmpresarial(5, 20)];
    const { container, flush, unmount } = await montarPricing();

    // Modo INDIVIDUAL (por defecto) con una activa empresarial: el cruce es cambio de plan.
    await act(async () => {
      tarjetaModulo(container, 'Civil Manager')?.click();
    });
    await flush();

    expect(container.textContent).toContain('Cambio de plan para Civil Manager');
    expect(container.textContent).toContain('El cambio se aplica al aprobarse el pago');
    expect(container.textContent).toContain('Cambio de plan (al confirmar el pago)');
    // Reducción (5 → 1): aviso de asientos y Pagar BLOQUEADO sin confirmación.
    expect(container.textContent).toContain('2 miembros quedarán sin puesto por cupo');
    const pagar = botonPorTexto(container, /Inicia sesión y paga/);
    expect(pagar?.disabled).toBe(true);

    // Marcar «Entiendo el efecto» habilita Pagar.
    const checkbox = container.querySelector<HTMLInputElement>(
      '[data-testid="aviso-reduccion"] input[type="checkbox"]',
    );
    expect(checkbox).not.toBeNull();
    await act(async () => {
      checkbox?.click();
    });
    await flush();
    expect(botonPorTexto(container, /Inicia sesión y paga/)?.disabled).toBe(false);

    await unmount();
  });

  it('abre una ampliación desde Equipo con el módulo, el cupo efectivo y la fecha ya seleccionados', async () => {
    mockUser = { id: 'titular' };
    mockRows = [filaEmpresarial(3, 15)];
    const { container, unmount } = await montarPricing('/pricing?modulo=manage&tipo=ampliacion');
    expect(container.textContent).toContain('Ampliación de Civil Manager de 3 a 4 puestos');
    expect(container.textContent).toContain('hora de Bogotá');
    expect(botonPorTexto(container, /Pagar ahora/)?.disabled).toBe(false);
    await act(async () => botonPorAria(container, /Más puestos de Civil Manager/)?.click());
    expect(container.textContent).toContain('Ampliación de Civil Manager de 3 a 5 puestos');
    await unmount();
  });

  it('sin suscripción activa NO hay etiquetas de tipo ni aviso de reducción (compra normal)', async () => {
    mockRows = [];
    const { container, flush, unmount } = await montarPricing();
    await act(async () => {
      tarjetaModulo(container, 'Civil Flow')?.click();
    });
    await flush();

    expect(container.textContent).not.toContain('Renovación');
    expect(container.textContent).not.toContain('Ampliación');
    expect(container.textContent).not.toContain('Cambio de plan');
    expect(container.querySelector('[data-testid="aviso-reduccion"]')).toBeNull();
    const pagar = botonPorTexto(container, /Inicia sesión y paga/);
    expect(pagar?.disabled).toBe(false);

    await unmount();
  });
});
