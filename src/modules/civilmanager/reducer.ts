/**
 * Reducer del estado global de CM (CivilManager): concentra las acciones `LOAD` (estado
 * cargado del servidor/IDB) y `PATCH` (cambios parciales de la UI).
 * Ej: `reducer(state, { type: 'PATCH', patch: { config } })`.
 */
import type { CivilManagerState } from './types.ts';

/** Acciones que puede recibir el estado global de CM (CivilManager). */
export type Action =
  { type: 'LOAD'; state: CivilManagerState } | { type: 'PATCH'; patch: Partial<CivilManagerState> };

/**
 * Devuelve el siguiente estado de CM (CivilManager): `LOAD` reemplaza el estado entero y
 * `PATCH` mezcla los cambios parciales; una acción desconocida conserva la referencia actual.
 * Ej: `reducer(state, { type: 'PATCH', patch: { config: nuevaConfig } })`.
 */
export function reducer(state: CivilManagerState, action: Action): CivilManagerState {
  switch (action.type) {
    case 'LOAD':
      return action.state;
    case 'PATCH':
      return { ...state, ...action.patch };
    default:
      return state;
  }
}
