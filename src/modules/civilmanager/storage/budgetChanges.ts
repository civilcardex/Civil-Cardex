/**
 * Alcance pendiente de guardar en CM (CivilManager): compara el estado visible contra la base
 * confirmada para marcar claves editadas y presupuestos cambiados por ID sin falsos positivos al reordenar.
 * Ej: editar solo el salario base → `['config']`.
 */
import type { CivilManagerState } from '../types.ts';
import type { CmStorageScope } from './session.ts';
import { alcanceRecuperadoDe, baseConfirmadaDe } from './confirmedBase.ts';
import type { FilasPendientes } from './confirmedBase.ts';
import {
  CLAVES_CM,
  CLAVES_POR_ID,
  cmPatchDeColeccion,
  cmPatchDePresupuestos,
} from './collectionChanges.ts';
import { payloadCmDeEstado } from './statePayload.ts';

/**
 * Calcula los IDs de presupuestos editados y eliminados frente a la base confirmada para guardar el alcance fino en IDB (IndexedDB).
 * Sin base confirmada pero con alcance recuperado (borrador abierto sin red tras reiniciar la
 * pestaña: la base en memoria se perdió): conserva los IDs de ese alcance y les suma lo que
 * cambió desde el estado recuperado, sin volver a las listas vacías — un guardado posterior de
 * otra colección (p. ej. `config`) ya no los descarta. Un alcance recuperado con
 * `presupuestos: null` (borrador de solo colecciones) se trata como listas vacías: igual se
 * compara contra `rec.base` (el estado del borrador) para no perder presupuestos editados
 * después de recuperar. Sin base ni alcance devuelve listas vacías (el borrador es completo).
 * Ej: borrar `P0` → `{ editados: [], eliminados: ['P0'] }`.
 */
export function cmPresupuestosPendientesDe(
  scope: CmStorageScope,
  state: CivilManagerState,
): { editados: string[]; eliminados: string[] } {
  const base = baseConfirmadaDe(scope);
  if (!base) {
    const rec = alcanceRecuperadoDe(scope);
    if (!rec) return { editados: [], eliminados: [] };
    // H-4: presupuestos:null (solo colecciones) cuenta como vacío, pero igual se compara
    // contra rec.base: lo editado DESPUÉS de recuperar se registra en vez de perderse.
    const previo = rec.presupuestos ?? { editados: [], eliminados: [] };
    const patch = cmPatchDePresupuestos(
      (state as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
      (rec.base as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
    );
    return {
      editados: [...new Set([...previo.editados, ...patch.upserts.map((p) => String(p.id))])],
      eliminados: [...new Set([...previo.eliminados, ...patch.deleteIds])],
    };
  }
  const patch = cmPatchDePresupuestos(
    (state as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
    (base as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
  );
  return {
    editados: patch.upserts.map((p) => String(p.id)),
    eliminados: patch.deleteIds,
  };
}

/**
 * Devuelve qué claves de `CLAVES_CM` difieren todavía de la base confirmada para guardar el alcance del borrador en IDB (IndexedDB).
 * Sin base pero con alcance recuperado conserva ese alcance y suma solo lo que cambió contra la base recuperada; sin ambas devuelve todas las claves. Tras un guardado aceptado sin cambios nuevos devuelve `[]`. Ej: editar salario base → `['config']`.
 */
export function cmPendientesDe(scope: CmStorageScope, state: CivilManagerState): string[] {
  const base = baseConfirmadaDe(scope);
  if (!base) {
    // Recarga offline (la base en memoria se perdió): el alcance recuperado —marcado desde
    // el `scope` del borrador en IDB al cargar sin remoto— es la única verdad de lo editado.
    // Se conserva y se le suma lo que cambió desde entonces; presupuestos por ID no se toca
    // aquí (su comparación contra la base recuperada vive en la conciliación del guardado).
    const rec = alcanceRecuperadoDe(scope);
    if (!rec) return [...CLAVES_CM];
    const claves = new Set(rec.claves);
    const actual = state as unknown as Record<string, unknown>;
    const recBase = rec.base as unknown as Record<string, unknown>;
    for (const k of CLAVES_CM) {
      if (k === 'presupuestos') continue;
      if (JSON.stringify(actual[k]) !== JSON.stringify(recBase[k])) claves.add(k);
    }
    return [...claves];
  }
  const full = payloadCmDeEstado(state, scope.userId, scope.proyectoId);
  const baseFull = payloadCmDeEstado(base, scope.userId, scope.proyectoId);
  return CLAVES_CM.filter((k) => {
    if (!CLAVES_POR_ID.has(k)) return JSON.stringify(full[k]) !== JSON.stringify(baseFull[k]);
    // Reordenar no es pendiente: manda la comparación por ID que ya usa el guardado.
    const patch = cmPatchDeColeccion(
      full[k] as Record<string, unknown>[],
      baseFull[k] as Record<string, unknown>[],
    );
    return patch.upserts.length > 0 || patch.deleteIds.length > 0;
  });
}

/** Guarda solo identificadores, pues los valores ya viajan en el borrador. Al reabrir sin
 * conexión combina la primera edición con las siguientes, incluida una baja deshecha. */
export function filasPendientesDe(
  scope: CmStorageScope,
  state: CivilManagerState,
  claves: string[],
): FilasPendientes {
  const rec = alcanceRecuperadoDe(scope);
  const base = rec?.base ?? baseConfirmadaDe(scope);
  const filas: FilasPendientes = {};
  for (const k of CLAVES_CM) {
    if (!CLAVES_POR_ID.has(k) || k === 'presupuestos' || !claves.includes(k)) continue;
    const actual = state[k] as unknown as Record<string, unknown>[];
    const previo = rec?.filas?.[k];
    const antigua = rec?.claves.includes(k) && !previo;
    const cambios = cmPatchDeColeccion(
      actual,
      base && !antigua ? (base[k] as unknown as Record<string, unknown>[]) : null,
    );
    const ids = new Set(actual.map((r) => String(r.id)));
    const tocados = new Set([
      ...(previo?.editados ?? []),
      ...(previo?.eliminados ?? []),
      ...cambios.upserts.map((r) => String(r.id)),
      ...cambios.deleteIds,
    ]);
    filas[k] = {
      editados: [...tocados].filter((id) => ids.has(id)),
      eliminados: [...tocados].filter((id) => !ids.has(id)),
    };
  }
  return filas;
}
