// @vitest-environment jsdom
/** Persistencia EP (Equipo de Presion, H-2/H-9): `loadEpDatos` devuelve `null` solo en
 *  ausencia confirmada (sin fila) y LANZA ante error real de lectura; la pantalla no
 *  hidrata (hydratedRef queda en false) y el autoguardado de 1200 ms no escribe.
 *  Ej: corte de red al abrir el EP → aviso visible, cero `save_ep_datos`. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const { mockFrom, mockRpc, mockGetSession } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
  mockGetSession: vi.fn(),
}));

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    auth: { getSession: mockGetSession },
    from: mockFrom,
    rpc: mockRpc,
  },
}));

vi.mock('../../../../utils/saveEvents.ts', () => ({ emitErrorGuardado: vi.fn() }));
vi.mock('../../../../utils/devError.ts', () => ({ devError: vi.fn() }));
vi.mock('../../../../lib/subscriptions/writeAccess.ts', () => ({
  assertWorkspaceWriteAccess: vi.fn(),
  rejectWorkspaceWrite: vi.fn(),
}));
// El reintento se conserva tal cual: el mock solo lo ejecuta una vez (sin reintentos reales).
vi.mock('../../../../utils/saveToCloud.ts', () => ({
  guardaConReintento: async (_etiqueta: string, fn: () => Promise<void>) => fn(),
}));
// La pantalla EP necesita proyecto activo y páginas livianas para el test de componente.
vi.mock('../../context/ProjectContext.tsx', () => ({
  useProyecto: () => ({ proy: { pais: 'CO' } }),
}));
vi.mock('../storageService.ts', () => ({
  getActiveProyectoId: () => 'p1',
  loadFromStorage: () => null,
  saveToStorage: vi.fn(),
}));
vi.mock('../../components/PageNav.tsx', () => ({ default: () => null }));
vi.mock('../../components/ep/EPInputPage.tsx', () => ({ default: () => null }));
vi.mock('../../components/ep/EPVerificationPage.tsx', () => ({ default: () => null }));
vi.mock('../../components/ep/EPTankPage.tsx', () => ({ default: () => null }));

import { loadEpDatos } from '../epService.ts';

type Err = { message: string; code?: string };
let fila: Record<string, unknown> | null = null;
let errorDeLectura: Err | null = null;

beforeEach(() => {
  fila = null;
  errorDeLectura = null;
  mockFrom.mockReset();
  mockRpc.mockReset();
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
  mockFrom.mockImplementation((_tabla: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: fila, error: errorDeLectura }),
      }),
    }),
  }));
  mockRpc.mockResolvedValue({ data: null, error: null });
});

describe('carga EP (Equipo de Presion)', () => {
  it('sin fila → null (ausencia confirmada, sin throw)', async () => {
    await expect(loadEpDatos('p-vacio')).resolves.toBeNull();
  });

  it('H-2: error real de lectura LANZA, no devuelve null', async () => {
    fila = { qac: '10', modo: 'red', extra: {} };
    errorDeLectura = { code: 'PGRST301', message: 'conexión perdida' };
    await expect(loadEpDatos('p1')).rejects.toThrow('conexión perdida');
  });

  it('H-2: excepción del cliente de lectura también LANZA (no se disfraza de ausencia)', async () => {
    mockFrom.mockImplementation(() => {
      throw new Error('red caída');
    });
    await expect(loadEpDatos('p1')).rejects.toThrow('red caída');
  });

  it('con fila → datos con defaults de extra (dif/margen)', async () => {
    fila = { qac: '10', modo: 'red', extra: {} };
    const datos = await loadEpDatos('p1');
    expect(datos?.qac).toBe('10');
    expect(datos?.dif).toBe('5');
  });
});

describe('H-9 EP: read fallido no hidrata ni autoguardado (1200 ms)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('diseño existente en BD, read falla, avanza el timer y NO hay save_ep_datos', async () => {
    fila = { qac: '10', modo: 'red', extra: {} };
    errorDeLectura = { code: 'PGRST301', message: 'conexión perdida' };
    vi.useFakeTimers();
    const { default: PressureEquipmentDesign } =
      await import('../../components/PressureEquipmentDesign.tsx');
    const cont = document.createElement('div');
    const root = createRoot(cont);
    try {
      await act(async () => {
        root.render(createElement(PressureEquipmentDesign));
      });
      // Aviso visible en vez de defaults editables…
      expect(cont.textContent).toContain('No se pudo cargar el diseño guardado');
      // …y tras avanzar el debounce de autoguardado (1200 ms) sigue sin haber write:
      // hydratedRef nunca se habilitó tras el fallo de lectura.
      await act(async () => {
        vi.advanceTimersByTime(10000);
      });
      expect(mockRpc).not.toHaveBeenCalledWith('save_ep_datos', expect.anything());
    } finally {
      await act(async () => root.unmount());
    }
  });
});
