// Drag backup for a bajante (downspout): snapshot of its position and of the
// polylines of every ramal it moves, so a bad drag can be undone. Extracted from
// mouseDownHits.ts (stage A12) with no behavior change; mouseDownHits re-exports it.
import type { IPlanoEngineCore, PlanoBajante } from './PlanoState.ts';
import { indicesDeMotor } from './engineIndices';

/** Safety snapshot before dragging a bajante: where it was and the strokes of the
 *  pipes it moves (the ones feeding it, the one it discharges into and its LD_
 *  (inter-floor diversion ramal) connector on this floor).
 *  Ej: dropping a bajante crooked, this snapshot is what lets it go back. */
export function _captureBajDragBackup(engine: IPlanoEngineCore, b: PlanoBajante): void {
  engine._bajDragBackupXY = { x: b.x, y: b.y, labelX: b.labelX, labelY: b.labelY };
  const assocIds = [...(b.recibeDeIds || [])];
  if (b.descargaEnId) assocIds.push(b.descargaEnId);
  const lvl = engine.nivelActual?.label ?? '';
  const ldesvioId = b.desplazamientos?.[lvl]?.Ldesvio;
  if (ldesvioId) assocIds.push(ldesvioId);
  const backup: Record<string, number[][]> = {};
  for (const rid of assocIds) {
    const r = indicesDeMotor(engine).ramales.get(rid);
    if (r) backup[rid] = structuredClone(r.pts);
  }
  engine._bajDragBackupPts = backup;
}
