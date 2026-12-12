import type { IPlanoEngineCore } from './PlanoState.ts';
import { ensureActiveNet } from './PlanoState.ts';
import { pointInLabelBox } from './HitTester.ts';
import { getSelected } from './PlanoEngineSelection.ts';
import { etiquetaBajanteEn } from './mouseDownLabels.ts';
import {
  _tryCanalResizeHit,
  _tryBajanteHit,
  _tryRamalEndpointHit,
  _tryMultiSelEndpointHit,
  _tryMultiSelDrag,
} from './mouseDownHits.ts';

/** Decide qué captura el clic antes que el resto de la cascada, con prioridad fija (etiqueta de
 * bajante, texto rci (Red Contra Incendio), canal, fantasma, multi-selección, bajante, extremo
 * de ramal). Ej: con Alt se puede mover el ramal bajo una etiqueta. Devuelve handled y el sel
 * capturado en su punto original para el resto del flujo. */
export function intentaCapturaPrioritaria(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  isMultiSelectModifier: boolean,
  isAltModifier: boolean,
): { handled: boolean; sel: ReturnType<typeof getSelected> } {
  let sel: ReturnType<typeof getSelected> = null;
  // La selección de un fantasma de asociación entre pisos (selectedGhostId) nunca debe
  // sobrevivir a este clic — se limpia incondicionalmente al inicio para que CUALQUIER otro
  // acierto de abajo (la etiqueta de un bajante real, un ramal, etc.) parta de pizarra limpia.
  // Se re-fija abajo solo si ESTE clic realmente cae sobre el círculo propio de un fantasma.
  if (engine.tool === 'sel' && !isMultiSelectModifier && engine.selectedGhostId) {
    engine.selectedGhostId = null;
  }
  const labelBest = etiquetaBajanteEn(engine, x, y);
  if (labelBest === 'redInactiva') return { handled: true, sel };
  if (labelBest) {
    engine.selId = labelBest.id;
    engine._lblDragIsParent = labelBest.isParent;
    const b = engine.bajantes.find((bb) => bb.id === labelBest!.id);
    if (b) engine._emitSelect(b);
    engine.lblDrag = { id: labelBest.id, offX: labelBest.x, offY: labelBest.y };
    engine.render();
    return { handled: true, sel };
  }

  // Texto de Inicio/Final dibujado en la punta del ramal rci (Red Contra Incendio, ped. usuario:
  // arrastrable):
  // caja propia e independiente de la etiqueta principal y del cuerpo del trazo. Se prueba
  // ANTES de esos blancos para que el texto suelte al ramal, no al revés.
  for (const r of engine.ramales) {
    if (r.net !== 'rci' || engine._hiddenNets.has(r.net)) continue;
    const slots = [
      { slot: 'ini' as const, box: r._etiquetaBoxIni },
      { slot: 'fin' as const, box: r._etiquetaBoxFin },
    ];
    for (const { slot, box } of slots) {
      if (!box) continue;
      // La PUNTA manda: un clic sobre el extremo mismo nunca arrastra el texto (a zoom bajo la
      // caja del texto se extiende sobre la punta). Fuera de esos 4 px el texto sigue agarrable.
      const punta = r.pts[slot === 'ini' ? 0 : r.pts.length - 1];
      const cPunta = engine.toCvs(punta[0], punta[1]);
      if (Math.hypot(x - cPunta.x, y - cPunta.y) < 4) continue;
      // Radio de respaldo ESCALADO con el zoom: el anclaje automático del texto está a
      // 13·zoom px de la punta y un radio fijo de 8 px se lo comía con zoom ≤ 0,6.
      const cercaDelCentro = Math.hypot(x - box.cx, y - box.cy) < 8 * engine.zoom;
      if (!pointInLabelBox(x, y, box) && !cercaDelCentro) continue;
      if (ensureActiveNet(engine, r.net)) return { handled: true, sel };
      engine.selId = r.id;
      engine.lblDrag = { id: r.id, offX: x - box.cx, offY: y - box.cy, slot, extremo: true };
      engine._emitSelect(r);
      engine.render();
      return { handled: true, sel };
    }
  }
  sel = getSelected(engine);

  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    if (_tryCanalResizeHit(engine, x, y, sel)) return { handled: true, sel };
  }

  // Fantasma de asociación entre pisos (associateBajanteAcrossFloors.ts) — marcador de
  // referencia puro, con su propio estado de selección (selectedGhostId), nunca dirige la
  // selección ni el arrastre de ramales/bajantes. selectedGhostId ya se limpió
  // incondicionalmente arriba; solo se re-fija si ESTE clic realmente cae sobre el círculo
  // propio de un fantasma.
  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    for (const g of engine.crossFloorGhosts) {
      if (!g._hitCircle) continue;
      const gDist = Math.hypot(x - g._hitCircle.x, y - g._hitCircle.y);
      if (gDist >= g._hitCircle.r) continue;
      // Un bajante real justo al lado de este marcador de referencia debe ganar siempre si está
      // genuinamente más cerca del clic — el fantasma es secundario, nunca se le permite
      // eclipsar un elemento real y editable.
      let realIsCloser = false;
      for (const b of engine.bajantes) {
        const c = engine.toCvs(b.x, b.y);
        if (Math.hypot(x - c.x, y - c.y) < gDist) {
          realIsCloser = true;
          break;
        }
        const lx = b.labelX ?? b.x,
          ly = b.labelY ?? b.y + 20;
        const lPos = engine.toCvs(lx, ly);
        if (Math.hypot(x - lPos.x, y - lPos.y) < gDist) {
          realIsCloser = true;
          break;
        }
      }
      if (realIsCloser) continue;
      engine.selectedGhostId = g.id;
      engine.selId = null;
      engine.render();
      return { handled: true, sel };
    }
  }

  // Ítem 7: el arrastre de conjunto multi-seleccionado nunca funcionaba en la práctica — el clic
  // sobre un bajante (_tryBajanteHit) o un extremo de ramal (_tryRamalEndpointHit) capturaba
  // primero y nunca llegaba a _tryMultiSelDrag. Si el elemento bajo el cursor pertenece a la
  // multi-selección (y no es un extremo, que sigue remodelando su ramal individual), el arrastre
  // de grupo gana.
  if (engine.tool === 'sel' && !isMultiSelectModifier && engine.multiSel.length > 0) {
    if (
      !_tryMultiSelEndpointHit(engine, x, y) &&
      _tryMultiSelDrag(engine, x, y, isMultiSelectModifier)
    )
      return { handled: true, sel };
  }

  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    if (_tryBajanteHit(engine, x, y, sel)) return { handled: true, sel };
  }

  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    if (_tryRamalEndpointHit(engine, x, y, isAltModifier)) return { handled: true, sel };
  }

  return { handled: false, sel };
}
