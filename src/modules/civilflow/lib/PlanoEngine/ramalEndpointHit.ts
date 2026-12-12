import { pointInLabelBox, distanceToRamal, pointOnAnyBodySegment } from './HitTester.ts';
import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';

/** Reconoce si el clic cayó sobre la punta de un ramal y con qué restricción de deslizamiento; 'ceder' = el clic pertenece a otro cuerpo/unión y el llamador debe resolver con selectAt. Ej: una etiqueta junto a la punta puede compartir la misma zona de clic. */
export type IdentificacionExtremo =
  | { kind: 'sin-extremo' }
  | { kind: 'ceder' }
  | {
      kind: 'extremo';
      ramal: PlanoRamal;
      ptIdx: number;
      slideConstraint: { otherId: string; segmentIdx: number } | undefined;
    };

export function identificaExtremoRamal(
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  isAlt = false,
): IdentificacionExtremo {
  // Un clic sobre la ETIQUETA de un ramal es su target explícito — nunca debe robarlo el
  // extremo cercano de otro ramal (bug: la etiqueta de una rama tee AF cerca de la unión
  // agarraba el extremo de un ll que terminaba ahí y cambiaba la red activa a aguas lluvias).
  // Se devuelve false para que el flujo de etiquetas de handleSelectDown decida con el
  // ensureActiveNet del dueño. Con Alt el gesto es estirar el trazo: la etiqueta no manda.
  for (const r of isAlt ? [] : engine.ramales) {
    if (r._labelBox && pointInLabelBox(x, y, r._labelBox)) return { kind: 'sin-extremo' };
    // Fallback por cercanía al centro (12px, mismo que el loop de etiquetas de
    // handleSelectDown): caja stale/ausente en ramales cortos (ítem 2 usuario).
    const lPos = engine.toCvs(r.labelX, r.labelY);
    if (Math.hypot(x - lPos.x, y - lPos.y) < 12) return { kind: 'sin-extremo' };
  }
  let bestRamal: PlanoRamal | null = null;
  let bestPtIdx = -1;
  let minPtDist = 15;
  // El ramal de desvío de un bajante fantasma tiene un extremo sentado exactamente en la
  // posición desplazada del fantasma, así que un clic sobre el símbolo del fantasma también cae
  // dentro de la tolerancia de ese extremo — sin esto, el acierto de extremo de abajo gana
  // primero y roba el clic al fantasma.
  const lvl = engine.nivelActual?.label ?? '';
  const ghostPts = engine.getBajantesFantasma().map((b) => {
    const disp = b.desplazamientos?.[lvl];
    return { x: b.x + (disp ? disp.dx : 0), y: b.y + (disp ? disp.dy : 0) };
  });
  for (const r of engine.ramales) {
    if (engine._hiddenNets.has(r.net)) continue;
    if (r.pts && r.pts.length >= 2) {
      for (const i of [0, r.pts.length - 1]) {
        // Un ramal auto-creado por una tee (mergesFrom) empieza EXACTAMENTE en el punto de la
        // unión — su vértice de arranque coincide con el extremo del ramal real que el usuario
        // dibujó (y con el cuerpo de la rama de la tee). Si su arranque participara en el acierto
        // de extremo, un clic sobre la rama/etiqueta del ramal real cerca de la unión lo
        // seleccionaba a él (el "fantasma RAF3") y cambiaba la red activa a la del tramo
        // auto-creado. Su extremo LIBRE (pts[último]) sigue agarrándose normal.
        if (r.mergesFrom && i === 0) continue;
        const pc = engine.toCvs(r.pts[i][0], r.pts[i][1]);
        const d = Math.hypot(x - pc.x, y - pc.y);
        if (d < minPtDist) {
          // Ramas CORTAS (o extremos pegados al propio cuerpo): el radio fijo de extremo
          // convertía TODO el cuerpo cercano al extremo en "extremo" — un clic sobre el cuerpo de
          // una rama tee corta agarraba su extremo de la unión y arrancaba un arrastre (o
          // seleccionaba el ramal pero moviendo la unión), en vez de seleccionar limpio
          // ("no me deja seleccionar RAF2 por el cuerpo ni por la etiqueta — la hitbox es enorme").
          // Regla: clic SOBRE el propio cuerpo (≤3px de su línea) y a >4px del extremo → NO agarrar
          // el extremo; selección limpia vía selectAt. El agarrar extremo queda para clics sobre el
          // punto mismo (≤4px) o fuera del trazo del ramal (buscar extremo cercano sigue igual).
          const ownBodyDist = distanceToRamal(
            x,
            y,
            r.pts,
            (px, py) => engine.toCvs(px, py),
            engine.mm2cvs(3),
          );
          if (ownBodyDist < engine.mm2cvs(3) && d > 4) {
            if (engine._debugSel)
              engine._debugSel.notes.push(
                `endpoint-skip ${r.id} i=${i} d=${d.toFixed(1)} onSelfBody`,
              );
            continue;
          }
          const epP = r.pts[i];
          const bajAtEp = engine.bajantes.find(
            (b) => Math.abs(b.x - epP[0]) < 0.1 && Math.abs(b.y - epP[1]) < 0.1,
          );
          const ghostAtEp = ghostPts.some(
            (g) => Math.abs(g.x - epP[0]) < 0.1 && Math.abs(g.y - epP[1]) < 0.1,
          );
          if (bajAtEp || ghostAtEp) continue;
          minPtDist = d;
          bestRamal = r;
          bestPtIdx = i;
        }
      }
    }
  }
  if (!bestRamal) return { kind: 'sin-extremo' };

  if (engine._debugSel) {
    engine._debugSel.notes.push(
      `_tryRamalEndpointHit win: ${bestRamal.id} i=${bestPtIdx} d=${minPtDist.toFixed(1)}`,
    );
  }

  // Una rama de tee insertada sobre el cuerpo de otra línea: su extremo cae dentro del trazo del
  // host (o un ramal ll pasó cerca por casualidad). Un clic así es un clic SOBRE EL CUERPO de ese
  // otro ramal — debe seleccionarlo (selectAt decide), NUNCA agarrar el extremo cercano, y mucho
  // menos cambiar la red activa a la red del ramal cuyo extremo quedó dentro del radio (af → ll,
  // que era el bug reportado: clic sobre rama AF que quedaba seleccionando/haciendo drag en ll).
  if (
    pointOnAnyBodySegment(
      engine.ramales.filter((r) => r.id !== bestRamal.id && !engine._hiddenNets.has(r.net)),
      x,
      y,
      (px, py) => engine.toCvs(px, py),
      engine.mm2cvs(3),
    )
  ) {
    // El clic pertenece al cuerpo de OTRO ramal — cede al llamador para que lo seleccione con
    // selectAt (resuelve por distancia con bonus del dueño del cuerpo) en vez de agarrar el
    // extremo cercano. Devolver 'sin-extremo' dejaba el clic a su suerte sobre el orden del
    // array y podía seleccionar un ll que cruzaba la unión (cambio de red accidental).
    return { kind: 'ceder' };
  }

  // Unión convergente: si OTRO ramal del mismo net tiene un extremo en el MISMO punto que el
  // extremo capturado (p.ej. el tramo resultante de un split y el ramal que lo partió), no
  // robar el clic a favor del primero del array — dejar que selectAt decida (con su desempate
  // por cuerpo/etiqueta) para poder seleccionar el tramo que se quiere. Bug 2.
  {
    const pt = bestRamal.pts[bestPtIdx];
    const TOL_JOIN = 0.6;
    let othersAtPt = 0;
    for (const r of engine.ramales) {
      if (r.id === bestRamal.id || !r.pts || r.pts.length < 2) continue;
      if (r.net !== bestRamal.net) continue;
      if (
        Math.hypot(r.pts[0][0] - pt[0], r.pts[0][1] - pt[1]) < TOL_JOIN ||
        Math.hypot(r.pts[r.pts.length - 1][0] - pt[0], r.pts[r.pts.length - 1][1] - pt[1]) <
          TOL_JOIN
      ) {
        othersAtPt++;
      }
    }
    if (othersAtPt > 0) {
      // El clic está cerca del punto de unión convergente — el usuario puede querer agarrar el
      // extremo del tramo concreto (para estirarlo) o seleccionar el otro. selectAt + el
      // arrastre de vértice posterior lo resuelven con el desempate justo.
      return { kind: 'ceder' };
    }
  }

  let slideConstraint: { otherId: string; segmentIdx: number } | undefined = undefined;
  {
    // Estrictamente solo misma red — un extremo nunca debe restringirse al deslizamiento
    // contra un segmento de una red distinta solo porque esté visualmente cerca.
    const pt = bestRamal.pts[bestPtIdx];
    for (const other of engine.ramales) {
      if (other.id === bestRamal.id || other.net !== bestRamal.net) continue;
      for (let si = 0; si < other.pts.length - 1; si++) {
        const [ax, ay] = other.pts[si],
          [bx, by] = other.pts[si + 1];
        const sDx = bx - ax,
          sDy = by - ay;
        const sLen = Math.hypot(sDx, sDy);
        if (sLen < 0.001) continue;
        const cross = Math.abs(sDx * (ay - pt[1]) - sDy * (ax - pt[0])) / sLen;
        if (cross < 0.05) {
          // Solo una unión T genuina (pt en el INTERIOR del otro segmento) debe restringir el
          // deslizamiento. Dos ramales que solo convergen en una esquina de bajante compartido
          // también pasan el chequeo cruzado aquí, porque se tocan en el extremo propio de ese
          // segmento — excluir el margen exterior distingue esos dos casos.
          const t = ((pt[0] - ax) * sDx + (pt[1] - ay) * sDy) / (sLen * sLen);
          const marginT = Math.min(0.45, 2 / sLen);
          if (t > marginT && t < 1 - marginT) {
            slideConstraint = { otherId: other.id, segmentIdx: si };
            break;
          }
        }
      }
      if (slideConstraint) break;
    }
  }

  return { kind: 'extremo', ramal: bestRamal, ptIdx: bestPtIdx, slideConstraint };
}
