/** Fachada entrepisos (XFG (fantasma entrepisos)/LD_ (ramal desvio entrepisos)): re-exporta E/S + actualizadores del engine. */
import {
  loadData,
  saveData,
  ldesvioIdFor,
  buildLdesvioRamal,
  type LocalGhostDrawingData,
} from './crossFloorStorage.ts';
import { TRAZOS_PLAN_PREFIX } from '../constants/storage-keys.ts';
import { listRawKeys } from '../services/storage/localStorage.ts';

export type { CrossFloorGhost } from '../lib/shared/crossFloorGhostTypes.ts';
export { enrichCrossFloorGhosts } from './crossFloorGhosts.ts';

// Núcleo de E/S re-exportado: los ~20 consumidores existentes no cambian de ruta de import.
export {
  loadData,
  saveData,
  writeCrossFloorGhost,
  removeCrossFloorGhost,
  removeCrossFloorGhostsBySource,
  removeCrossFloorGhostsBySourceBatch,
  ldesvioIdFor,
  isLdesvioRamalId,
  nextRamalLabel,
  buildLdesvioRamal,
  createCrossFloorLdesvioRamal,
  removeCrossFloorLdesvioRamal,
  updateCrossFloorGhostFieldBySource,
  updateCrossFloorGhostFieldBySourceBatch,
  updateCrossFloorGhostPositionBySource,
  updateCrossFloorGhostPositionBySourceBatch,
  type LocalLdesvioRamal,
  type StoredBajante,
  hasCachedPlan,
  type LocalGhostDrawingData,
} from './crossFloorStorage.ts';

/**
 * Actualiza el punto inicial (`pts[0]`, en px del lienzo) del ramal `LD_` (ramal desvio entrepisos)
 * guardado en el piso inferior (`planId`) cuando se arrastra el bajante superior (`upperBajanteId`).
 * No hace nada si el `LD_` no existe en storage o si el desplazamiento es `< 0.01 px`.
 * Ej: mover BAN1 del Piso 2 a `(120, 80)` actualiza `LD_BAN1.pts[0]` en el storage del Piso 1.
 */
export function updateCrossFloorLdesvioStartPoint(
  planId: string | number,
  upperBajanteId: string,
  x: number,
  y: number,
): void {
  const data = loadData(planId);
  const id = ldesvioIdFor(upperBajanteId);
  const idx = (data.ramales || []).findIndex((r) => r.id === id);
  if (idx === -1) return;
  const r = data.ramales![idx];
  const [x2, y2] = r.pts[r.pts.length - 1];
  if (Math.abs(r.pts[0][0] - x) < 0.01 && Math.abs(r.pts[0][1] - y) < 0.01) return;
  data.ramales![idx] = buildLdesvioRamal(
    id,
    r.label || id,
    r.net,
    x,
    y,
    x2,
    y2,
    r.diametro,
    Number(r.piso) || 0,
    data.scaleM || 0.5,
    r.bloqueado,
  );
  saveData(planId, data);
}

/**
 * Recalcula los desplazamientos `(dx, dy)` en px del anillo del bajante portador (`holderBajanteId`)
 * en el storage de `planId` para que el conector identificado por `ldId` siga apuntando a
 * `(anchorX, anchorY)`. No escribe en storage si el bajante o el conector no existen.
 * Ej: portador en `(100, 50)` con ancla `(130, 70)` → guarda `dx = 30, dy = 20`.
 */
export function updateCrossFloorDesplazamientoAnchor(
  planId: string | number,
  holderBajanteId: string,
  ldId: string,
  anchorX: number,
  anchorY: number,
): void {
  const data = loadData(planId);
  if (!data.bajantes?.length) return;
  const b = data.bajantes.find((x) => x.id === holderBajanteId);
  if (!b?.desplazamientos) return;
  let changed = false;
  const desp = { ...b.desplazamientos };
  for (const lvlKey of Object.keys(desp)) {
    if (desp[lvlKey]?.Ldesvio === ldId) {
      desp[lvlKey] = {
        ...desp[lvlKey],
        dx: anchorX - (b.x ?? 0),
        dy: anchorY - (b.y ?? 0),
      };
      changed = true;
    }
  }
  if (!changed) return;
  b.desplazamientos = desp;
  saveData(planId, data);
}

/**
 * Propaga un cambio de código/id de bajante (`oldId` → `newId`) a todas las referencias entre pisos
 * en storage: actualiza `LD_` (ramal desvio entrepisos), `ini`/`fin`, `desplazamientos` y
 * `targetBajanteId` en el piso propio (`thisPlanId`), y en los demás pisos reescribe
 * `XFG_` (fantasma entrepisos) con `sourcePlanId === thisPlanId` y los punteros `${planId}|${id}`
 * (`descargaEnId`/`origenId`). No hace nada si `oldId === newId`.
 * Ej: al renumerar `BAN2` → `BAN1` en plan `'10'`, `XFG_BAN2_10` pasa a `XFG_BAN1_10`.
 */
export function renameBajanteAcrossFloorReferences(
  thisPlanId: string,
  oldId: string,
  newId: string,
): void {
  if (oldId === newId) return;
  const oldLd = ldesvioIdFor(oldId);
  const newLd = ldesvioIdFor(newId);
  const oldPointer = `${thisPlanId}|${oldId}`;
  const newPointer = `${thisPlanId}|${newId}`;

  // Almacenamiento del piso propio: el ramal Ldesvio (si este bajante es origen entre pisos), la
  // auto-referencia de desplazamientos que lo acompaña, y cualquier extremo de ramal (ini/fin)
  // que todavía tenga el código viejo.
  const own = loadData(thisPlanId);
  let ownDirty = false;
  for (const r of own.ramales || []) {
    if (r.id === oldLd) {
      r.id = newLd;
      ownDirty = true;
    }
    if (r.ini === oldId) {
      r.ini = newId;
      ownDirty = true;
    }
    if (r.fin === oldId) {
      r.fin = newId;
      ownDirty = true;
    }
  }
  for (const b of own.bajantes || []) {
    if (!b.desplazamientos) continue;
    for (const lvlKey of Object.keys(b.desplazamientos)) {
      if (b.desplazamientos[lvlKey]?.Ldesvio === oldLd) {
        b.desplazamientos[lvlKey] = { ...b.desplazamientos[lvlKey], Ldesvio: newLd };
        ownDirty = true;
      }
    }
  }
  // Fantasmas del piso propio cuyo DESTINO es este bajante (el target vive en el mismo piso
  // que el ghost — ver applyBajanteAssociation): siguen al renombre local.
  for (const g of own.crossFloorGhosts || []) {
    if (g.targetBajanteId === oldId) {
      g.targetBajanteId = newId;
      ownDirty = true;
    }
  }
  if (ownDirty) saveData(thisPlanId, own);

  // Almacenamiento de cualquier otro piso: el fantasma espejo que este bajante escribió (como
  // origen) — id y sourceBajanteId — y cualquier puntero descargaEnId/origenId apuntando a
  // `${thisPlanId}|${oldId}` (cubre a este bajante como destino de descarga del origen de otro
  // piso, o como origen al que el destino de otro piso apunta de vuelta).
  for (const k of listRawKeys(TRAZOS_PLAN_PREFIX)) {
    const otherPlanId = k.slice(TRAZOS_PLAN_PREFIX.length);
    if (otherPlanId === thisPlanId) continue;
    try {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const data = JSON.parse(raw) as LocalGhostDrawingData;
      let dirty = false;
      for (const g of data.crossFloorGhosts || []) {
        if (g.sourcePlanId === thisPlanId && g.sourceBajanteId === oldId) {
          g.sourceBajanteId = newId;
          g.id = `XFG_${newId}_${thisPlanId}`;
          dirty = true;
        }
        // El targetBajanteId de un ghost vive en el MISMO piso que el ghost: un ghost de OTRO
        // piso nunca apunta aquí (reescribirlo por id pelado rompía enlaces cruzados que
        // comparten id en otro piso: BAN1-P1↔BAN2-P2 + BAN1-P2↔BAN2-P1). El propio se cubre
        // en el bloque `own` de arriba.
      }
      for (const b of data.bajantes || []) {
        if (b.descargaEnId === oldPointer) {
          b.descargaEnId = newPointer;
          dirty = true;
        }
        if (b.origenId === oldPointer) {
          b.origenId = newPointer;
          dirty = true;
        }
      }
      if (dirty) saveData(otherPlanId, data);
    } catch {
      continue;
    }
  }
}
