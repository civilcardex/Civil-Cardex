import { sameNetGroup } from './drawingAngles.ts';
import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';

/** Recorrido en anchura (BFS: buscar por capas) desde el ramal arrastrado siguiendo puntos
 * compartidos: junta todo ramal alcanzable y sus tributarios, más los bajantes que reciben de
 * ese conjunto, dentro del grupo de la red (san (Sanitaria)/vent (Ventilación) cuentan juntas).
 * Ej: arrastrar un ramal san mueve también el conectado a 3 saltos y el bajante que descarga de
 * él, no solo vecinos directos. */
export function collectConnectedGraph(
  engine: IPlanoEngineCore,
  startRamal: PlanoRamal,
): {
  ramales: { id: string; origPts: [number, number][]; origLabelX?: number; origLabelY?: number }[];
  bajantes: {
    id: string;
    origX: number;
    origY: number;
    origLblX: number;
    origLblY: number;
    atIdx: number;
  }[];
} {
  const TOL = 0.5;
  const visitedRamales = new Set<string>([startRamal.id]);
  type FrontierPt = { pt: number[]; fromId: string };
  // Sembrado con TODOS los puntos del ramal arrastrado, no solo sus dos extremos — un ramal de
  // vent casi siempre se conecta a un vértice INTERIOR de un ramal san (un codo/tee), no a los
  // extremos de su polilínea, así que sembrar solo extremos se perdía en silencio la forma de
  // conexión san↔vent más común.
  let frontier: FrontierPt[] = startRamal.pts.map((pt) => ({ pt, fromId: startRamal.id }));
  const resultRamales: {
    id: string;
    origPts: [number, number][];
    origLabelX?: number;
    origLabelY?: number;
  }[] = [];

  const startNet = startRamal.net;

  // Un ramal "toca" el frente de la cascada si CUALQUIERA de sus puntos (no solo los extremos)
  // está encima de un punto del frente. Crítico para el caso san↔vent: un ramal de vent que PASA
  // POR una unión de un ramal san (vértice interior, no extremo) se perdería con chequeos solo
  // de extremos.
  const touchesAt = (other: PlanoRamal, pt: number[]) =>
    other.pts.some((p) => Math.hypot(p[0] - pt[0], p[1] - pt[1]) < TOL);

  // Un extremo vent (Ventilación) puede tocar el CUERPO de una línea san (Sanitaria) recta sin
  // vértice ahí: `touchesAt` (punto-punto) nunca lo atrapa; hace falta punto-contra-SEGMENTO
  // contra los ramales ya visitados del mismo grupo de red (distancia <TOL, t entre −0.02 y 1.02).
  const touchesSegmentOfVisited = (pt: number[]): boolean => {
    for (const vid of visitedRamales) {
      const v = engine.ramales.find((rr) => rr.id === vid);
      if (!v?.pts || v.pts.length < 2) continue;
      for (let si = 0; si < v.pts.length - 1; si++) {
        const [ax, ay] = v.pts[si];
        const [bx, by] = v.pts[si + 1];
        const sDx = bx - ax,
          sDy = by - ay;
        const sLen = Math.hypot(sDx, sDy);
        if (sLen < 0.001) continue;
        const cross = Math.abs(sDx * (ay - pt[1]) - sDy * (ax - pt[0])) / sLen;
        if (cross >= TOL) continue;
        const t = ((pt[0] - ax) * sDx + (pt[1] - ay) * sDy) / (sLen * sLen);
        if (t >= -0.02 && t <= 1.02) return true;
      }
    }
    return false;
  };

  while (frontier.length > 0) {
    const nextFrontier: FrontierPt[] = [];
    for (const other of engine.ramales) {
      if (visitedRamales.has(other.id) || !sameNetGroup(other.net, startNet) || !other.pts?.length)
        continue;
      const touchesFrontier = frontier.some((fp) => touchesAt(other, fp.pt));
      const tapsIntoVisitedBody =
        touchesSegmentOfVisited(other.pts[0]) ||
        touchesSegmentOfVisited(other.pts[other.pts.length - 1]);
      // Dirección inversa: un punto del frente (p.ej. extremo de vent sobre segmento de cuerpo
      // de san) que no tiene vértice en el candidato — solo se chequea touchesSegmentOfVisited,
      // pero eso es extremo-del-candidato-sobre-cuerpo-VISITADO, no punto-del-frente-sobre-
      // cuerpo-del-CANDIDATO.
      const frontierOnOtherBody = frontier.some((fp) => {
        if (!other.pts || other.pts.length < 2) return false;
        for (let si = 0; si < other.pts.length - 1; si++) {
          const [ax, ay] = other.pts[si],
            [bx, by] = other.pts[si + 1];
          const sDx = bx - ax,
            sDy = by - ay;
          const sLen = Math.hypot(sDx, sDy);
          if (sLen < 0.001) continue;
          const cross = Math.abs(sDx * (ay - fp.pt[1]) - sDy * (ax - fp.pt[0])) / sLen;
          if (cross >= TOL) continue;
          const t = ((fp.pt[0] - ax) * sDx + (fp.pt[1] - ay) * sDy) / (sLen * sLen);
          if (t >= -0.02 && t <= 1.02) return true;
        }
        return false;
      });
      const isTributarioChild = !!other.padre && visitedRamales.has(other.padre);
      if (touchesFrontier || tapsIntoVisitedBody || frontierOnOtherBody || isTributarioChild) {
        visitedRamales.add(other.id);
        resultRamales.push({
          id: other.id,
          origPts: other.pts.map((pt) => [...pt] as [number, number]),
          origLabelX: other.labelX,
          origLabelY: other.labelY,
        });
        // Todos los puntos de `other` re-entran al frente (no solo sus extremos) para que un
        // ramal más lejano que se conecte a SU interior — otro codo san↔vent, un salto más
        // profundo — también se encuentre.
        for (const pt of other.pts) nextFrontier.push({ pt, fromId: other.id });
      }
    }
    // También caminar A TRAVÉS de bajantes: un ramal conectado a un bajante en la posición del
    // frente se une a la cascada también. Este es el salto san→bajante→vent que el compartir
    // extremos directo no ve.
    for (const b of engine.bajantes) {
      if (!sameNetGroup(b.net, startNet)) continue;
      const touchesFrontier = frontier.some(
        (fp) => Math.hypot(b.x - fp.pt[0], b.y - fp.pt[1]) < TOL,
      );
      if (!touchesFrontier) continue;
      for (const other of engine.ramales) {
        if (
          visitedRamales.has(other.id) ||
          !sameNetGroup(other.net, startNet) ||
          !other.pts?.length
        )
          continue;
        const oStart = other.pts[0],
          oEnd = other.pts[other.pts.length - 1];
        const nearBaj =
          Math.hypot(oStart[0] - b.x, oStart[1] - b.y) < TOL ||
          Math.hypot(oEnd[0] - b.x, oEnd[1] - b.y) < TOL ||
          other.pts.some((p) => Math.hypot(p[0] - b.x, p[1] - b.y) < TOL);
        if (!nearBaj) continue;
        const isTributarioChild = !!other.padre && visitedRamales.has(other.padre);
        if (nearBaj || isTributarioChild) {
          visitedRamales.add(other.id);
          resultRamales.push({
            id: other.id,
            origPts: other.pts.map((pt) => [...pt] as [number, number]),
            origLabelX: other.labelX,
            origLabelY: other.labelY,
          });
          for (const pt of other.pts) nextFrontier.push({ pt, fromId: other.id });
        }
      }
    }
    frontier = nextFrontier;
  }

  const resultBajantes: {
    id: string;
    origX: number;
    origY: number;
    origLblX: number;
    origLblY: number;
    atIdx: number;
  }[] = [];
  for (const b of engine.bajantes) {
    if (!sameNetGroup(b.net, startNet)) continue;
    if (!b.recibeDeIds?.some((rid) => visitedRamales.has(rid))) continue;
    // atIdx es legacy/sin uso aguas abajo — se conserva solo para satisfacer la forma existente
    // de ramalDrag.connBaj.
    resultBajantes.push({
      id: b.id,
      origX: b.x,
      origY: b.y,
      origLblX: b.labelX ?? b.x,
      origLblY: b.labelY ?? b.y,
      atIdx: 0,
    });
  }

  return { ramales: resultRamales, bajantes: resultBajantes };
}
