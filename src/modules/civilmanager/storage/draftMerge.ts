/**
 * Mezcla de borradores locales de CM (CivilManager) sobre el estado remoto: superpone solo lo
 * editado en este dispositivo sin revivir borrados ni pisar cambios ajenos.
 * Ej: remoto `[P0, P1, P2]` + borrador con `eliminados: ['P0']` → `[P1, P2]`.
 */
import { CLAVES_POR_ID } from './collectionChanges.ts';
import type { FilasPendientes } from './confirmedBase.ts';
import type { CivilManagerState } from '../types.ts';

export { marcarBorradorSinBase } from './confirmedBase.ts';

/**
 * Superpone un borrador con alcance por ID sobre los presupuestos remotos: aplica solo `editados`, oculta `eliminados`
 * y conserva presupuestos que otro cliente guardó fuera del alcance.
 * Ej: remoto `[P0, P1, P2]` + alcance `{ editados: ['P2'], eliminados: ['P0'] }` → `[P1, P2(borrador)]`.
 * @param base estado confirmado recién leído del servidor.
 * @param draft estado recuperado del borrador local en IDB (IndexedDB).
 * @param alcance IDs editados y eliminados en este dispositivo.
 * @returns estado mezclado sin perder presupuestos ajenos ni revivir borrados.
 */
export function superponerPresupuestos(
  base: CivilManagerState,
  draft: CivilManagerState,
  alcance: { editados: string[]; eliminados: string[] },
): CivilManagerState {
  const eliminados = new Set(alcance.eliminados);
  const editados = new Set(alcance.editados);
  const baseRows = (base.presupuestos as unknown as Record<string, unknown>[]).filter(
    (p) => !eliminados.has(String(p.id)) && !editados.has(String(p.id)),
  );
  const actualizados = (draft.presupuestos as unknown as Record<string, unknown>[]).filter((p) =>
    editados.has(String(p.id)),
  );
  return {
    ...base,
    presupuestos: [...baseRows, ...actualizados] as unknown as CivilManagerState['presupuestos'],
  };
}

/**
 * Superpone sobre la base remota únicamente las colecciones dentro del alcance del borrador recuperado,
 * preservando lo que otro cliente guardó fuera de ese alcance.
 * Ej: borrador con `claves = ['insumos']` + remoto con `equipos` nuevos → `insumos` del borrador y `equipos` del remoto.
 * @param base estado confirmado leído del servidor.
 * @param draft borrador pendiente leído de IDB (IndexedDB).
 * @param claves subconjunto de `CLAVES_CM` editadas por el borrador.
 * @returns estado combinado con la base remota intacta fuera de `claves`.
 */
export function superponerColecciones(
  base: CivilManagerState,
  draft: CivilManagerState,
  claves: string[],
  filas?: FilasPendientes,
): CivilManagerState {
  const out = { ...base } as Record<string, unknown>;
  const record = draft as unknown as Record<string, unknown>;
  for (const k of claves) {
    if (!(k in record)) continue;
    if (!CLAVES_POR_ID.has(k)) {
      out[k] = record[k];
      continue;
    }
    const locales = record[k] as { id: string }[];
    // En borradores antiguos sin detalle de filas una ausencia no acredita una eliminación.
    const editados = new Set(filas?.[k]?.editados ?? locales.map((r) => String(r.id)));
    const bajas = new Set(filas?.[k]?.eliminados ?? []);
    out[k] = [
      ...(out[k] as { id: string }[]).filter(
        (r) => !editados.has(String(r.id)) && !bajas.has(String(r.id)),
      ),
      ...locales.filter((r) => editados.has(String(r.id))),
    ];
  }
  return out as unknown as CivilManagerState;
}
