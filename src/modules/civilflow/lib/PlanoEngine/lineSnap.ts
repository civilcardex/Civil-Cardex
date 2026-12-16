/** Punto ajustado del trazo en curso: snap de ángulo y a segmentos/vértices, y anclaje al bajante.
 *  Ej: cursor cerca de un vértice ajeno → el punto queda pegado a ese vértice. */

import type { IPlanoEngineCore } from './PlanoState.ts';
import { snapTributaryToPadre45Deg } from './drawingAngles.ts';
import { detectarCanalEnExtremos } from './channelAssociation';
import { canJoinTributario } from './junctionAutoSplit.ts';

/** Punto ya ajustado de la continuación: coordenadas finales, si pegó a segmento y las crudas del cursor.
 *  Ej: clic a 3 px del cuerpo de un ramal → pt sobre el cuerpo y snappedToSeg true. */
export interface AjusteDePunto {
  pt: { x: number; y: number };
  snappedToSeg: boolean;
  last: number[];
  rawPt: { x: number; y: number };
}

/** Ajusta el punto del clic (vent de primer segmento, ángulo, segmento o vértice ajeno) sin anclar aún.
 *  `rawPt` conserva las coordenadas originales del cursor antes del ajuste, para el anclaje al bajante.
 *  Ej: ver la interfaz AjusteDePunto. */
export function ajustarPuntoDeTrazo(
  engine: IPlanoEngineCore,
  ptInicial: { x: number; y: number },
): AjusteDePunto {
  let pt: { x: number; y: number } = { x: ptInicial.x, y: ptInicial.y };
  const last = engine.activeRamal!.pts[engine.activeRamal!.pts.length - 1];

  // Guardar la posición cruda del cursor ANTES del snap para el chequeo de proximidad al
  // bajante
  const rawPt = { x: pt.x, y: pt.y };

  let snappedToSeg = false;
  if (engine._ventFirstSegDir && engine.activeRamal!.pts.length === 1) {
    // Primer segmento de un ramal de ventilación que empezó en un codo reventilado — se
    // bloquea a la orientación propia del ramal sanitario ahí, en vez de la cuadrícula
    // genérica de 45°. Solo aplica a este segmento; se consume de inmediato para que los
    // segmentos siguientes peguen normal.
    const dirv = engine._ventFirstSegDir;
    const relX = pt.x - last[0],
      relY = pt.y - last[1];
    const relLen = Math.hypot(relX, relY);
    if (relLen > 0.01) {
      const proj = relX * dirv.x + relY * dirv.y;
      const perpDist = Math.abs(relX * dirv.y - relY * dirv.x);
      if (perpDist / relLen > 0.15) {
        engine.triggerAlert(
          'Ángulo bloqueado',
          'El primer trazo de ventilación en un codo reventilado sigue la dirección del ramal sanitario — no puede cambiar de ángulo aquí.',
        );
      }
      // Conservar la distancia real del cursor (relLen) como largo del segmento, solo la
      // DIRECCIÓN se bloquea a dirv — proyectar solo a `proj` colapsaba el segmento a casi
      // cero cuando el cursor se movía casi perpendicular a dirv, creando un punto
      // degenerado de longitud cero.
      const sign = proj >= 0 ? 1 : -1;
      pt = { x: last[0] + dirv.x * relLen * sign, y: last[1] + dirv.y * relLen * sign };
    }
    engine._ventFirstSegDir = null;
  } else if (engine.snapMode) {
    pt = engine.snapAngle(
      last[0],
      last[1],
      pt.x,
      pt.y,
      engine.activeRamal!.net,
      engine.activeRamal!.tipo,
    );
  }

  const ar = engine.activeRamal!;
  const activeRamales =
    ar!.tipo === 'tributario'
      ? engine.ramales.filter(
          (r) =>
            (r.net === ar!.net && !engine.padreTributario) ||
            r.id === engine.padreTributario ||
            (r.tipo === 'tributario' && r.net === ar!.net),
        )
      : engine.ramales.filter((r) => r.net === ar!.net);
  // Item 5: el trazo de ventilación pega en 45°/90° a los ramales sanitarios
  // (unión Y / codo reventilado) — mismos candidatos del snap 45° del
  // tributario. Sin esto, la conexión vent↔san aterrizaba en cualquier ángulo
  // (44°/46°) vía la proyección perpendicular de snapToExisting.
  const snapCandidates =
    ar!.net === 'vent'
      ? [...activeRamales, ...engine.ramales.filter((r) => r.net === 'san')]
      : activeRamales;
  let bestSnap: { x: number; y: number } | null = null;
  let bestSnapDist = Infinity;
  for (const r of snapCandidates) {
    if (r.id === ar!.id) continue;
    if (ar!.tipo === 'ramal' && r.tipo === 'tributario') continue;
    let sp = null;
    if (engine.snapMode && (r.id === engine.padreTributario || !engine.padreTributario)) {
      sp = snapTributaryToPadre45Deg(pt.x, pt.y, last[0], last[1], r.pts, 20 / engine.zoom);
    } else {
      sp = engine._snapToSegment(pt.x, pt.y, r.pts, 20 / engine.zoom);
    }
    if (sp) {
      const d = Math.hypot(sp.x - pt.x, sp.y - pt.y);
      if (d < bestSnapDist) {
        bestSnapDist = d;
        bestSnap = sp;
      }
    }
  }
  if (bestSnap) {
    pt = bestSnap;
    snappedToSeg = true;
  }

  if (!snappedToSeg) {
    // Trazo de canal en curso: extremo exento del tope → puede enganchar bajantes llenos.
    const ptArr: number[] = Array.isArray(pt) ? pt : [pt.x, pt.y];
    const esCanalActivo = !!detectarCanalEnExtremos(engine, [...(ar!.pts || []), ptArr]).canal;
    const sp = engine.snapToExisting(pt.x, pt.y, ar!.net, ar!.tipo, esCanalActivo);
    if (sp) {
      // La misma guardia que la rama de "empezar un tributario nuevo" arriba —
      // snapToExisting no tiene restricciones y felizmente pega a CUALQUIER vértice de ramal,
      // no solo al padre seleccionado. Sin esto, clicar cerca de un ramal distinto mientras se
      // continúa un tributario en curso se enganchaba en silencio al ramal equivocado (o caía
      // al chequeo de ángulo, que disparaba una alerta "Ángulo no recomendado" no relacionada
      // en vez de explicar el problema real).
      if (engine.tipoTramo === 'tributario') {
        const snappedRamal = engine.ramales.find(
          (r) =>
            r.net === ar!.net &&
            r.id !== ar!.id &&
            r.pts.some(([rx, ry]) => Math.hypot(rx - sp.x, ry - sp.y) < 0.5),
        );
        // Feature orig. #5: sin padre explícito, snap a cualquier ramal es válido.
        // Advertencia "Ramal padre incorrecto" inhabilitada — snap permitido.
        if (
          snappedRamal &&
          engine.padreTributario &&
          snappedRamal.id !== engine.padreTributario &&
          !canJoinTributario(engine, snappedRamal)
        ) {
          // no-op: la advertencia está inhabilitada.
        }
      }
      pt = sp;
    }
  }
  return { pt, snappedToSeg, last, rawPt };
}

/** Etapa de ANCLAJE al bajante: acerca el extremo al centro del bajante (ancla fija); si cae
 *  fuera de la cuadrícula, desplaza el segmento en paralelo para no romper su dirección.
 *  Ej: sin snap, B1 en [60,5] y cursor [52,2] → extremo [60,5] con enBajante true. */
export function anclarABajante(
  engine: IPlanoEngineCore,
  pt: { x: number; y: number },
  last: number[],
  rawPt: { x: number; y: number },
): { pt: { x: number; y: number }; enBajante: boolean } {
  const ar = engine.activeRamal!;
  const lvlLabel = engine.nivelActual?.label ?? '';
  const bajThresh = 20 / engine.zoom;
  const nearBaj = engine.bajantes.find((b) => {
    if (engine._hiddenNets.has(b.net) || b.net !== ar.net) return false;
    const disp = b.desplazamientos?.[lvlLabel] || {};
    const bx = b.x + (disp.dx || 0);
    const by = b.y + (disp.dy || 0);
    return Math.hypot(rawPt.x - bx, rawPt.y - by) < bajThresh;
  });
  if (!nearBaj) return { pt, enBajante: false };
  const disp = nearBaj.desplazamientos?.[lvlLabel] || {};
  const bx = nearBaj.x + (disp.dx || 0);
  const by = nearBaj.y + (disp.dy || 0);
  // Bajante es el ancla: el ramal se adapta a su posición, el bajante nunca se mueve.
  if (!engine.snapMode) {
    // Sin snap: conectar directo al centro del bajante.
    return { pt: { x: bx, y: by }, enBajante: true };
  }
  const snappedPt = engine.snapAngle(last[0], last[1], bx, by, ar.net, ar.tipo);
  if (Math.hypot(snappedPt.x - bx, snappedPt.y - by) < 1) {
    // El bajante está sobre un ángulo válido → snap exacto al centro (conectado).
    return { pt: { x: bx, y: by }, enBajante: true };
  }
  // El bajante NO está sobre el snap grid: proyectar el extremo sobre un rayo FIJO desde
  // `last` casi nunca pasa justo por el centro, dejando el ramal cerca pero sin conectar
  // (el bug reportado). En vez de eso, el segmento entero se DESPLAZA en paralelo — se
  // mueve tanto el vértice anterior (`last`) como el nuevo extremo por el mismo delta
  // perpendicular — hasta quedar exactamente sobre el bajante. El ángulo/dirección del
  // segmento se preserva intacto, solo cambia su posición.
  const dx = snappedPt.x - last[0],
    dy = snappedPt.y - last[1];
  const dlen = Math.hypot(dx, dy) || 1;
  const ux = dx / dlen,
    uy = dy / dlen;
  // Normal unitaria al rayo (perpendicular a la dirección válida).
  const nx = -uy,
    ny = ux;
  const perp = (bx - last[0]) * nx + (by - last[1]) * ny;
  const lastIdx = ar.pts.length - 1;
  ar.pts[lastIdx] = [last[0] + perp * nx, last[1] + perp * ny];
  // Si el desplazamiento resultante rompe el ángulo del segmento ANTERIOR (cuando ya
  // había más de un punto), el chequeo de ángulos más abajo rechaza el trazo completo con
  // la alerta habitual — no se corrompe silenciosamente un ramal de varios tramos.
  return { pt: { x: bx, y: by }, enBajante: true };
}
