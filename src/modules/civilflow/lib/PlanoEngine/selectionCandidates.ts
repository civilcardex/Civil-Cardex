import { type PlanoRamal, type IPlanoEngineCore } from './PlanoState.ts';
import {
  pointInLabelBox,
  distanceToRamal,
  findAccMedVertexHit,
  pointOnAnyBodySegment,
} from './HitTester.ts';

/** Busca el ramal que debe ganar el clic en un punto (etiqueta −50, vértice accMed, dueño del cuerpo y desempates). Ej: una etiqueta puede ocupar el mismo lugar que un tramo que cruza. */
export function buscaRamalEnPunto(
  engine: IPlanoEngineCore,
  cx: number,
  cy: number,
): { found: PlanoRamal | null; minD: number; bodyOwnerId: string | null } {
  let found: PlanoRamal | null = null,
    minD = 20;
  // Dueño del cuerpo bajo el clic: si el clic está sobre el CUERPO (interior del trazo) de un
  // ramal, solo ese ramal puede recibir el bonus de extremo (-5) — un clic sobre la rama de una
  // tee debe seleccionar la RAMA, no el ramal cuyo extremo quedó a <15px por casualidad (que
  // además le cambiaría la red activa al usuario).
  const bodyOwnerId = pointOnAnyBodySegment(
    engine.ramales.filter((r) => !engine._hiddenNets.has(r.net)),
    cx,
    cy,
    (px, py) => engine.toCvs(px, py),
    engine.mm2cvs(3),
  );
  const cvsLen = (r: PlanoRamal): number => {
    let s = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = engine.toCvs(r.pts[i][0], r.pts[i][1]);
      const b = engine.toCvs(r.pts[i + 1][0], r.pts[i + 1][1]);
      s += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return s;
  };
  // Un clic sobre una ETIQUETA es la intención más explícita de seleccionar ESE ramal — pesa
  // más que cualquier ramal que cruce por debajo o que un extremo ajeno cercano
  // (bug: clicar la etiqueta de una rama tee AF cerca de la unión seleccionaba el ll que
  // cruzaba la unión y cambiaba la red activa a aguas lluvias).
  for (const r of engine.ramales) {
    if (engine._hiddenNets.has(r.net)) continue;
    if (r._labelBox && pointInLabelBox(cx, cy, r._labelBox)) {
      if (-50 < minD) {
        minD = -50;
        found = r as PlanoRamal;
        break;
      }
    }
  }
  for (const r of engine.ramales) {
    if (engine._hiddenNets.has(r.net)) continue;
    const accMedHitIdx = findAccMedVertexHit(
      r.pts,
      r.accMed,
      (x, y) => engine.toCvs(x, y),
      cx,
      cy,
      engine.realMmToCanvasPx(23) * 0.6 + 8,
    );
    if (accMedHitIdx !== null) {
      if (0.01 < minD) {
        minD = 0.01;
        found = r as PlanoRamal;
      }
    }
    // Clic sobre el CUERPO (interior del trazo) de un ramal: el dueño del cuerpo debe ganar
    // sobre ramales que cruzan el mismo punto o extremos ajenos cercanos — si el empate se
    // resolviera por orden de array, un ll que cruza la unión ganaría y cambiaría la red activa.
    let d = distanceToRamal(cx, cy, r.pts, (x, y) => engine.toCvs(x, y), engine.mm2cvs(3));
    const isBodyOwner = r.pts && r.pts.length > 0 && r.id === bodyOwnerId;
    if (isBodyOwner) {
      d -= 6;
    }
    // Distancia del clic a la etiqueta del ramal — desempate final cuando dos ramales colineales
    // solapados dan la MISMA distancia de cuerpo (p.ej. el tramo resultante de un split y el
    // ramal que lo partió quedan colineales): el que tenga su etiqueta más cerca del clic gana,
    // permitiendo seleccionar/mover la etiqueta del tramo que se quiere.
    const labelDist = (rr: PlanoRamal): number => {
      if (rr.labelX == null || rr.labelY == null || !rr.pts || rr.pts.length === 0) return Infinity;
      return Math.hypot(cx - (rr.labelX as number), cy - (rr.labelY as number));
    };
    // Desempate: 1) el dueño del cuerpo bajo el clic SIEMPRE gana (aunque otro ramal colineal
    // contiguo dé la misma distancia — p.ej. las dos mitades de un ramal dividido en el punto
    // compartido); 2) a igualdad sin dueño, gana el ramal MÁS CORTO (rama de tee sobre ramal
    // largo es el target típico); 3) si ambos son dueños o ambos no, gana el de etiqueta más
    // cercana.
    if (d < minD) {
      minD = d;
      found = r as PlanoRamal;
    } else if (d === minD && found) {
      const fIsOwner = found.id === bodyOwnerId;
      if (isBodyOwner && !fIsOwner) {
        found = r as PlanoRamal;
      } else if (isBodyOwner === fIsOwner) {
        const lenCmp = cvsLen(r) - cvsLen(found);
        if (Math.abs(lenCmp) > 1e-6) {
          if (lenCmp < 0) found = r as PlanoRamal;
        } else if (labelDist(r) < labelDist(found)) {
          found = r as PlanoRamal;
        }
      }
    }
  }
  return { found, minD, bodyOwnerId };
}
