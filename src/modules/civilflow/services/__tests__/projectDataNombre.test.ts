import { describe, it, expect, beforeEach, vi } from 'vitest';

// Ronda 3 del plan de rendimiento: el nombre autoritativo del proyecto viaja dentro de
// get_proyecto_data ('proyecto_nombre'), así que abrir un proyecto ya NO dispara una consulta
// separada a cf_proyectos. Con backend antiguo (clave ausente) se conserva el respaldo.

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

import { loadProyectoDataConError } from '../projectDataService.ts';

const proyectoId = '11111111-1111-4111-8111-111111111111';

/** Respuesta mínima de get_proyecto_data con el nombre del proyecto. */
const snapshotCon = (nombre?: string) => ({
  proyectos: [],
  ...(nombre === undefined ? {} : { proyecto_nombre: nombre }),
  proyecto_general: null,
  pisos: [],
  materiales: {},
  profundidades: [],
  criterios: [],
  planos_meta: [],
});

/** Cadena del respaldo (consulta separada a cf_proyectos). */
function respaldo() {
  return {
    select: () => respaldo(),
    eq: () => respaldo(),
    maybeSingle: async () => ({ data: { nombre: '  ' }, error: null }),
  };
}

describe('apertura: nombre del proyecto sin consulta extra (ronda 3)', () => {
  beforeEach(() => {
    mockFrom.mockReset();
    mockRpc.mockReset();
    mockGetSession.mockReset();
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
  });

  it('con la clave nueva: CERO consultas a cf_proyectos', async () => {
    mockRpc.mockResolvedValue({
      data: snapshotCon('Nombre desde el RPC'),
      error: null,
    });
    const { data, error } = await loadProyectoDataConError(proyectoId);
    expect(error).toBeNull();
    expect(data?.nombreProyecto).toBe('Nombre desde el RPC');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('backend antiguo (clave ausente): conserva el respaldo y pone el nombre', async () => {
    mockRpc.mockResolvedValue({ data: snapshotCon(undefined), error: null });
    mockFrom.mockReturnValue(respaldo());
    const { data } = await loadProyectoDataConError(proyectoId);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    // El respaldo del fixture devuelve espacios: nombre vacío -> undefined.
    expect(data?.nombreProyecto).toBeUndefined();
  });

  it('respaldo que sí trae texto: se usa cuando el RPC no manda nombre', async () => {
    mockRpc.mockResolvedValue({ data: snapshotCon(''), error: null });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { nombre: '  Nombre viejo  ' }, error: null }),
        }),
      }),
    });
    const { data } = await loadProyectoDataConError(proyectoId);
    expect(data?.nombreProyecto).toBe('Nombre viejo');
  });

  it('un error del RPC se propaga y no inventa un proyecto vacío', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'sin red' } });
    const { data, error } = await loadProyectoDataConError(proyectoId);
    expect(data).toBeNull();
    expect(error).toBe('sin red');
  });
});
