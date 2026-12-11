/**
 * Inicio de la interacción del motor (mouse down): decide QUÉ agarró el usuario según prioridad fija (etiquetas, marcadores XFG entrepisos, contador, bajantes, extremos/cuerpo de ramal, canales, cotas, guías) y activa el arrastre que corresponda.
 * Ej: clic sobre la etiqueta de un bajante la agarra sin mover el cuerpo — la tolerancia de golpe la da bajanteHitDistance.
 */
import type { IPlanoEngineCore, PlanoBajante } from './PlanoState.ts';
import { ensureActiveNet } from './PlanoState.ts';
import { esNodoPuntual, canalIdDe } from './nodeTypes.ts';
import { bajanteAsociadoACanal } from './channelAssociation';
import { pointInLabelBox, pointOnAnyBodySegment } from './HitTester.ts';
import { getSelected, selectAt } from './PlanoEngineSelection.ts';
import { intentarTextosYAreas, intentarGuia } from './mouseDownAnnotations.ts';
import { etiquetaBajanteEn, cajaEtiquetaRamalEn } from './mouseDownLabels.ts';
import {
  _tryCanalResizeHit,
  _tryBajanteHit,
  _tryRamalEndpointHit,
  _tryMultiSelEndpointHit,
  _tryMultiSelDrag,
} from './mouseDownHits.ts';
import { _trySelBajanteDrag, _trySelDimDrag, _trySelRamalDrag } from './mouseDownDrags.ts';

export { collectConnectedGraph } from './mouseDownDrags.ts';

/** Primer clic con la herramienta sel: reparte el golpe entre etiquetas de bajante, fantasmas, cotas, guías, textos, áreas, vértices/extremos de ramal y cuerpos — con prioridad fija; activa el arrastre que corresponda. */
export function handleSelectDown(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  isMultiSelectModifier: boolean = false,
  isAltModifier: boolean = false,
): void {
  const wasGhostSel = engine._isGhostSel;
  engine._isGhostSel = false;
  engine._lblDragIsParent = false;
  // Traza de diagnóstico del flujo de selección para DEV — documenta qué ramal/bajante ganó en
  // cada etapa y por qué. Se imprime desde _onDownHandler (PlanoEngine.ts) solo en dev.
  if (import.meta.env?.DEV) {
    engine._debugSel = { x, y, notes: [] as string[], final: null as string | null };
  }
  // La selección de un fantasma de asociación entre pisos (selectedGhostId) nunca debe
  // sobrevivir a este clic — se limpia incondicionalmente al inicio para que CUALQUIER otro
  // acierto de abajo (la etiqueta de un bajante real, un ramal, etc.) parta de pizarra limpia.
  // Se re-fija abajo solo si ESTE clic realmente cae sobre el círculo propio de un fantasma.
  if (engine.tool === 'sel' && !isMultiSelectModifier && engine.selectedGhostId) {
    engine.selectedGhostId = null;
  }
  const labelBest = etiquetaBajanteEn(engine, x, y);
  if (labelBest === 'redInactiva') return;
  if (labelBest) {
    engine.selId = labelBest.id;
    engine._lblDragIsParent = labelBest.isParent;
    const b = engine.bajantes.find((bb) => bb.id === labelBest!.id);
    if (b) engine._emitSelect(b);
    engine.lblDrag = { id: labelBest.id, offX: labelBest.x, offY: labelBest.y };
    engine.render();
    return;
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
      if (ensureActiveNet(engine, r.net)) return;
      engine.selId = r.id;
      engine.lblDrag = { id: r.id, offX: x - box.cx, offY: y - box.cy, slot, extremo: true };
      engine._emitSelect(r);
      engine.render();
      return;
    }
  }
  const sel = getSelected(engine);

  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    if (_tryCanalResizeHit(engine, x, y, sel)) return;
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
      return;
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
      return;
  }

  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    if (_tryBajanteHit(engine, x, y, sel)) return;
  }

  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    if (_tryRamalEndpointHit(engine, x, y, isAltModifier)) return;
  }

  if (_tryMultiSelDrag(engine, x, y, isMultiSelectModifier)) return;

  if (engine.multiSel.length > 0 && !isMultiSelectModifier) {
    engine.multiSel = [];
  }

  if (_trySelBajanteDrag(engine, x, y, sel, wasGhostSel)) return;
  if (_trySelDimDrag(engine, x, y, sel)) return;
  if (_trySelRamalDrag(engine, x, y, sel, isAltModifier)) return;

  if (sel && 'labelX' in sel && !sel.id?.startsWith('T')) {
    if (sel._labelBox && pointInLabelBox(x, y, sel._labelBox)) {
      const lPos = engine.toCvs(sel.labelX!, sel.labelY!);
      engine.lblDrag = { id: sel.id, offX: x - lPos.x, offY: y - lPos.y };
      return;
    }
    if (!(
      esNodoPuntual(sel) &&
      (sel.tipo === 'bajante' ||
        sel.tipo === 'montante' ||
        sel.tipo === 'red_publica' ||
        sel.tipo === 'contador' ||
        sel.tipo === 'calentador' ||
        sel.id?.startsWith('B'))
    )) {
      const lPos = engine.toCvs(sel.labelX!, sel.labelY!);
      if (Math.hypot(x - lPos.x, y - lPos.y) < 12) {
        engine.lblDrag = { id: sel.id, offX: x - lPos.x, offY: y - lPos.y };
        return;
      }
    }
  }

  if (intentarTextosYAreas(engine, sel, x, y, isMultiSelectModifier)) return;

  const boxHit = cajaEtiquetaRamalEn(engine, x, y);
  if (boxHit) {
    if (ensureActiveNet(engine, boxHit.r.net)) return;
    engine.selId = boxHit.r.id;
    // El OFFSET del arrastre se toma del ANCLA (labelX/labelY → canvas), no del centro
    // pintado de la caja: el renderer vuelve a sumar el gap al ancla, así que anclar al
    // centro pintado hacía que la etiqueta SALTARA un gap entero en el primer mousemove y
    // quedara con ese bias todo el drag (ped. usuario: "la etiqueta no sigue al cursor").
    const lPosB = engine.toCvs(boxHit.r.labelX, boxHit.r.labelY);
    engine.lblDrag = { id: boxHit.r.id, offX: x - lPosB.x, offY: y - lPosB.y };
    engine._emitSelect(boxHit.r);
    engine.render();
    return;
  }
  const lblBodyOwner = pointOnAnyBodySegment(
    engine.ramales,
    x,
    y,
    (px, py) => engine.toCvs(px, py),
    engine.mm2cvs(3),
  );
  for (const r of engine.ramales) {
    if (lblBodyOwner && r.id !== lblBodyOwner) continue;
    const lPos = engine.toCvs(r.labelX, r.labelY);
    const inBox = r._labelBox && pointInLabelBox(x, y, r._labelBox);
    const nearPoint = Math.hypot(x - lPos.x, y - lPos.y) < 12;
    if (inBox || nearPoint) {
      if (ensureActiveNet(engine, r.net)) return;
      engine.selId = r.id;
      // El arrastre nace del centro PINTADO: tomar una etiqueta que el des-tapado desplazó en
      // pantalla no puede saltar el cursor al punto medio del trazo (nearPoint sigue midiendo
      // contra labelX/labelY, que es el ancla real de la etiqueta).
      const lbl0 = r._labelBox ? { x: r._labelBox.cx, y: r._labelBox.cy } : lPos;
      engine.lblDrag = { id: r.id, offX: x - lbl0.x, offY: y - lbl0.y };
      engine._emitSelect(r);
      engine.render();
      return;
    }
  }

  // Etiqueta de accesorio de sifón ("S D=...") — su propia caja arrastrable, separada de la
  // etiqueta principal del ramal, una por extremo porque un ramal puede llevar un sifón en
  // ambas puntas.
  for (const r of engine.ramales) {
    if (lblBodyOwner && r.id !== lblBodyOwner) continue;
    const slots: Array<{ slot: 'ini' | 'fin'; box: typeof r._sifonLabelBoxIni }> = [
      { slot: 'ini', box: r._sifonLabelBoxIni },
      { slot: 'fin', box: r._sifonLabelBoxFin },
    ];
    for (const { slot, box } of slots) {
      if (!box) continue;
      // Ítem usuario: fallback por cercanía al centro (12px) — la caja del frame anterior
      // puede quedar chica/desfasada a zoom bajo y la etiqueta se volvía inseleccionable.
      const nearCenter = Math.hypot(x - box.cx, y - box.cy) < 12;
      if (!pointInLabelBox(x, y, box) && !nearCenter) continue;
      if (ensureActiveNet(engine, r.net)) return;
      engine.selId = r.id;
      engine.lblDrag = { id: r.id, offX: x - box.cx, offY: y - box.cy, slot };
      engine._emitSelect(r);
      engine.render();
      return;
    }
  }

  // Acierto directo de etiqueta usando solo labelX/labelY — se salta posibles problemas de
  // _labelBox.
  let bestB: (typeof engine.bajantes)[0] | null = null;
  let bestDist = Infinity;
  let bestIsGhost = false;
  for (const b of engine.bajantes) {
    if (engine.nivelActual && b.pisoBase !== engine.nivelActual.label) continue;
    const lx = b.labelX ?? b.x;
    const ly = b.labelY ?? b.y + 20;
    const lPos = engine.toCvs(lx, ly);
    const d = Math.hypot(x - lPos.x, y - lPos.y);
    if (d < 40) {
      if (ensureActiveNet(engine, b.net)) return;
      const isGhost = b.pisoBase !== engine.nivelActual?.label;
      // Preferir no-fantasma (padre) sobre fantasma, y más cercano sobre más lejano
      if (!bestB || (!isGhost && bestIsGhost) || (isGhost === bestIsGhost && d < bestDist)) {
        bestB = b;
        bestDist = d;
        bestIsGhost = isGhost;
      }
    }
  }
  if (bestB) {
    const lPos = engine.toCvs(bestB.labelX ?? bestB.x, bestB.labelY ?? bestB.y + 20);
    engine.selId = bestB.id;
    engine._emitSelect(bestB);
    engine._lblDragIsParent = true;
    engine.lblDrag = { id: bestB.id, offX: x - lPos.x, offY: y - lPos.y };
    engine.render();
    return;
  }

  const fg = engine.getBajantesFantasma();
  let gFound: PlanoBajante | null = null,
    gMin = Infinity;

  for (const b of fg) {
    if (b._ghostLabelBox && pointInLabelBox(x, y, b._ghostLabelBox)) {
      if (ensureActiveNet(engine, b.net)) return;
      engine.selId = b.id;
      engine._isGhostSel = true;
      // El fantasma siempre tiene su propia posición de etiqueta independiente (ghostData por
      // nivel) — nunca debe redirigirse a arrastrar la etiqueta del padre en su lugar.
      const gd = b.ghostData?.[engine.nivelActual?.label ?? ''] || {};
      let lx: number, ly: number;
      if (gd.labelX != null && gd.labelY != null) {
        lx = gd.labelX;
        ly = gd.labelY;
      } else {
        const disp = b.desplazamientos?.[engine.nivelActual?.label ?? ''];
        const gx = b.x + (disp ? disp.dx : 0);
        const gy = b.y + (disp ? disp.dy : 0);
        let ghostAngle = 0;
        const firstRamal = b.recibeDeIds?.length
          ? engine.ramales.find((rr) => rr.id === b.recibeDeIds![0])
          : engine.ramales.find(
              (rr) => rr.pts?.length && Math.hypot(rr.pts[0][0] - gx, rr.pts[0][1] - gy) < 12,
            );
        if (firstRamal && firstRamal.pts && firstRamal.pts.length >= 2) {
          const dx = firstRamal.pts[1][0] - firstRamal.pts[0][0];
          const dy = firstRamal.pts[1][1] - firstRamal.pts[0][1];
          if (Math.hypot(dx, dy) > 0.1) {
            ghostAngle = Math.atan2(dy, dx);
          }
        } else {
          ghostAngle = ((b.labelAngle || 0) * Math.PI) / 180;
        }
        const c = engine.toCvs(gx, gy);
        const distPx = engine.mm2cvs(15);
        const cLx = c.x + distPx * Math.cos(ghostAngle);
        const cLy = c.y + distPx * Math.sin(ghostAngle);
        const pL = engine.toPlane(cLx, cLy);
        lx = pL.x;
        ly = pL.y;
      }
      const lPos = engine.toCvs(lx, ly);
      const dGhost = Math.hypot(x - lPos.x, y - lPos.y);
      // Antes de comprometerse con el fantasma: revisar si alguna etiqueta de padre no-fantasma
      // está más cerca
      let bestParent: typeof b | null = null,
        bestPDist = Infinity;
      for (const pb of engine.bajantes) {
        if (bajanteAsociadoACanal(b) && bajanteAsociadoACanal(pb) && canalIdDe(b) === canalIdDe(pb))
          continue;
        if (pb.pisoBase !== engine.nivelActual?.label) continue;
        const plx = pb.labelX ?? pb.x;
        const ply = pb.labelY ?? pb.y + 20;
        const pp = engine.toCvs(plx, ply);
        const pd = Math.hypot(x - pp.x, y - pp.y);
        if (pd < 40 && pd < bestPDist) {
          bestParent = pb;
          bestPDist = pd;
        }
      }
      if (bestParent && bestPDist < dGhost) {
        engine._isGhostSel = false;
        engine._lblDragIsParent = true;
        const pp = engine.toCvs(
          bestParent.labelX ?? bestParent.x,
          bestParent.labelY ?? bestParent.y + 20,
        );
        engine.lblDrag = { id: bestParent.id, offX: x - pp.x, offY: y - pp.y };
        engine._emitSelect(bestParent);
        engine.render();
        return;
      }
      engine._lblDragIsParent = false;
      engine.lblDrag = { id: b.id, offX: x - lPos.x, offY: y - lPos.y };
      engine._emitSelect(b);
      engine.render();
      return;
    }
  }

  for (const b of fg) {
    if (b._ghost) {
      const d = Math.hypot(x - b._ghost.x, y - b._ghost.y);
      if (d < b._ghost.r && d < gMin) {
        gMin = d;
        gFound = b as PlanoBajante;
      }
    }
  }
  if (gFound) {
    if (ensureActiveNet(engine, gFound.net)) return;
    engine.selId = gFound.id;
    engine._isGhostSel = true;
    engine._emitSelect(gFound);
    engine.render();
    engine.ghostDrag = {
      id: gFound.id,
      startX: x,
      startY: y,
      baseDx: gFound.desplazamientos?.[engine.nivelActual?.label ?? '']?.dx || 0,
      baseDy: gFound.desplazamientos?.[engine.nivelActual?.label ?? '']?.dy || 0,
    };
    return;
  }
  if (intentarGuia(engine, x, y, isMultiSelectModifier)) return;

  selectAt(engine, x, y, isMultiSelectModifier);
  if (
    engine.tool === 'sel' &&
    !engine.ptDrag &&
    !engine.ramalDrag &&
    !engine.bajDrag &&
    !engine.ghostDrag &&
    !engine.guideDrag &&
    !engine.lblDrag &&
    !engine.txtDrag &&
    !engine.areaDrag &&
    !engine.dimDrag &&
    !engine.multiDrag &&
    !engine.selId
  ) {
    if (!isMultiSelectModifier) {
      engine.multiSel = [];
    }
    engine.marqueeRect = { x1: x, y1: y, x2: x, y2: y };
  }
}
