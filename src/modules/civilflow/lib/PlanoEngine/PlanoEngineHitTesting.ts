import type { IPlanoEngineCore, PlanoElement } from './PlanoState.ts';
import { canalRectHitDistance } from './channelAssociation';
import { pointInLabelBox, pointInPoly, pointOnAnyBodySegment } from './HitTester.ts';
import { proyectarEnSegmento } from '../shared/geometry.ts';

/** Hit-test del clic derecho: fantasma desplazado > contador > bajante/montante > canal > cuerpo y extremos de ramal, prioridad en ese orden. Responde QUÉ hay bajo el cursor para abrir el menú contextual correcto. */

/** Qué encontró el clic derecho: el elemento, si fue sobre su fantasma entrepisos y si cayó en un punto medio del ramal (para insertar vértice). */
interface ContextMenuHitResult {
  element: PlanoElement;
  isGhostClick: boolean;
  ramalEndpoint?: { idx: number; x: number; y: number } | null;
  /** Cuerpo del ramal bajo el clic (punto de insercion entre 2 vertices, tol 12 px). */
  midRamalHit?: { segmentIdx: number; x: number; y: number } | null;
  clientX: number;
  clientY: number;
}

/** Distancia del punto (x,y) al segmento p1→p2 (coords canvas) con el `t` de proyección
 *  (0=p1, 1=p2, recortado). La usan los bucles de hit-test de ramal/guía (umbral 12 px) —
 *  el ramal necesita `t` para ofrecer el punto medio de inserción de vértice. */
function distTtoSegCvs(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  x: number,
  y: number,
): { d: number; t: number } {
  const pr = proyectarEnSegmento([x, y], [p1.x, p1.y], [p2.x, p2.y]);
  return pr ? { d: pr.dist, t: pr.t } : { d: Math.hypot(x - p1.x, y - p1.y), t: 0 };
}

/** Reparte el clic derecho del lienzo entre los candidatos (fantasma con desplazamiento, contador, bajante, canal, cuerpo/extremo de ramal) y devuelve el ganador con la posición del mouse para anclar el menú. */
export function hitTestRightClick(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  clientX: number,
  clientY: number,
): ContextMenuHitResult | null {
  const zoom = engine.zoom;

  // Revisar primero los bajantes fantasma (máxima prioridad), salvo que se solapen con un
  // bajante real sin desplazamiento
  const fg = engine.getBajantesFantasma();
  for (const b of fg) {
    if (engine._hiddenNets.has(b.net)) continue;
    if (b._ghost) {
      const d = Math.hypot(x - b._ghost.x, y - b._ghost.y);
      // Si el fantasma no está desplazado de su padre (misma posición), saltar la detección de
      // fantasma para que el bajante padre pueda recibir el clic derecho normalmente
      const disp = b.desplazamientos?.[engine.nivelActual?.label ?? ''];
      const isDisplaced = disp && (Math.abs(disp.dx) > 0.5 || Math.abs(disp.dy) > 0.5);
      if (!isDisplaced) continue;
      if (d <= b._ghost.r) {
        return { element: b, isGhostClick: true, clientX, clientY };
      }
      if (b._ghostLabelBox && pointInLabelBox(x, y, b._ghostLabelBox)) {
        return { element: b, isGhostClick: true, clientX, clientY };
      }
    }
  }

  // Revisar Contador (caja + flecha) ANTES que ramales — ambos deben ser clicables sin
  // interferirse. Redes ocultas: sus elementos no se seleccionan (orig. usuario).
  for (const b of engine.bajantes) {
    if (b.tipo === 'contador') {
      if (engine._hiddenNets.has(b.net)) continue;
      const c = engine.toCvs(b.x, b.y);
      const hitR = Math.max(22 * zoom, 10 * zoom + 8);
      // Área de la caja
      if (Math.hypot(x - c.x, y - c.y) <= hitR) {
        return { element: b, isGhostClick: false, clientX, clientY };
      }
      // Área de la flecha debajo de la caja
      const arrowLeft = c.x - 50 * zoom;
      const arrowRight = c.x + 50 * zoom;
      const arrowTop = c.y + 10 * zoom;
      const arrowBottom = c.y + 10 * zoom + 50 * zoom;
      if (x >= arrowLeft && x <= arrowRight && y >= arrowTop && y <= arrowBottom) {
        return { element: b, isGhostClick: false, clientX, clientY };
      }
    }
  }

  // Revisar bajantes reales (círculo o etiqueta) ANTES que ramales para que el bajante gane
  // cuando se solapan. Los canales se revisan EN SEGUNDO lugar: un bajante (de cualquier red)
  // dentro del rectángulo de un canal debe ganarle al canal, que es una canaleta de fondo — así
  // el clic derecho sobre el bajante abre el menú del bajante, no el del canal.
  for (const b of engine.bajantes) {
    if (b.tipo === 'canal') continue;
    if (engine._hiddenNets.has(b.net)) continue;
    const c = engine.toCvs(b.x, b.y);
    const hitOnCircle =
      Math.hypot(x - c.x, y - c.y) <= (b._circ?.r || Math.max(8 * zoom, 10 * zoom));
    const hitOnLabel = b._labelBox && pointInLabelBox(x, y, b._labelBox);
    if (hitOnCircle || hitOnLabel) {
      return { element: b, isGhostClick: false, clientX, clientY };
    }
  }

  // Clic sobre el CUERPO de un ramal: ese ramal es el target del menú, aunque el extremo de
  // otro ramal (host, ll que cruza la unión) quede a <12px del clic — el menú no debe abrirse
  // para el ramal equivocado.
  const bodyOwnerId = pointOnAnyBodySegment(
    engine.ramales.filter((r) => !engine._hiddenNets.has(r.net)),
    x,
    y,
    (px, py) => engine.toCvs(px, py),
    engine.mm2cvs(3),
  );
  // Revisar ramales (las redes OCULTAS no se seleccionan — orig. usuario)
  for (const r of engine.ramales) {
    if (engine._hiddenNets.has(r.net)) continue;
    let hitOnRamal = false;
    let ramalEndpoint: { idx: number; x: number; y: number } | null = null;
    let midRamalHit: { segmentIdx: number; x: number; y: number } | null = null;

    if (r.pts) {
      // Revisar primero los vértices de accesorio a mitad de ramal existentes (radio 12px). El
      // chequeo de segmento de abajo solo reporta un midRamalHit para 0.05 < t < 0.95 (para no
      // chocar con aciertos de extremo), lo que significa que un clic justo sobre un vértice
      // accMed existente nunca se detectaría — esto hacía imposible editar/quitar un accesorio
      // de mitad de ramal existente.
      if (r.accMed) {
        for (const key of Object.keys(r.accMed)) {
          const m = key.match(/^accMed(\d+)$/);
          if (!m) continue;
          const idx = parseInt(m[1], 10);
          if (idx <= 0 || idx >= r.pts.length - 1) continue;
          const ep = engine.toCvs(r.pts[idx][0], r.pts[idx][1]);
          if (Math.hypot(x - ep.x, y - ep.y) <= 12) {
            hitOnRamal = true;
            midRamalHit = { segmentIdx: idx - 1, x: r.pts[idx][0], y: r.pts[idx][1] };
            break;
          }
        }
      }

      // Revisar extremos primero (radio 12px)
      if (!hitOnRamal) {
        for (const epIdx of [0, r.pts.length - 1]) {
          const ep = engine.toCvs(r.pts[epIdx][0], r.pts[epIdx][1]);
          if (Math.hypot(x - ep.x, y - ep.y) <= 12) {
            hitOnRamal = true;
            ramalEndpoint = { idx: epIdx, x: r.pts[epIdx][0], y: r.pts[epIdx][1] };
            break;
          }
        }
      }

      // Revisar segmentos (distancia de 12px a la línea)
      if (!hitOnRamal) {
        for (let i = 0; i < r.pts.length - 1; i++) {
          const { d, t } = distTtoSegCvs(
            engine.toCvs(r.pts[i][0], r.pts[i][1]),
            engine.toCvs(r.pts[i + 1][0], r.pts[i + 1][1]),
            x,
            y,
          );
          if (d <= 12) {
            hitOnRamal = true;
            const [ax, ay] = r.pts[i],
              [bx, by] = r.pts[i + 1];
            if (t > 0.05 && t < 0.95) {
              midRamalHit = { segmentIdx: i, x: ax + t * (bx - ax), y: ay + t * (by - ay) };
            } else {
              // Clic sobre un VÉRTICE interior: las puntas ya las cubre ramalEndpoint, pero un
              // vértice del medio no tenía hit y la sección de accesorio no se montaba al
              // reabrir el menú donde se borró el accesorio. segmentIdx = vértice − 1
              // (misma convención que accMedIdx = segmentIdx + 1).
              const vIdx = t <= 0.05 ? i : i + 1;
              if (vIdx > 0 && vIdx < r.pts.length - 1) {
                midRamalHit = { segmentIdx: vIdx - 1, x: r.pts[vIdx][0], y: r.pts[vIdx][1] };
              }
            }
            break;
          }
        }
      }
    }

    const hitOnLabel = r._labelBox && pointInLabelBox(x, y, r._labelBox);
    if (hitOnRamal || hitOnLabel) {
      if (bodyOwnerId && r.id !== bodyOwnerId) continue;
      return { element: r, isGhostClick: false, ramalEndpoint, midRamalHit, clientX, clientY };
    }
  }

  // Canales (aguas lluvias) después de los ramales: un canal es una canaleta de fondo — un clic
  // sobre un ramal que cruza su rectángulo debe abrir el menú del RAMAL, no el del canal.
  for (const b of engine.bajantes) {
    if (b.tipo !== 'canal') continue;
    if (engine._hiddenNets.has(b.net)) continue;
    if (canalRectHitDistance(b, x, y, 4 * zoom) < Infinity) {
      return { element: b, isGhostClick: false, clientX, clientY };
    }
  }

  // Revisar líneas guía (cuerpo + etiqueta) — el cuerpo permite abrir el menú
  // haciendo clic derecho directamente sobre la guía sin selección previa (ítem 1).
  for (const g of engine.guideLines) {
    if (g._labelBox && pointInLabelBox(x, y, g._labelBox)) {
      return { element: g, isGhostClick: false, clientX, clientY };
    }
    if (g.pts && g.pts.length >= 2) {
      for (let i = 0; i < g.pts.length - 1; i++) {
        if (
          distTtoSegCvs(
            engine.toCvs(g.pts[i][0], g.pts[i][1]),
            engine.toCvs(g.pts[i + 1][0], g.pts[i + 1][1]),
            x,
            y,
          ).d <= 12
        ) {
          return { element: g, isGhostClick: false, clientX, clientY };
        }
      }
    }
  }

  // Revisar áreas
  for (const a of engine.areas) {
    let hitOnArea = false;
    if (a.pts) {
      const cvsPts = a.pts.map((pt: number[]) => engine.toCvs(pt[0], pt[1]));
      hitOnArea = pointInPoly(x, y, cvsPts);
    }
    const hitOnLabel = a._labelBox && pointInLabelBox(x, y, a._labelBox);
    if (hitOnArea || hitOnLabel) {
      return { element: a, isGhostClick: false, clientX, clientY };
    }
  }

  return null;
}

/** ¿El clic cayó sobre la ETIQUETA del bajante seleccionado? Devuelve su id y el desfase (offX/offY, en px) entre el cursor y la etiqueta para arrastrarla sin salto. */
export function hitTestBajanteLabelForDrag(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
): { id: string; offX: number; offY: number } | null {
  const selEl = engine.bajantes.find((b) => b.id === engine.selId);
  if (!selEl) return null;

  let candidate: { offX: number; offY: number; dist: number } | null = null;
  if (selEl._labelBox && pointInLabelBox(x, y, selEl._labelBox)) {
    const lPos = engine.toCvs(selEl.labelX ?? selEl.x, selEl.labelY ?? selEl.y + 20);
    candidate = { offX: x - lPos.x, offY: y - lPos.y, dist: Math.hypot(x - lPos.x, y - lPos.y) };
  } else if (selEl.labelX != null && selEl.labelY != null) {
    const lPos = engine.toCvs(selEl.labelX, selEl.labelY);
    const d = Math.hypot(x - lPos.x, y - lPos.y);
    if (d < 40) candidate = { offX: x - lPos.x, offY: y - lPos.y, dist: d };
  } else if (selEl.tipo === 'contador' || selEl.tipo === 'calentador') {
    const lx = selEl.labelX ?? selEl.x - 25;
    const ly = selEl.labelY ?? selEl.y;
    const lPos = engine.toCvs(lx, ly);
    const d = Math.hypot(x - lPos.x, y - lPos.y);
    if (d < 60) candidate = { offX: x - lPos.x, offY: y - lPos.y, dist: d };
  }
  if (!candidate) return null;

  // La etiqueta propia del bajante seleccionado ganaba siempre aquí antes, incluso cuando el
  // clic estaba de verdad mucho más cerca de la etiqueta de un bajante DISTINTO justo al lado
  // (p.ej. un bajante real junto a uno asociado en otro piso) — esto corría ANTES de que la
  // comparación justa de etiqueta-más-cercana de handleSelectDown tuviera oportunidad, así que
  // clicar cerca de la etiqueta de un bajante vecino seguía arrastrando lo que ya estaba
  // seleccionado. Solo ganar aquí si nada más está genuinamente más cerca; si no, salir para
  // que el camino normal (justo, comparado por distancia) de selección en handleSelectDown
  // elija el correcto.
  for (const other of engine.bajantes) {
    if (other.id === selEl.id) continue;
    const lx = other.labelX ?? other.x;
    const ly = other.labelY ?? other.y + 20;
    const lPos = engine.toCvs(lx, ly);
    const d = Math.hypot(x - lPos.x, y - lPos.y);
    if (d < candidate.dist) return null;
  }
  return { id: selEl.id, offX: candidate.offX, offY: candidate.offY };
}
