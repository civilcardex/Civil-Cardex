// @vitest-environment jsdom
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { ReactNode } from 'react';
import { renderEnJsdom } from '../render.tsx';
import PaymentHistory from '../../components/subscriptions/PaymentHistory.tsx';

/** «Mis pagos» del perfil: filas de app_pagos con fecha, módulos, importe, ESTADO legible y
 *  «Consultar» (a /pricing?ref=…) solo para las pendientes. Fallo de lectura = vacío, no error. */

const mockFrom: Mock = vi.fn();
let mockFilas: Record<string, unknown>[] | null = [];

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: (table: string) => mockFrom(table),
    functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) },
  },
}));
vi.mock('../../context/AuthContext.tsx', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({
    user: { id: 'u-1', email: 'ana@civilcardex.com' },
    loading: false,
  }),
}));

/** Cadena from().select().eq().order().limit() que resuelve con mockFilas (o error si es null). */
function resultadoFrom() {
  const enc: Record<string, unknown> = {};
  const cuerpo =
    mockFilas === null
      ? { data: null, error: { message: 'permission denied' } }
      : { data: mockFilas, error: null };
  enc.select = () => enc;
  enc.eq = () => enc;
  enc.order = () => enc;
  enc.limit = () => enc;
  const p = Promise.resolve(cuerpo);
  return Object.assign(enc, {
    then: p.then.bind(p),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  });
}

async function montar() {
  const vista = await renderEnJsdom(
    <MemoryRouter>
      <PaymentHistory />
    </MemoryRouter>,
  );
  const flush = async () => {
    for (let i = 0; i < 4; i++) await vista.flush();
  };
  await flush();
  return { ...vista, flush };
}

beforeEach(() => {
  mockFrom.mockReset();
  mockFrom.mockImplementation(() => resultadoFrom());
  mockFilas = [];
});

describe('PaymentHistory (Mis pagos)', () => {
  it('consulta app_pagos del usuario y pinta fecha, módulos, importe y estado legible', async () => {
    // El mock devuelve las filas YA ordenadas por created_at DESC (como las entrega la BD).
    mockFilas = [
      {
        referencia: 'REF-A2',
        modulos: ['flow', 'manage'],
        periodo: 'semestral',
        monto_centavos: 24000,
        moneda: 'USD',
        estado: 'pendiente',
        created_at: '2026-12-02T10:00:00Z',
        aprobado_at: null,
      },
      {
        referencia: 'REF-A1',
        modulos: ['flow'],
        periodo: 'anual',
        monto_centavos: 25500,
        moneda: 'USD',
        estado: 'aprobado',
        created_at: '2026-12-01T15:30:00Z',
        aprobado_at: '2026-12-01T15:31:00Z',
      },
    ];
    const { container, unmount } = await montar();

    // Consulta correcta: tabla propia del usuario, más recientes primero.
    expect(mockFrom).toHaveBeenCalledWith('app_pagos');
    const tabla = container.querySelector('[aria-label="Historial de pagos"]');
    expect(tabla?.textContent).toContain('REF-A1');
    expect(tabla?.textContent).toContain('Civil Flow');
    expect(tabla?.textContent).toContain('US$255.00');
    expect(tabla?.textContent).toContain('Aprobado');
    expect(tabla?.textContent).toContain('Civil Flow + Civil Manager');
    expect(tabla?.textContent).toContain('US$240.00');
    expect(tabla?.textContent).toContain('Pendiente');
    expect(tabla?.textContent).toContain('semestral · REF-A2'); // período + referencia visible
    // Orden por created_at descendente: REF-A2 (más reciente) aparece ANTES que REF-A1.
    const texto = tabla?.textContent ?? '';
    expect(texto.indexOf('REF-A2')).toBeLessThan(texto.indexOf('REF-A1'));

    await unmount();
  });

  it('solo las pendientes llevan «Consultar» hacia /pricing?ref=…', async () => {
    mockFilas = [
      {
        referencia: 'REF-P1',
        modulos: ['flow'],
        periodo: 'mensual',
        monto_centavos: 2500,
        moneda: 'USD',
        estado: 'pendiente',
        created_at: '2026-12-02T10:00:00Z',
        aprobado_at: null,
      },
      {
        referencia: 'REF-P2',
        modulos: ['manage'],
        periodo: 'mensual',
        monto_centavos: 2500,
        moneda: 'USD',
        estado: 'anulada',
        created_at: '2026-11-30T10:00:00Z',
        aprobado_at: null,
      },
    ];
    const { container, unmount } = await montar();

    const consultar = [...container.querySelectorAll('a')].filter((a) =>
      /Consultar/.test(a.textContent ?? ''),
    );
    expect(consultar).toHaveLength(1);
    expect(consultar[0].getAttribute('href')).toBe('/pricing?ref=REF-P1');
    expect(container.textContent).toContain('Anulada');

    await unmount();
  });

  it('sin pagos: mensaje de vacío (no tabla)', async () => {
    const { container, unmount } = await montar();

    expect(container.textContent).toContain('Aún no tienes pagos registrados');
    expect(container.querySelector('[aria-label="Historial de pagos"]')).toBeNull();

    await unmount();
  });

  it('fallo de lectura: sección vacía sin error crudo (fetchPagos devuelve [])', async () => {
    mockFilas = null;
    const { container, unmount } = await montar();

    expect(container.textContent).toContain('Aún no tienes pagos registrados');

    await unmount();
  });
});
