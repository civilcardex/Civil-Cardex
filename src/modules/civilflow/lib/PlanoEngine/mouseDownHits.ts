import type { IPlanoEngineCore, PlanoBajante, PlanoElement } from './PlanoState.ts';
import { ensureActiveNet } from './PlanoState.ts';
import { pointInLabelBox } from './HitTester.ts';
import { identificaExtremoRamal } from './ramalEndpointHit.ts';
import { selectAt } from './PlanoEngineSelection.ts';
import { canalRectHitDistance, canalMarco, esquinasCanalOBB } from './channelAssociation';
import { findCodoReventiladoLinks } from './PlanoEngineNetwork.ts';
import { indicesDeMotor } from './engineIndices';
import { _captureBajDragBackup } from './dragBackup.ts';

export { _captureBajDragBackup } from './dragBackup.ts';

/** Aciertos del mousedown (clic inicial) con elemento ya seleccionado o herramienta especial:
 * bajantes/canales/fantasmas entre pisos (con reserva de la etiqueta), cambio de tamaño de
 * canal, extremos de ramal y arrastre de multiselección. Ej: clic en «BAN1» sobre un canal ya
 * seleccionado agarra el bajante, no el canal. */

/** Intenta agarrar con este clic un bajante, montante, contador, calentador, canal o fantasma entre pisos; true si lo agarró y deja el arrastre preparado. El orden importa: primero la etiqueta, luego el símbolo, luego el fantasma y por último el cuerpo del canal.
 * Ej: clic sobre «BAN1» arrastra el bajante; sobre su símbolo lo selecciona.
 */
export function _tryBajanteHit(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  sel: PlanoElement | null,
): boolean {
  // Escanear todos los bajantes, elegir el mejor acierto de etiqueta (padre preferido sobre
  // fantasma, más cercano preferido)
  let bestB: (typeof engine.bajantes)[0] | null = null;
  let bestDist = Infinity;
  let bestIsGhost = false;
  for (const b of engine.bajantes) {
    if (engine._hiddenNets.has(b.net)) continue;
    if (engine.nivelActual && b.pisoBase !== engine.nivelActual.label) continue;
    const lx = b.labelX ?? b.x;
    const ly = b.labelY ?? b.y + 20;
    const lPos = engine.toCvs(lx, ly);
    const d = Math.hypot(x - lPos.x, y - lPos.y);
    if (d < 40) {
      if (ensureActiveNet(engine, b.net)) return true;
      const isGhost = b.pisoBase !== engine.nivelActual?.label;
      if (!bestB || (!isGhost && bestIsGhost) || (isGhost === bestIsGhost && d < bestDist)) {
        bestB = b;
        bestDist = d;
        bestIsGhost = isGhost;
      }
    }
    // Etiqueta de contador/calentador en posición desplazada
    if (b.tipo === 'contador' || b.tipo === 'calentador') {
      const clx = b.labelX ?? b.x - 25;
      const cly = b.labelY ?? b.y;
      const clPos = engine.toCvs(clx, cly);
      const cd = Math.hypot(x - clPos.x, y - clPos.y);
      if (cd < 50) {
        if (ensureActiveNet(engine, b.net)) return true;
        if (!bestB || cd < bestDist) {
          bestB = b;
          bestDist = cd;
          bestIsGhost = false;
        }
      }
    }
    // Acierto de SÍMBOLO (solo si no hubo acierto de etiqueta). El objetivo de clic de un canal
    // es su rectángulo visible (_canalBox), no un círculo, así que nunca se traga clics de un
    // bajante que quede dentro de él — los glifos reales ganan primero (gana el círculo más
    // cercano), y el cuerpo del canal solo agarra el clic cuando ningún glifo está en el punto.
    if (!bestB) {
      let symBest: { b: (typeof engine.bajantes)[0]; d: number } | null = null;
      for (const b of engine.bajantes) {
        if (b.tipo === 'canal') continue;
        if (engine._hiddenNets.has(b.net)) continue;
        if (engine.nivelActual && b.pisoBase !== engine.nivelActual.label) continue;
        const circ = b._circ;
        if (!circ) continue;
        const d = Math.hypot(x - circ.x, y - circ.y);
        if (d < circ.r && (!symBest || d < symBest.d)) symBest = { b, d };
      }
      if (symBest) {
        const b = symBest.b;
        if (ensureActiveNet(engine, b.net)) return true;
        if (b.id !== sel?.id) {
          engine.selId = b.id;
          engine._emitSelect(b);
          engine.render();
        }
        const dragAnchor = engine.toCvs(b.x, b.y);
        // Copia entre pisos: símbolo seleccionable pero no arrastrable (2 sitios de bajDrag).
        if (!b.copiaPiso)
          engine.bajDrag = { id: b.id, offX: x - dragAnchor.x, offY: y - dragAnchor.y };
        _captureBajDragBackup(engine, b);
        return true;
      }
      // Fantasma (proyección entre pisos) visible en ESTE piso dentro de un canal: debe poder
      // agarrarse/arrastrarse independientemente del canal — el canal no lo secuestra. Corre
      // ANTES del fallback del rectángulo del canal: sin esto, un clic sobre un fantasma que cae
      // dentro de un canal seleccionaba/movía siempre el canal (cuyo bajDrag arrastra al padre).
      const fg = engine.getBajantesFantasma();
      let gHit: PlanoBajante | null = null;
      for (const g of fg) {
        if (!g._ghost) continue;
        if (Math.hypot(x - g._ghost.x, y - g._ghost.y) < g._ghost.r) {
          gHit = g;
          break;
        }
      }
      if (!gHit) {
        for (const g of fg) {
          if (g._ghostLabelBox && pointInLabelBox(x, y, g._ghostLabelBox)) {
            gHit = g;
            break;
          }
        }
      }
      if (gHit) {
        if (ensureActiveNet(engine, gHit.net)) return true;
        engine.selId = gHit.id;
        engine._isGhostSel = true;
        engine._emitSelect(gHit);
        engine.render();
        if (gHit._ghostLabelBox && pointInLabelBox(x, y, gHit._ghostLabelBox)) {
          const c = gHit._ghostLabelBox;
          engine._lblDragIsParent = false;
          engine.lblDrag = { id: gHit.id, offX: x - c.cx, offY: y - c.cy };
        } else {
          // Anillo de ASOCIACIÓN entre pisos (su desplazamiento apunta a un conector LD_):
          // SIEMPRE bloqueado (orig. usuario) — su posición es la proyección del bajante del
          // otro piso y solo cambia arrastrando a ese bajante. Solo los anillos creados por
          // arrastre manual (Ldesvio con id secuencial) siguen siendo movibles.
          const assocRing =
            gHit.desplazamientos?.[engine.nivelActual?.label ?? '']?.Ldesvio?.startsWith('LD_');
          if (!assocRing) {
            engine.ghostDrag = {
              id: gHit.id,
              startX: x,
              startY: y,
              baseDx: gHit.desplazamientos?.[engine.nivelActual?.label ?? '']?.dx || 0,
              baseDy: gHit.desplazamientos?.[engine.nivelActual?.label ?? '']?.dy || 0,
            };
          }
        }
        return true;
      }
      for (const b of engine.bajantes) {
        if (b.tipo !== 'canal') continue;
        if (engine._hiddenNets.has(b.net)) continue;
        if (canalRectHitDistance(b, x, y, 4 * engine.zoom) === Infinity) continue;
        if (ensureActiveNet(engine, b.net)) return true;
        if (b.id !== sel?.id) {
          engine.selId = b.id;
          engine._emitSelect(b);
          engine.render();
        }
        const dragAnchor = engine.toCvs(b.x, b.y);
        // Copia entre pisos: símbolo seleccionable pero no arrastrable (2 sitios de bajDrag).
        if (!b.copiaPiso)
          engine.bajDrag = { id: b.id, offX: x - dragAnchor.x, offY: y - dragAnchor.y };
        _captureBajDragBackup(engine, b);
        return true;
      }
    }
  }
  if (bestB) {
    const lPos = engine.toCvs(bestB.labelX ?? bestB.x, bestB.labelY ?? bestB.y + 20);
    if (bestB.id !== sel?.id) {
      engine.selId = bestB.id;
      engine._emitSelect(bestB);
      engine.render();
    }
    engine._lblDragIsParent = true;
    engine.lblDrag = { id: bestB.id, offX: x - lPos.x, offY: y - lPos.y };
    return true;
  }
  return false;
}

/** Coge una esquina del rectángulo del canal ya seleccionado para redimensionarlo. Corre antes del
 *  chequeo de símbolo porque si no, esa esquina caería dentro del círculo y movería el canal entero.
 *  Ej: arrastrar la esquina inferior derecha ensancha el canal. */
export function _tryCanalResizeHit(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  sel: PlanoElement | null,
): boolean {
  const canal = sel as PlanoBajante | null;
  if (!canal || canal.tipo !== 'canal') return false;
  // Esquinas del OBB en canvas (no del AABB): en diagonal las manijas viven en el rombo.
  // Orden local: (0,0)=tl, (w,0)=tr, (w,h)=br, (0,h)=bl — con ángulo 0 coincide con el AABB.
  const m = canalMarco(engine.cmToPlanePx(1), canal);
  const corners = esquinasCanalOBB(m).map((p) => engine.toCvs(p.x, p.y));
  const names = ['tl', 'tr', 'br', 'bl'] as const;
  const grabbedIdx = corners.findIndex((c) => Math.hypot(x - c.x, y - c.y) < 10);
  if (grabbedIdx < 0) return false;
  const anchor = [
    { lx: m.w, ly: m.h },
    { lx: 0, ly: m.h },
    { lx: 0, ly: 0 },
    { lx: m.w, ly: 0 },
  ][grabbedIdx];
  engine.canalResizeDrag = {
    id: canal.id,
    corner: names[grabbedIdx],
    anchorLX: anchor.lx,
    anchorLY: anchor.ly,
    oX: m.x,
    oY: m.y,
    ang: m.angRad,
  };
  return true;
}

/** Intenta agarrar un extremo (la punta) de una tubería; si el acierto es dudoso (etiqueta de otro ramal encima o dos tramos que convergen), cede el clic y deja que selectAt decida cuál era.
 * Ej: clic a 5 px de la punta de RAF1 la estira; el mismo clic sobre el cuerpo solo selecciona.
 */
export function _tryRamalEndpointHit(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  isAlt = false,
): boolean {
  const id = identificaExtremoRamal(engine, x, y, isAlt);
  if (id.kind === 'sin-extremo') return false;
  if (id.kind === 'ceder') {
    selectAt(engine, x, y);
    return true;
  }
  const bestRamal = id.ramal;
  const bestPtIdx = id.ptIdx;

  if (ensureActiveNet(engine, bestRamal.net)) return true;
  engine.selId = bestRamal.id;
  engine.multiSel = [];
  engine._emitSelect(bestRamal);
  // Este es el camino de primer clic para agarrar el extremo de un ramal (corre antes de
  // _trySelRamalDrag, que solo maneja un SEGUNDO clic sobre un ramal ya seleccionado).
  // "Bloquear Movimiento" debe mantener inmutable la geometría del ramal — el checkbox del
  // menú contextual conmuta bloqueado, así que todo arrastre que escribiría pts está
  // condicionado a ello, incluido este. La selección misma sigue funcionando (el ramal queda
  // seleccionable, solo no arrastrable); la cascada (ser arrastrado porque un ramal conectado
  // se movió) sigue permitida, y los arrastres de cuerpo completo se condicionan en
  // _trySelRamalDrag abajo.

  /* Alt+clic estira aunque «Bloquear Movimiento-Longitud» esté activo (ped. usuario
   * 2026-12-10): el candado cierra el arrastre normal, no el gesto Alt explícito. */
  if (bestRamal.bloqueado && !isAlt) return false;

  const codoLinks = findCodoReventiladoLinks(engine, bestRamal, bestPtIdx);
  if (codoLinks.length > 0) {
    const backups: Record<string, number[][]> = {};
    for (const link of codoLinks) {
      const other = indicesDeMotor(engine).ramales.get(link.id);
      if (other) backups[link.id] = structuredClone(other.pts);
    }
    engine._dragLinkedBackupPts = backups;
  } else {
    engine._dragLinkedBackupPts = null;
  }

  engine._dragBackupPts = structuredClone(bestRamal.pts);
  engine.ptDrag = {
    id: bestRamal.id,
    ptIdx: bestPtIdx,
    slideConstraint: id.slideConstraint,
    linkedPts: codoLinks.length > 0 ? codoLinks : undefined,
  };
  engine.render();
  return true;
}

export { _tryMultiSelEndpointHit, _tryMultiSelDrag } from './multiSelectionHits.ts';
