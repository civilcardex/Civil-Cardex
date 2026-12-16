/** Fachada E/S (entrada/salida) entrepisos (XFG (fantasma entrepisos)/LD_ (ramal desvio entrepisos)): re-exporta lectura/escritura por plano (crossFloorDrawings.ts) y operaciones de fantasmas/ramales (ghostBatch.ts) con la misma ruta pública.
 *  Ej: writeCrossFloorGhost(2, ghost) escribe el marcador en el piso 2 sin que ese piso esté abierto; loadData(2) lo lee de vuelta. */
export { isLdesvioRamalId, restaurarAsociacionesDesdeLocal } from './restoreAssociations.ts';

export type { CrossFloorGhost } from '../lib/shared/crossFloorGhostTypes.ts';

export {
  hasCachedPlan,
  origenDePlan,
  aFrameDe,
  loadData,
  saveData,
  type LocalLdesvioRamal,
  type StoredBajante,
  type LocalGhostDrawingData,
} from './crossFloorDrawings.ts';

export {
  writeCrossFloorGhost,
  removeCrossFloorGhost,
  removeCrossFloorGhostsBySource,
  removeCrossFloorGhostsBySourceBatch,
  ldesvioIdFor,
  nextRamalLabel,
  buildLdesvioRamal,
  createCrossFloorLdesvioRamal,
  removeCrossFloorLdesvioRamal,
  updateCrossFloorGhostFieldBySource,
  updateCrossFloorGhostFieldBySourceBatch,
  updateCrossFloorGhostPositionBySource,
  updateCrossFloorGhostPositionBySourceBatch,
} from './ghostBatch.ts';
