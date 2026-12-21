// Multiselection pointer hits on mousedown: an endpoint of an already-selected
// element keeps its own reshape gesture, everything else starts the group drag.
// Extracted from mouseDownHits.ts (stage A12); mouseDownHits re-exports both
// functions so handleMouseDown/selectGesture keep their current imports.
import type { IPlanoEngineCore, MultiDragOrigData } from './PlanoState.ts';
import { indicesDeMotor } from './engineIndices';
import { pointInPoly, pointInLabelBox, pointToSegmentDist, distanceToRamal } from './HitTester.ts';
import { bajanteHitDistance } from './channelAssociation';
/** ¿El clic cayó sobre la punta de algo que ya estaba en la selección múltiple? Entonces el
 *  arrastre del grupo NO debe quedarse con el clic: esa punta sigue remodelando su elemento.
 *  Ej: con cinco ramales seleccionados, clicar en la punta de uno estira solo ese. */
export function _tryMultiSelEndpointHit(engine: IPlanoEngineCore, x: number, y: number): boolean {
  if (engine.multiSel.length === 0) return false;
  const idx = indicesDeMotor(engine);
  for (const id of engine.multiSel) {
    const re = idx.ramales.get(id);
    if (!re || !re.pts || re.pts.length < 2) continue;
    for (const i of [0, re.pts.length - 1]) {
      const c = engine.toCvs(re.pts[i][0], re.pts[i][1]);
      if (Math.hypot(x - c.x, y - c.y) < 15) return true;
    }
  }
  return false;
}

/** Coge uno de los elementos ya seleccionados para arrastrar el grupo entero desde su sitio
 *  original; Ctrl+clic sobre un miembro lo saca del grupo. Ej: seleccionar tres ramales y arrastrar
 *  cualquiera de ellos los mueve a los tres, sin doblar ninguno. */
export function _tryMultiSelDrag(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  isMultiSelectModifier: boolean,
): boolean {
  if (engine.multiSel.length === 0 || engine.tool !== 'sel') return false;

  // Índices id→pieza: cada elemento seleccionado buscaba su ramal, bajante, anotación, área,
  // cota y guía recorriendo la lista completa (N × 6 × lista por clic).
  const idx = indicesDeMotor(engine);

  for (const id of engine.multiSel) {
    let hit = false;
    const re = idx.ramales.get(id);
    if (re && re.pts) {
      for (let i = 0; i < re.pts.length; i++) {
        const pc = engine.toCvs(re.pts[i][0], re.pts[i][1]);
        if (Math.hypot(x - pc.x, y - pc.y) < 12) {
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (let i = 0; i < re.pts.length - 1; i++) {
          const p1 = engine.toCvs(re.pts[i][0], re.pts[i][1]);
          const p2 = engine.toCvs(re.pts[i + 1][0], re.pts[i + 1][1]);
          if (pointToSegmentDist(x, y, p1.x, p1.y, p2.x, p2.y) < 8) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        const d = distanceToRamal(x, y, re.pts, (px, py) => engine.toCvs(px, py), engine.mm2cvs(4));
        if (d < 12) hit = true;
      }
      if (!hit && re._labelBox && pointInLabelBox(x, y, re._labelBox)) hit = true;
    }
    const be = idx.bajantes.get(id);
    if (!hit && be) {
      hit = Number.isFinite(bajanteHitDistance(be, x, y));
      if (!hit && be._labelBox && pointInLabelBox(x, y, be._labelBox)) hit = true;
    }
    const te = idx.textos.get(id);
    if (!hit && te && te._box) {
      hit =
        x >= te._box.x &&
        x <= te._box.x + te._box.w &&
        y >= te._box.y &&
        y <= te._box.y + te._box.h;
    }
    // PUNTO (orig. usuario): las ÁREAS de la multiselección también agarran el arrastre del
    // grupo — press dentro de su polígono real (la caja envolvente agarraba de más en las
    // esquinas fuera del área; queda solo como prefiltro).
    const ae = idx.areas.get(id);
    if (!hit && ae?._polyBox) {
      const pb = ae._polyBox;
      hit =
        x >= pb.x &&
        x <= pb.x + pb.w &&
        y >= pb.y &&
        y <= pb.y + pb.h &&
        (typeof engine.toCvs !== 'function' ||
          pointInPoly(
            x,
            y,
            ae.pts.map((pt) => engine.toCvs(pt[0], pt[1])),
          ));
    }
    const gde = idx.guias.get(id);
    if (!hit && gde?.pts) {
      for (let i = 0; i < gde.pts.length; i++) {
        const pc = engine.toCvs(gde.pts[i][0], gde.pts[i][1]);
        if (Math.hypot(x - pc.x, y - pc.y) < 12) {
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (let i = 0; i < gde.pts.length - 1; i++) {
          const p1 = engine.toCvs(gde.pts[i][0], gde.pts[i][1]);
          const p2 = engine.toCvs(gde.pts[i + 1][0], gde.pts[i + 1][1]);
          if (pointToSegmentDist(x, y, p1.x, p1.y, p2.x, p2.y) < 8) {
            hit = true;
            break;
          }
        }
      }
    }
    const mdm = idx.cotas.get(id);
    if (!hit && mdm) {
      // COTA del grupo: tocar el segmento (10px) o el punto de etiqueta arrastrada (12px).
      const p1 = engine.toCvs(mdm.x1, mdm.y1);
      const p2 = engine.toCvs(mdm.x2, mdm.y2);
      if (pointToSegmentDist(x, y, p1.x, p1.y, p2.x, p2.y) < 10) {
        hit = true;
      } else {
        const lp =
          mdm.lblX != null && mdm.lblY != null ? engine.toCvs(mdm.lblX, mdm.lblY) : mdm._labelPos;
        if (lp && Math.hypot(x - lp.x, y - lp.y) < 12) hit = true;
      }
    }
    if (hit) {
      if (isMultiSelectModifier) {
        // Ctrl+clic sobre un miembro del conjunto: lo QUITA (toggle) — mismo comportamiento
        // que toggleMultiArea; antes era un clic muerto (no arrastraba ni deseleccionaba).
        engine.multiSel = engine.multiSel.filter((m) => m !== id);
        engine.selId = null;
        engine._emitSelect(null);
        engine.render();
        return true;
      }
      {
        const tp = engine.toPlane(x, y);
        const origData: MultiDragOrigData = {};
        for (const mid of engine.multiSel) {
          const mel = idx.ramales.get(mid);
          if (mel) {
            // Ítem 7: una traslación rígida del conjunto nunca dobla la forma del ramal, así que
            // `bloqueado` (que existe para impedir el doblado) no excluye a nadie del arrastre de
            // grupo — mismo razonamiento ya aplicado al arrastre de cuerpo en handleDragMove.ts.
            origData[mid] = {
              type: 'ramal',
              origPts: mel.pts.map((p) => [...p]),
              origLabelX: mel.labelX,
              origLabelY: mel.labelY,
              origLabelAngle: mel.labelAngle || 0,
            };
            continue;
          }
          const mba = idx.bajantes.get(mid);
          if (mba) {
            origData[mid] = {
              type: 'bajante',
              origX: mba.x,
              origY: mba.y,
              origLabelX: mba.labelX,
              origLabelY: mba.labelY,
            };
            continue;
          }
          const mtx = idx.textos.get(mid);
          if (mtx) {
            origData[mid] = { type: 'text', origX: mtx.x, origY: mtx.y };
            continue;
          }
          const mgl = idx.guias.get(mid);
          if (mgl) {
            // La guía es UNA entidad: se traslada completa (todos sus vértices).
            origData[mid] = { type: 'guide', origPts: mgl.pts.map((pt) => [...pt]) };
            continue;
          }
          const mar = idx.areas.get(mid);
          if (mar) {
            // ÁREA: se traslada completa (vértices + etiqueta), igual que el resto del grupo.
            origData[mid] = {
              type: 'area',
              origPts: mar.pts.map((pt) => [...pt]),
              origLabelX: mar.labelX,
              origLabelY: mar.labelY,
            };
            continue;
          }
          const mdm = idx.cotas.get(mid);
          if (mdm) {
            // COTA del grupo: extremos como "pts" (2 puntos) + etiqueta arrastrada si existe.
            origData[mid] = {
              type: 'dim',
              origPts: [
                [mdm.x1, mdm.y1],
                [mdm.x2, mdm.y2],
              ],
              origLabelX: mdm.lblX,
              origLabelY: mdm.lblY,
            };
          }
        }
        engine.multiDrag = { startX: tp.x, startY: tp.y, origData };
      }
      return true;
    }
  }
  return false;
}
