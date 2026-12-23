/**
 * Fachada pública de persistencia de CM (CivilManager): re-exporta carga/guardado por RPC,
 * parches por colección y presupuesto, mezcla de borradores y la base confirmada.
 * Ej: `import { saveToSupabase, cmPendientesDe } from './storage/rpc.ts'`.
 */
export { loadFromSupabase, saveToSupabase } from './statePayload.ts';
export {
  CLAVES_CM,
  type CmPatchColeccion,
  type CmPresupuestosPatch,
  cmPatchDeColeccion,
  cmPatchDePresupuestos,
  aplicarPatchLocal,
} from './collectionChanges.ts';
export { cmPresupuestosPendientesDe, cmPendientesDe } from './budgetChanges.ts';
export {
  superponerPresupuestos,
  superponerColecciones,
  marcarBorradorSinBase,
} from './draftMerge.ts';
export {
  alcanceRecuperadoDe,
  limpiarAlcanceRecuperado,
  fijarBaseCm,
  liberarBaseCm,
} from './confirmedBase.ts';
