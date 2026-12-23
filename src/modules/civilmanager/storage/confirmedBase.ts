// Registro en memoria de la base CONFIRMADA por cuenta+proyecto y del alcance de los
// borradores recuperados sin lectura remota válida. Extruido de storage/rpc.ts (etapa
// A13) sin cambio de comportamiento; rpc.ts re-exporta las funciones para sus consumidores.
import { type CmStorageScope, cmScopeKey } from './session.ts';
import type { CivilManagerState } from '../types.ts';

/** Base confirmada por cuenta+proyecto: refleja lo último aceptado por Supabase para calcular deltas parciales y solo avanza con las colecciones enviadas. */
const basesConfirmadas = new Map<string, CivilManagerState>();

/** Alcance de un borrador recuperado SIN lectura remota válida: claves de colección editadas
 *  y, si aplica, el alcance fino de presupuestos por ID. */
export type FilasPendientes = Record<string, { editados: string[]; eliminados: string[] }>;
export interface AlcanceRecuperado {
  filas?: FilasPendientes;
  claves: string[];
  presupuestos: { editados: string[]; eliminados: string[] } | null;
  /** Estado del borrador al recuperarlo: lo editado DESPUÉS se suma al alcance al conciliar. */
  base: CivilManagerState;
}
const alcanceRecuperado = new Map<string, AlcanceRecuperado>();

/** Base confirmada de `scope` (undefined si aún no se fijó o se liberó). */
export function baseConfirmadaDe(scope: CmStorageScope): CivilManagerState | undefined {
  const key = cmScopeKey(scope);
  return key ? basesConfirmadas.get(key) : undefined;
}

/** Registra el alcance de un borrador recuperado sin base remota (claves null = legado sin
 *  alcance). El próximo guardado relee el servidor y superpone ese alcance MÁS lo que cambió
 *  desde `base` (el estado recuperado). */
export function marcarBorradorSinBase(
  scope: CmStorageScope,
  base: CivilManagerState,
  claves: string[] | null,
  presupuestos: AlcanceRecuperado['presupuestos'] = null,
  filas?: FilasPendientes,
): void {
  const key = cmScopeKey(scope);
  if (!key) return;
  alcanceRecuperado.set(key, {
    claves: claves ?? [],
    presupuestos,
    filas,
    base: structuredClone(base),
  });
}

/** Alcance marcado para `scope` (null si no hay borrador recuperado sin remoto). */
export function alcanceRecuperadoDe(scope: CmStorageScope): AlcanceRecuperado | null {
  const key = cmScopeKey(scope);
  return key ? (alcanceRecuperado.get(key) ?? null) : null;
}

/** Limpia la marca una vez conciliado el borrador con el servidor. */
export function limpiarAlcanceRecuperado(scope: CmStorageScope): void {
  const key = cmScopeKey(scope);
  if (key) alcanceRecuperado.delete(key);
}

/** Registra o limpia (`null`) la base confirmada de CM (CivilManager) tras cargar del servidor; con `null`, el próximo guardado envía las 11 colecciones de `CLAVES_CM`. Ej: `fijarBaseCm(scope, remote.state)`. */
export function fijarBaseCm(scope: CmStorageScope, state: CivilManagerState | null): void {
  const key = cmScopeKey(scope);
  if (!key) return;
  if (state) basesConfirmadas.set(key, state);
  else basesConfirmadas.delete(key);
}

/** Libera la copia confirmada al cerrar el proyecto (dejar de verlo): borra solo la base en
 *  memoria, nunca los borradores pendientes ni el alcance recuperado — al reabrir se recargan
 *  del servidor. Ej: desmontar el workspace llama `liberarBaseCm(scope)` y la próxima carga
 *  vuelve a fijar la base con `fijarBaseCm`. */
export function liberarBaseCm(scope: CmStorageScope): void {
  const key = cmScopeKey(scope);
  if (key) basesConfirmadas.delete(key);
}
