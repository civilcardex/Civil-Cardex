import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cmPatchDePresupuestos,
  cmPendientesDe,
  fijarBaseCm,
  saveToSupabase,
  superponerPresupuestos,
} from '../storage/rpc.ts';
import { defaultState } from '../storage.ts';
import type { CivilManagerState } from '../types.ts';
import type { CmStorageScope } from '../storage/session.ts';

const scope: CmStorageScope = { userId: 'u1', proyectoId: '11111111-1111-4111-8111-111111111111' };
const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc } }));
vi.mock('../storage/session.ts', () => ({
  cmScopeKey: (value: CmStorageScope) => `${value.userId}:${value.proyectoId}`,
  captureCmScope: async () => scope,
}));

/** 20 presupuestos (el escenario de la auditoría). Cambiar una celda manda UNA fila. */
function estadoCon(cantidad: number, itemsPorPresupuesto = 1): CivilManagerState {
  const state = defaultState();
  state.presupuestos = Array.from({ length: cantidad }, (_, i) => ({
    id: `P${i}`,
    codigo: `B${i}`,
    nombre: `Presupuesto ${i}`,
    items: Array.from({ length: itemsPorPresupuesto }, (_, j) => ({
      id: `it-${j}`,
      descripcion: 'Item de obra',
      cantidad: 1,
      precio: 10,
    })),
  })) as unknown as CivilManagerState['presupuestos'];
  return state;
}

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  fijarBaseCm(scope, null);
});

describe('parche de presupuestos por ID (ronda 1)', () => {
  it('una celda editada produce un upsert y cero borrados; sin base manda la lista completa', () => {
    const estado = estadoCon(20);
    const sinBase = cmPatchDePresupuestos(
      estado.presupuestos as unknown as Record<string, unknown>[],
      null,
    );
    expect(sinBase.upserts).toHaveLength(20);
    expect(sinBase.deleteIds).toEqual([]);

    const base = estadoCon(20);
    const cambiado = estadoCon(20);
    cambiado.presupuestos[7].items[0].cantidad = 99;
    const patch = cmPatchDePresupuestos(
      cambiado.presupuestos as unknown as Record<string, unknown>[],
      base.presupuestos as unknown as Record<string, unknown>[],
    );
    expect(patch.upserts.map((p) => p.id)).toEqual(['P7']);
    expect(patch.deleteIds).toEqual([]);
  });

  it('20 presupuestos × 1.000 ítems: una celda enviada cabe en el presupuesto de ≤110 KiB', () => {
    const base = estadoCon(20, 1000);
    const cambiado = structuredClone(base);
    cambiado.presupuestos[7].items[0].cantidad = 99;
    const patch = cmPatchDePresupuestos(
      cambiado.presupuestos as unknown as Record<string, unknown>[],
      base.presupuestos as unknown as Record<string, unknown>[],
    );
    const bytesPatch = Buffer.byteLength(JSON.stringify(patch), 'utf8');
    const bytesCompletos = Buffer.byteLength(JSON.stringify(cambiado.presupuestos), 'utf8');
    console.log(
      `[ronda 1] 20×1000: parche ${(bytesPatch / 1024).toFixed(1)} KiB vs lista completa ${(bytesCompletos / 1024).toFixed(1)} KiB`,
    );
    expect(patch.upserts).toHaveLength(1);
    expect(bytesPatch).toBeLessThanOrEqual(110 * 1024);
    expect(bytesPatch / bytesCompletos).toBeLessThan(0.3);
  });

  it('un borrado se expresa por ID y una reordenación no produce upserts', () => {
    const base = estadoCon(3);
    const sinUno = estadoCon(3);
    sinUno.presupuestos.splice(1, 1);
    const patch = cmPatchDePresupuestos(
      sinUno.presupuestos as unknown as Record<string, unknown>[],
      base.presupuestos as unknown as Record<string, unknown>[],
    );
    expect(patch.upserts).toEqual([]);
    expect(patch.deleteIds).toEqual(['P1']);

    const reordenado = estadoCon(3);
    reordenado.presupuestos = [
      ...reordenado.presupuestos,
    ].reverse() as unknown as CivilManagerState['presupuestos'];
    expect(
      cmPatchDePresupuestos(
        reordenado.presupuestos as unknown as Record<string, unknown>[],
        base.presupuestos as unknown as Record<string, unknown>[],
      ),
    ).toMatchObject({ upserts: [], deleteIds: [] });
  });

  it('reordenar presupuestos no marca pendiente fantasma y un cambio real sí marca presupuestos', () => {
    const base = estadoCon(3);
    fijarBaseCm(scope, base);

    const reordenado = structuredClone(base);
    reordenado.presupuestos = [
      ...reordenado.presupuestos,
    ].reverse() as unknown as CivilManagerState['presupuestos'];
    expect(cmPendientesDe(scope, reordenado)).toEqual([]);

    const conCambio = structuredClone(base);
    conCambio.presupuestos[0].items[0].cantidad = 99;
    expect(cmPendientesDe(scope, conCambio)).toEqual(['presupuestos']);
  });

  it('guarda por RPC de parche: p_state NO trae presupuestos y la base avanza solo por ID', async () => {
    const base = estadoCon(20);
    fijarBaseCm(scope, base);
    const cambiado = structuredClone(base);
    cambiado.presupuestos[7].items[0].cantidad = 99;

    const enviadas = await saveToSupabase(cambiado, scope);
    expect(enviadas).toEqual(['presupuestos']);
    const llamadas = rpc.mock.calls.filter(([fn]) => fn === 'cm_patch_state');
    expect(llamadas).toHaveLength(1);
    const [, args] = llamadas[0];
    expect('presupuestos' in args.p_state).toBe(false);
    expect(args.p_patch.presupuestos.upserts).toHaveLength(1);
    expect(args.p_patch.presupuestos.deleteIds).toEqual([]);
    expect(rpc.mock.calls.some(([fn]) => fn === 'cm_save_project_state')).toBe(false);

    // El mismo estado ya está confirmado: no hay segundo envío.
    await saveToSupabase(cambiado, scope);
    expect(rpc.mock.calls.filter(([fn]) => fn === 'cm_patch_state')).toHaveLength(1);
  });

  it('un error de permisos en el parche NO se reinterpreta como lista completa', async () => {
    const base = estadoCon(2);
    fijarBaseCm(scope, base);
    const cambiado = estadoCon(2);
    cambiado.presupuestos[0].items[0].cantidad = 42;
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'no_autorizado' } });
    await expect(saveToSupabase(cambiado, scope)).rejects.toThrow(/no_autorizado/);
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual(['cm_patch_state']);
  });

  it('backend sin la RPC de parche cae al protocolo anterior sin perder el guardado', async () => {
    // Módulo fresco: la detección de disponibilidad empieza en null otra vez.
    vi.resetModules();
    const modulo = await import('../storage/rpc.ts');
    const base = estadoCon(1);
    modulo.fijarBaseCm(scope, base);
    const cambiado = structuredClone(base);
    cambiado.presupuestos[0].items[0].cantidad = 7;
    rpc.mockReset();
    rpc.mockImplementation(async (fn: string) =>
      fn === 'cm_patch_state'
        ? {
            data: null,
            error: {
              code: 'PGRST202',
              message: 'Could not find the function public.cm_patch_state',
            },
          }
        : fn === 'cm_save_project_state_patch'
          ? {
              data: null,
              error: {
                code: 'PGRST202',
                message: 'Could not find the function public.cm_save_project_state_patch',
              },
            }
          : { data: null, error: null },
    );
    await modulo.saveToSupabase(cambiado, scope);
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual([
      'cm_patch_state',
      'cm_save_project_state_patch',
      'cm_save_project_state',
    ]);
    const completo = rpc.mock.calls.find(([fn]) => fn === 'cm_save_project_state')?.[1].p_state;
    expect('presupuestos' in completo).toBe(true);
  });

  // Ronda 2 (hallazgo 2): un 42883 de un helper interno dentro de la RPC existente
  // dispara el mismo código pero NO significa que falte `cm_save_project_state_patch`.
  // Caer al guardado completo con la lista de 10 borraría el 11º que otro editor
  // guardó: se propaga el error, no se escribe nada más y el borrador se conserva.
  it('Ronda 2: un 42883 de helper interno NO cae al guardado completo', async () => {
    vi.resetModules();
    const modulo = await import('../storage/rpc.ts');
    const base = estadoCon(2);
    modulo.fijarBaseCm(scope, base);
    const cambiado = structuredClone(base);
    cambiado.presupuestos[0].items[0].cantidad = 5;
    rpc.mockReset();
    rpc.mockImplementation(async (fn: string) =>
      fn === 'cm_patch_state'
        ? {
            data: null,
            error: {
              code: '42883',
              message: 'function public.cm_patch_state(uuid, jsonb, jsonb) does not exist',
            },
          }
        : fn === 'cm_save_project_state_patch'
          ? {
              data: null,
              error: {
                code: '42883',
                message:
                  'function public.cm_presupuestos_helper_guardar(uuid, jsonb) does not exist',
              },
            }
          : { data: null, error: null },
    );
    await expect(modulo.saveToSupabase(cambiado, scope)).rejects.toThrow(
      /cm_save_project_state_patch/,
    );
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual([
      'cm_patch_state',
      'cm_save_project_state_patch',
    ]);
    // El borrador sigue pendiente: la base no avanzó con el fallo.
    expect(modulo.cmPendientesDe(scope, cambiado)).toEqual(['presupuestos']);
  });

  it('Ronda 2: la ausencia real 42883 de cm_save_project_state_patch SÍ cae al protocolo anterior', async () => {
    vi.resetModules();
    const modulo = await import('../storage/rpc.ts');
    const base = estadoCon(1);
    modulo.fijarBaseCm(scope, base);
    const cambiado = structuredClone(base);
    cambiado.presupuestos[0].items[0].cantidad = 7;
    rpc.mockReset();
    rpc.mockImplementation(async (fn: string) =>
      fn === 'cm_patch_state'
        ? {
            data: null,
            error: {
              code: '42883',
              message: 'function public.cm_patch_state(uuid, jsonb, jsonb) does not exist',
            },
          }
        : fn === 'cm_save_project_state_patch'
          ? {
              data: null,
              error: {
                code: '42883',
                message:
                  'function public.cm_save_project_state_patch(uuid, jsonb, jsonb) does not exist',
              },
            }
          : { data: null, error: null },
    );
    await modulo.saveToSupabase(cambiado, scope);
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual([
      'cm_patch_state',
      'cm_save_project_state_patch',
      'cm_save_project_state',
    ]);
    const completo = rpc.mock.calls.find(([fn]) => fn === 'cm_save_project_state')?.[1].p_state;
    expect('presupuestos' in completo).toBe(true);
  });

  // H-6: 42P01 (relación ausente) y PGRST205 (tabla fuera del schema cache) NO significan que
  // falte la FUNCIÓN del parche. Caer al guardado completo con la lista de presupuestos enviada
  // borraría en el servidor los presupuestos que otro editor guardó y este cliente no tenía.
  it.each([
    ['42P01', 'relation "public.cm_presupuestos" does not exist'],
    ['PGRST205', "Could not find the table 'public.cm_presupuestos' in the schema cache"],
  ])(
    'H-6: un error %s (tabla ausente) conserva el borrador y NO cae al guardado completo',
    async (code, message) => {
      vi.resetModules();
      const modulo = await import('../storage/rpc.ts');
      const base = estadoCon(2);
      modulo.fijarBaseCm(scope, base);
      const cambiado = structuredClone(base);
      cambiado.presupuestos[0].items[0].cantidad = 5;
      rpc.mockReset();
      rpc.mockImplementation(async (fn: string) =>
        fn === 'cm_patch_state'
          ? {
              data: null,
              error: {
                code: '42883',
                message: 'function public.cm_patch_state(uuid, jsonb, jsonb) does not exist',
              },
            }
          : fn === 'cm_save_project_state_patch'
            ? { data: null, error: { code, message } }
            : { data: null, error: null },
      );
      // Se propaga el error (el llamador conserva el borrador) y no se escribe nada más.
      await expect(modulo.saveToSupabase(cambiado, scope)).rejects.toThrow(
        /cm_save_project_state_patch/,
      );
      expect(rpc.mock.calls.map(([fn]) => fn)).toEqual([
        'cm_patch_state',
        'cm_save_project_state_patch',
      ]);
    },
  );

  it('recuperación con alcance por ID: borrado local no reaparece y filas ajenas sobreviven', () => {
    const remoto = estadoCon(3);
    const borrador = estadoCon(3);
    const editado = borrador.presupuestos[2];
    editado.nombre = 'Editado aquí';
    borrador.presupuestos.splice(0, 1); // borra P0

    const resultado = superponerPresupuestos(remoto, borrador, {
      editados: ['P2'],
      eliminados: ['P0'],
    });
    expect(resultado.presupuestos.map((p) => p.id)).toEqual(['P1', 'P2']);
    expect(resultado.presupuestos.find((p) => p.id === 'P2')?.nombre).toBe('Editado aquí');
  });
});
