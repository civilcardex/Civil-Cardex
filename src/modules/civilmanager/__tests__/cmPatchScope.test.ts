import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cmPatchDeColeccion, cmPendientesDe, fijarBaseCm, saveToSupabase } from '../storage/rpc.ts';
import { limpiarFilas } from '../storage/serialize.ts';
import { defaultState } from '../storage.ts';
import type { CivilManagerState } from '../types.ts';
import type { CmStorageScope } from '../storage/session.ts';

interface PatchColeccion {
  upserts: Record<string, unknown>[];
  deleteIds: string[];
}

const scope: CmStorageScope = { userId: 'u1', proyectoId: '11111111-1111-4111-8111-111111111111' };
const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc } }));
vi.mock('../storage/session.ts', () => ({
  cmScopeKey: (value: CmStorageScope) => `${value.userId}:${value.proyectoId}`,
  captureCmScope: async () => scope,
}));

const insumo = (id: string, costo: number): Record<string, unknown> => ({
  id,
  codigo: `IN-${id}`,
  nombre: `Insumo ${id}`,
  unidad: 'KG',
  origen: 'Local',
  categoria: '',
  subcategoria: '',
  marca_referencia: '',
  costo_unitario: costo,
  fecha_cotizacion: '',
  apu_basico_id: '',
  proveedor_id: '',
});

const presupuesto = (id: string): Record<string, unknown> => ({
  id,
  codigo: `B-${id}`,
  nombre: `Presupuesto ${id}`,
  items: [{ id: `it-${id}`, descripcion: 'Item de obra', cantidad: 1, precio: 10 }],
});

/** Base confirmada con VARIAS colecciones pobladas: las no tocadas (cargos, factores,
 *  proveedores, equipos…) deben quedar FUERA del PATCH que viaja a Supabase. */
function estadoBase(): CivilManagerState {
  const state = defaultState();
  state.insumos = [insumo('i1', 10), insumo('i2', 20)] as unknown as CivilManagerState['insumos'];
  state.presupuestos = ['P0', 'P1', 'P2'].map(
    presupuesto,
  ) as unknown as CivilManagerState['presupuestos'];
  return state;
}

/** La edición en vuelo: 1 insumo editado + 1 presupuesto editado, 1 borrado y 1 agregado.
 *  El resto del estado (cargos, factores, equipos, config…) queda IDÉNTICO a la base. */
function estadoEditado(base: CivilManagerState): CivilManagerState {
  const cambiado = structuredClone(base);
  (cambiado.insumos as unknown as Record<string, unknown>[])[0].costo_unitario = 99;
  const presupuestos = cambiado.presupuestos as unknown as Array<Record<string, unknown>>;
  (presupuestos.find((p) => p.id === 'P1')!.items as Array<{ precio: number }>)[0].precio = 55;
  cambiado.presupuestos = presupuestos
    .filter((p) => p.id !== 'P0')
    .concat(presupuesto('P3')) as unknown as CivilManagerState['presupuestos'];
  return cambiado;
}

/** Semántica del RPC cm_patch_state reproducida EN EL TEST: a la base le quita los
 *  deleteIds y superpone los upserts por ID. Si el cliente envía el parche correcto,
 *  base+parche DEBE reconstruir el guardado completo de la colección tocada. */
function aplicarPatch(
  base: Record<string, unknown>[],
  patch: PatchColeccion,
): Record<string, unknown>[] {
  const borrados = new Set(patch.deleteIds);
  const porId = new Map(
    base.filter((p) => !borrados.has(String(p.id))).map((p) => [String(p.id), p]),
  );
  for (const u of patch.upserts) porId.set(String(u.id), u);
  return [...porId.values()];
}

interface Escenario {
  base: CivilManagerState;
  cambiado: CivilManagerState;
  enviadas: string[];
  pState: Record<string, unknown>;
  patch: Record<string, PatchColeccion>;
}

/** Escenario compartido: base confirmada + guardado parcial (insumos y presupuestos tocados). */
async function escenario(): Promise<Escenario> {
  const base = estadoBase();
  const cambiado = estadoEditado(base);
  fijarBaseCm(scope, base);
  const enviadas = await saveToSupabase(cambiado, scope);
  const llamada = rpc.mock.calls.find(([fn]) => fn === 'cm_patch_state');
  expect(llamada).toBeDefined();
  const args = llamada![1] as {
    p_state: Record<string, unknown>;
    p_patch: Record<string, PatchColeccion>;
  };
  return { base, cambiado, enviadas, pState: args.p_state, patch: args.p_patch };
}

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  fijarBaseCm(scope, null);
});

describe('guardado parcial con dos colecciones tocadas (alcance del PATCH)', () => {
  it('el payload lleva SOLO lo tocado: parche por ID de ambas, singletons fuera', async () => {
    const { enviadas, pState, patch } = await escenario();
    // Exactamente las dos colecciones editadas, en el orden de CLAVES_CM.
    expect(enviadas).toEqual(['insumos', 'presupuestos']);
    // El parche reemplaza al guardado completo: NUNCA va la RPC de lista completa.
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual(['cm_patch_state']);
    // Nada de configuración cambió: p_state vacío. Las colecciones NO editadas no viajan.
    expect(pState).toEqual({});
    expect(Object.keys(patch)).toEqual(['insumos', 'presupuestos']);
    // De la colección tocada viaja SOLO la fila cambiada, no la lista entera.
    expect(patch.insumos.upserts.map((i) => i.id)).toEqual(['i1']);
    expect(patch.insumos.deleteIds).toEqual([]);
    // Presupuestos: altas/cambios completos y borrados explícitos.
    expect(patch.presupuestos.upserts.map((p) => p.id)).toEqual(['P1', 'P3']);
    expect(patch.presupuestos.deleteIds).toEqual(['P0']);
  });

  it('base + parche == guardado completo para las tocadas, y nada queda pendiente', async () => {
    const { base, cambiado, patch } = await escenario();
    // Reconstrucción que hace el server: base - borrados + upserts (por ID).
    const tablas: Array<[keyof CivilManagerState, string]> = [
      ['insumos', 'cm_insumos'],
      ['presupuestos', 'cm_presupuestos'],
    ];
    for (const [clave, tabla] of tablas) {
      const reconstruido = aplicarPatch(
        limpiarFilas(
          tabla,
          base[clave] as unknown as Record<string, unknown>[],
          scope.userId,
          scope.proyectoId,
        ),
        patch[clave as string],
      );
      expect(reconstruido).toEqual(
        limpiarFilas(
          tabla,
          cambiado[clave] as unknown as Record<string, unknown>[],
          scope.userId,
          scope.proyectoId,
        ),
      );
    }
    // Reabrir y comparar: contra la base confirmada NO queda nada pendiente. Si el PATCH
    // hubiera dejado una colección tocada a medias, cmPendientesDe la marcaría aquí.
    expect(cmPendientesDe(scope, cambiado)).toEqual([]);
  });

  it('reordenar no envía filas; borrar sí queda en deleteIds', () => {
    const base = [insumo('i1', 10), insumo('i2', 20)];
    expect(cmPatchDeColeccion([base[1], base[0]], base)).toEqual({ upserts: [], deleteIds: [] });
    expect(cmPatchDeColeccion([base[1]], base)).toEqual({ upserts: [], deleteIds: ['i1'] });
  });
});
