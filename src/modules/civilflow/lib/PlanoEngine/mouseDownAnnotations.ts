import { isArea, isTextAnnotation, type IPlanoEngineCore } from './PlanoState.ts';
import {
  type TextCorner,
  oppositeTextCorner,
  textLocalCorner,
  rotateLocalPoint,
} from './textAnnotationGeometry.ts';
import { bajanteHitDistance } from './channelAssociation';
import { pointInLabelBox, pointToSegmentDist } from './HitTester.ts';
import { puntoEnPoligono } from '../shared/geometry.ts';
import { guideBodyHit } from './guideLines.ts';
import { getSelected, selectAt } from './PlanoEngineSelection.ts';

/** Radio de golpe de un tirador de vértice, en PÍXELES DE PANTALLA (12 ratón / 20 táctil),
 *  independiente del zoom. Se divide por zoom para comparar en coordenadas de plano.
 *  Ej: zoom 2 → tolerancia 6 unidades de plano con ratón, 10 con dedo. */
function tolTirador(engine: { zoom: number }): number {
  const tactil =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return (tactil ? 20 : 12) / (engine.zoom || 1);
}

/** Busca el tirador más cercano del área seleccionada, incluso por fuera del contorno.
 * Al pulsar a 4 píxeles de una esquina mantiene ese desfase durante el arrastre. */
export function intentarVerticeArea(engine: IPlanoEngineCore, x: number, y: number): boolean {
  if (!engine.selId || engine.multiSel.length) return false;
  const area = engine.areas.find((a) => a.id === engine.selId);
  if (
    !area ||
    (area.net && (engine._hiddenNets.has(area.net) || engine._lockedNets?.has(area.net)))
  )
    return false;
  const p = engine.toPlane(x, y);
  let distancia = tolTirador(engine);
  let idx = -1;
  for (let i = 0; i < area.pts.length; i++) {
    const d = Math.hypot(area.pts[i][0] - p.x, area.pts[i][1] - p.y);
    if (d < distancia) {
      distancia = d;
      idx = i;
    }
  }
  if (idx < 0) return false;
  const [vx, vy] = area.pts[idx];
  engine.areaPtDrag = { id: area.id, idx, offX: vx - p.x, offY: vy - p.y };
  engine.render();
  return true;
}

/** Maneja textos y áreas después de los controles de ramal y bajante. */
export function intentarTextosYAreas(
  engine: IPlanoEngineCore,
  sel: ReturnType<typeof getSelected>,
  x: number,
  y: number,
  isMultiSelectModifier: boolean,
): boolean {
  if (isTextAnnotation(sel) && sel._box && sel.id?.startsWith('T')) {
    const b = sel._box;
    // Cualquiera de las 4 esquinas se puede arrastrar para redimensionar. El ancla es la esquina
    // OPUESTA en el marco local (sin rotar) de la caja — calculada con las mismas fórmulas que
    // renderTextAnnotations.ts usa para dibujarla — para que la posición de canvas de esa
    // esquina quede exactamente fija mientras se redimensiona, sin importar qué esquina se agarró
    // ni si el texto está rotado.
    const corners: { x: number; y: number; corner: TextCorner }[] = [
      { x: b.x, y: b.y, corner: 'tl' },
      { x: b.x + b.w, y: b.y, corner: 'tr' },
      { x: b.x, y: b.y + b.h, corner: 'bl' },
      { x: b.x + b.w, y: b.y + b.h, corner: 'br' },
    ];
    const grabbed = corners.find((c) => Math.hypot(x - c.x, y - c.y) < 10);
    if (grabbed) {
      const fs = engine.mm2cvs(sel.fontMm || 2.5);
      const pad = 5 * engine.zoom;
      const boxWFull = (sel.boxW > 0 ? sel.boxW * engine.zoom : b.w - pad * 2) + pad * 2;
      const boxHFull = fs + pad * 2;
      const angle = ((sel.textAngle || 0) * Math.PI) / 180;
      const c = engine.toCvs(sel.x + (sel.lblOffX || 0), sel.y + (sel.lblOffY || 0));
      const anchorCorner = oppositeTextCorner(grabbed.corner);
      const local = textLocalCorner(anchorCorner, fs, pad, boxWFull, boxHFull);
      const rot = rotateLocalPoint(local.lx, local.ly, angle);
      const anchorX = c.x + rot.x;
      const anchorY = c.y + rot.y;
      engine.txtResize = {
        id: sel.id,
        corner: grabbed.corner,
        anchorX,
        anchorY,
        startDist: Math.hypot(x - anchorX, y - anchorY),
        origFontMm: sel.fontMm || 2.5,
        origBoxWpx: boxWFull,
      };
      return true;
    }
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      const tp = engine.toPlane(x, y);
      engine.txtDrag = { id: sel.id, startX: tp.x, startY: tp.y, origX: sel.x, origY: sel.y };
      return true;
    }
  }

  if (
    isArea(sel) &&
    sel._polyBox &&
    !isMultiSelectModifier &&
    (!sel.net || !engine._hiddenNets.has(sel.net))
  ) {
    const pb = sel._polyBox;
    const tp = engine.toPlane(x, y);
    if (
      x >= pb.x &&
      x <= pb.x + pb.w &&
      y >= pb.y &&
      y <= pb.y + pb.h &&
      puntoEnPoligono([tp.x, tp.y], sel.pts)
    ) {
      for (const b of engine.bajantes) {
        if (Number.isFinite(bajanteHitDistance(b, x, y))) {
          selectAt(engine, x, y, isMultiSelectModifier);
          return true;
        }
      }
      const fg = engine.getBajantesFantasma();
      for (const b of fg) {
        if (b._ghost) {
          const d = Math.hypot(x - b._ghost.x, y - b._ghost.y);
          if (d < b._ghost.r) {
            selectAt(engine, x, y, isMultiSelectModifier);
            return true;
          }
        }
      }
      engine.areaDrag = { id: sel.id, startX: tp.x, startY: tp.y };
      return true;
    }
  }

  for (const t of engine.textAnnots) {
    if (t._box) {
      const b = t._box;
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        // Ctrl+clic sobre un texto: toggle en la multiselección (antes single-select temprano
        // que nunca dejaba entrar textos al conjunto con el modificador).
        if (isMultiSelectModifier) {
          if (engine.selId && !engine.multiSel.includes(engine.selId)) {
            engine.multiSel.push(engine.selId);
          }
          engine.selId = null;
          if (engine.multiSel.includes(t.id)) {
            engine.multiSel = engine.multiSel.filter((m) => m !== t.id);
          } else {
            engine.multiSel.push(t.id);
          }
          engine._emitSelect(null);
          engine.render();
          return true;
        }
        engine.selId = t.id;
        const tp = engine.toPlane(x, y);
        engine.txtDrag = { id: t.id, startX: tp.x, startY: tp.y, origX: t.x, origY: t.y };
        engine._emitSelect(t);
        engine.render();
        return true;
      }
    }
  }

  // PUNTO (orig. usuario): áreas en MULTISELECCIÓN (shift+clic) — mismo toggle que ramales.
  const toggleMultiArea = (id: string): boolean => {
    if (!isMultiSelectModifier) return false;
    if (engine.selId && !engine.multiSel.includes(engine.selId)) engine.multiSel.push(engine.selId);
    engine.selId = null;
    if (engine.multiSel.includes(id)) engine.multiSel = engine.multiSel.filter((m) => m !== id);
    else engine.multiSel.push(id);
    engine._emitSelect(null);
    engine.render();
    return true;
  };

  for (const a of engine.areas) {
    if (a._labelBox && pointInLabelBox(x, y, a._labelBox)) {
      if (toggleMultiArea(a.id)) return true;
      engine.selId = a.id;
      const lPos = engine.toCvs(a.labelX, a.labelY);
      engine.lblDrag = { id: a.id, offX: x - lPos.x, offY: y - lPos.y };
      engine._emitSelect(a);
      engine.render();
      return true;
    }
  }

  for (const a of engine.areas) {
    if (a._polyBox && (!a.net || !engine._hiddenNets.has(a.net))) {
      const b = a._polyBox;
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const tp = engine.toPlane(x, y);
      if (puntoEnPoligono([tp.x, tp.y], a.pts)) {
        let bajAtPos = false;
        for (const bb of engine.bajantes) {
          if (Number.isFinite(bajanteHitDistance(bb, x, y))) {
            bajAtPos = true;
            break;
          }
        }
        if (!bajAtPos) {
          const fg = engine.getBajantesFantasma();
          for (const bb of fg) {
            if (bb._ghost && Math.hypot(x - bb._ghost.x, y - bb._ghost.y) < bb._ghost.r) {
              bajAtPos = true;
              break;
            }
          }
        }
        // Ramal cerca del clic (orig. usuario): los ramales que cruzan o pasan por dentro de
        // un área siguen seleccionables — el área cede igual que cede ante un bajante
        // (vértice ≤12px, cuerpo ≤8px, mismos umbrales que el hit de ramal).
        let ramalAtPos = false;
        if (!bajAtPos) {
          for (const r of engine.ramales) {
            if (!r.pts || r.pts.length < 2) continue;
            for (let i = 0; i < r.pts.length && !ramalAtPos; i++) {
              const c = engine.toCvs(r.pts[i][0], r.pts[i][1]);
              if (Math.hypot(x - c.x, y - c.y) < 12) ramalAtPos = true;
            }
            for (let i = 0; i < r.pts.length - 1 && !ramalAtPos; i++) {
              const p1 = engine.toCvs(r.pts[i][0], r.pts[i][1]);
              const p2 = engine.toCvs(r.pts[i + 1][0], r.pts[i + 1][1]);
              if (pointToSegmentDist(x, y, p1.x, p1.y, p2.x, p2.y) < 8) ramalAtPos = true;
            }
            if (ramalAtPos) break;
          }
        }
        if (bajAtPos || ramalAtPos) break;
        if (toggleMultiArea(a.id)) return true;
        // PUNTO (orig. usuario): presionar dentro de un área NO seleccionada NO la agarra —
        // el arrastre debe poder convertirse en RECUADRO de multiselección. El click simple
        // (sin arrastre) la selecciona en handleDragUp vía _areaClickCandidate. Si ya está
        // seleccionada, sí se agarra para moverla.
        const yaSeleccionada = engine.multiSel.includes(a.id) || engine.selId === a.id;
        if (!yaSeleccionada) {
          engine.marqueeRect = { x1: x, y1: y, x2: x, y2: y };
          engine._areaClickCandidate = a.id;
          engine.render();
          return true;
        }
        engine.selId = a.id;
        engine.areaDrag = { id: a.id, startX: tp.x, startY: tp.y };
        engine._emitSelect(a);
        engine.render();
        return true;
      }
    }
  }
  return false;
}

/** Selecciona una guía si las etapas anteriores del clic no encontraron otro elemento. */
export function intentarGuia(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  isMultiSelectModifier: boolean,
): boolean {
  // Línea guía: clic sobre su caja de hit-test (el rectángulo fino que pinta
  // renderGuideLines) → selección + arrastre de cuerpo completo. Va DESPUÉS de todos los
  // aciertos de ramal/bajante (una guía cruzando un ramal no debe robarle el clic) y antes del
  // selectAt genérico.
  if (engine.tool === 'sel' && !isMultiSelectModifier) {
    for (const g of engine.guideLines) {
      const inBox = g._labelBox && pointInLabelBox(x, y, g._labelBox);
      const tpHit = engine.toPlane(x, y);
      if (!inBox && !guideBodyHit(engine, g, tpHit.x, tpHit.y)) continue;
      engine.selId = g.id;
      engine._emitSelect(g);
      const tp = engine.toPlane(x, y);
      // Ítem 2: si el clic cae sobre CUALQUIER vértice de la guía → arrastre de ese vértice
      // (edición individual); si no, arrastre de cuerpo completo.
      const END_TOL = 12;
      let endIdx: number | undefined;
      if (g.pts.length >= 2) {
        let bestD = Infinity;
        g.pts.forEach((p, i) => {
          const c = engine.toCvs(p[0], p[1]);
          const d = Math.hypot(x - c.x, y - c.y);
          if (d < bestD) {
            bestD = d;
            endIdx = i;
          }
        });
        if (bestD > END_TOL) endIdx = undefined;
      }
      engine.guideDrag = {
        id: g.id,
        startX: tp.x,
        startY: tp.y,
        origPts: g.pts.map((pt) => [...pt] as [number, number]),
        endIdx,
      };
      engine.render();
      return true;
    }
  }
  return false;
}
