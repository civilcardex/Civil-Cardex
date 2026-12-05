/**
 * Detección de uniones yee/tee de la red san: recorre cada vértice del piso, mide las
 * direcciones que confluyen y clasifica yee (lateral a ~45°) o tee (perpendicular), escribiendo
 * la identidad de las yees dobles en TODOS los ramales que tocan el punto. Extraído verbatim
 * de sanAccessoriesCalc.ts. Ej: en una T de 3 tuberías perpendiculares registra una tee.
 */
import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import type { SanJunctionCtx } from './sanJunctionGeometry.ts';
import { uniqDirs } from '../shared/geometry.ts';
import { celdasDeSegmento, CELDA_S } from './renderers/frameIndex.ts';

/** Resultado de la detección: qué ramal hospeda cada yee (host canónico), en qué punto, el
 *  coseno de su rama lateral (para clasificar simple/doble) y los ramales de cada tee. */
export interface SanJunctionResult {
  junctionRamalIds: string[];
  junctionPositions: { x: number; y: number }[];
  junctionBranchCos: number[];
  teeRamalIds: string[];
}

/** Celda del índice local de vértices (tolerancia 0.5 → vecindario 3×3). */
const CELDA_VERTICE = 1;

const claveCelda = (cx: number, cy: number): string => `${cx},${cy}`;

/** Vértice de un ramal dentro del índice local: ramal + índice del punto. */
interface RefVertice {
  r: PlanoRamal;
  i: number;
}

/** Segmento de un ramal dentro del índice local: ramal + índice de su primer punto. */
interface RefSegmento {
  r: PlanoRamal;
  i: number;
}

/** Junta las listas de las celdas 3×3 que rodean (x,y): todo lo que puede estar a <0.5 queda ahí. */
function vecinosCelda<T>(mapa: Map<string, T[]>, x: number, y: number, celda: number): T[] {
  const cx = Math.floor(x / celda);
  const cy = Math.floor(y / celda);
  const out: T[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const lista = mapa.get(claveCelda(cx + dx, cy + dy));
      if (!lista) continue;
      for (const item of lista) out.push(item);
    }
  }
  return out;
}

/** Detecta yees y tees por vértice san. MUTA ramales: el escape de bandera persistida muerta
 *  (yeeDobleAt = undefined) es parte del pase. */
export function detectarJunctiones(
  engine: IPlanoEngineCore,
  ctx: SanJunctionCtx,
): SanJunctionResult {
  const { sanRamales, persistedYeePts, pairOf, pairOtherAlive, nearPt } = ctx;
  const junctionRamalIds: string[] = [];
  const junctionPositions: { x: number; y: number }[] = [];
  const junctionBranchCos: number[] = [];
  const teeRamalIds: string[] = [];

  const getPointKey = (x: number, y: number) => `${x.toFixed(3)}_${y.toFixed(3)}`;
  const vertexMap = new Map<string, number[]>();
  sanRamales.forEach((r) => {
    (r.pts || []).forEach((pt) => {
      vertexMap.set(getPointKey(pt[0], pt[1]), pt);
    });
  });

  // Índice LOCAL por edición: vértices y segmentos san por celda. La detección corre en cada
  // `_markDirty` y también en pases directos, donde `_revFrame` puede no reflejar la geometría
  // vigente; un mapa local siempre está fresco. Construirlo cuesta O(puntos) y evita que cada
  // vértice recorra TODOS los ramales y TODOS sus puntos (antes O(V·R·P)).
  const orden = new Map<PlanoRamal, number>();
  const celdasVertices = new Map<string, RefVertice[]>();
  const celdasCuerpos = new Map<string, RefSegmento[]>();
  sanRamales.forEach((r, n) => {
    orden.set(r, n);
    const pts = r.pts;
    if (!pts) return;
    for (let i = 0; i < pts.length; i++) {
      const k = claveCelda(
        Math.floor(pts[i][0] / CELDA_VERTICE),
        Math.floor(pts[i][1] / CELDA_VERTICE),
      );
      const lista = celdasVertices.get(k);
      const ref = { r, i };
      if (lista) lista.push(ref);
      else celdasVertices.set(k, [ref]);
    }
    for (let i = 0; i + 1 < pts.length; i++) {
      celdasDeSegmento(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], (cx, cy) => {
        const k = claveCelda(cx, cy);
        const lista = celdasCuerpos.get(k);
        const ref = { r, i };
        if (lista) lista.push(ref);
        else celdasCuerpos.set(k, [ref]);
      });
    }
  });
  // Puntos de yee persistidos por celda: el `some` por vértice era O(persistidas) por punto.
  const celdasYee = new Map<string, number[][]>();
  for (const p of persistedYeePts) {
    const k = claveCelda(Math.floor(p[0] / CELDA_VERTICE), Math.floor(p[1] / CELDA_VERTICE));
    const arr = celdasYee.get(k);
    if (arr) arr.push(p);
    else celdasYee.set(k, [p]);
  }
  const onPersistedYeeAt = (P: number[]): boolean =>
    vecinosCelda(celdasYee, P[0], P[1], CELDA_VERTICE).some(
      (p) => Math.hypot(p[0] - P[0], p[1] - P[1]) < 0.5,
    );
  // Ramales con identidad de yee doble: el escape las recorre en vez de todos los san.
  const conYeeDoble = sanRamales.filter((rr) => !!rr.yeeDobleAt);
  // id→ramal para el host canónico (antes: engine.ramales.find por id de unión).
  const ramalesPorId = new Map<string, PlanoRamal>();
  for (const r of engine.ramales) if (!ramalesPorId.has(r.id)) ramalesPorId.set(r.id, r);

  /** Vértices de cada ramal a <0.5 de P, con sus índices ordenados. */
  const refsVertice = (P: number[]): Map<PlanoRamal, number[]> => {
    const out = new Map<PlanoRamal, number[]>();
    for (const ref of vecinosCelda(celdasVertices, P[0], P[1], CELDA_VERTICE)) {
      const p = ref.r.pts[ref.i];
      if (Math.hypot(p[0] - P[0], p[1] - P[1]) >= 0.5) continue;
      const arr = out.get(ref.r);
      if (arr) arr.push(ref.i);
      else out.set(ref.r, [ref.i]);
    }
    return out;
  };

  /** Segmentos candidatos de cada ramal: los que cruzan las celdas 3×3 alrededor de P. */
  const refsCuerpo = (P: number[]): Map<PlanoRamal, Set<number>> => {
    const out = new Map<PlanoRamal, Set<number>>();
    for (const ref of vecinosCelda(celdasCuerpos, P[0], P[1], CELDA_S)) {
      const set = out.get(ref.r);
      if (set) set.add(ref.i);
      else out.set(ref.r, new Set([ref.i]));
    }
    return out;
  };

  /** Proyección de P sobre el segmento i de rr: distancia y extremos, en un solo cálculo. */
  const proyectar = (
    rr: PlanoRamal,
    i: number,
    P: number[],
  ): { dist: number; lenA: number; lenB: number } | null => {
    const A = rr.pts[i];
    const B = rr.pts[i + 1];
    if (!A || !B) return null;
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.001) return null;
    let t = ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const projX = A[0] + t * dx;
    const projY = A[1] + t * dy;
    return {
      dist: Math.hypot(P[0] - projX, P[1] - projY),
      lenA: Math.hypot(A[0] - P[0], A[1] - P[1]),
      lenB: Math.hypot(B[0] - P[0], B[1] - P[1]),
    };
  };

  vertexMap.forEach((P) => {
    const verts = refsVertice(P);
    const cuerpos = refsCuerpo(P);
    // Candidatos = ramales con algo a <1.5 de P, en el orden original de sanRamales (importa:
    // yee/tee registran el PRIMER ramal que toca y el desempate de direcciones depende del orden).
    const candidatos: PlanoRamal[] = [];
    const vistos = new Set<PlanoRamal>();
    for (const rr of verts.keys()) {
      if (vistos.has(rr)) continue;
      vistos.add(rr);
      candidatos.push(rr);
    }
    for (const rr of cuerpos.keys()) {
      if (vistos.has(rr)) continue;
      vistos.add(rr);
      candidatos.push(rr);
    }
    candidatos.sort((a, b) => (orden.get(a) ?? 0) - (orden.get(b) ?? 0));

    const vectors: { x: number; y: number }[] = [];
    for (const rr of candidatos) {
      const vs = verts.get(rr);
      if (vs && vs.length) {
        vs.sort((a, b) => a - b);
        for (const i of vs) {
          if (i > 0) {
            const dx = rr.pts[i - 1][0] - P[0],
              dy = rr.pts[i - 1][1] - P[1];
            const len = Math.hypot(dx, dy);
            if (len > 0.1) vectors.push({ x: dx / len, y: dy / len });
          }
          if (i < rr.pts.length - 1) {
            const dx = rr.pts[i + 1][0] - P[0],
              dy = rr.pts[i + 1][1] - P[1];
            const len = Math.hypot(dx, dy);
            if (len > 0.1) vectors.push({ x: dx / len, y: dy / len });
          }
        }
      } else {
        const ss = [...(cuerpos.get(rr) || [])].sort((a, b) => a - b);
        for (const i of ss) {
          const pr = proyectar(rr, i, P);
          if (!pr || pr.dist >= 0.5 || pr.lenA <= 0.5 || pr.lenB <= 0.5) continue;
          const A = rr.pts[i];
          const B = rr.pts[i + 1];
          vectors.push({ x: (A[0] - P[0]) / pr.lenA, y: (A[1] - P[1]) / pr.lenA });
          vectors.push({ x: (B[0] - P[0]) / pr.lenB, y: (B[1] - P[1]) / pr.lenB });
        }
      }
    }

    const uniq = uniqDirs(vectors);
    if (uniq.length < 3 || uniq.length > 4) return;
    // Punto con bandera yee persistida: aunque el tronco ya no pase por él (recorte que lo
    // deja TERMINANDO en la yee — 3 dirs sin par casi-colineal), la identidad persistida
    // mantiene la unión viva y la clasifica yee (ver comentario de persistedYeePts arriba).
    const onPersistedYee = onPersistedYeeAt(P);

    let bestPair = { i: -1, j: -1, dot: 1 };
    for (let i = 0; i < uniq.length; i++)
      for (let j = i + 1; j < uniq.length; j++) {
        const d = uniq[i].x * uniq[j].x + uniq[i].y * uniq[j].y;
        if (d < bestPair.dot) bestPair = { i, j, dot: d };
      }
    if (bestPair.dot >= -0.9 && !onPersistedYee) return;

    const branches = uniq.filter((_, k) => k !== bestPair.i && k !== bestPair.j);
    if (branches.length === 0) return;
    const cosVal = branches[0].x * uniq[bestPair.j].x + branches[0].y * uniq[bestPair.j].y;
    const isYee = Math.abs(cosVal) >= 0.25 && Math.abs(cosVal) <= 0.85;
    const isTee = Math.abs(cosVal) < 0.15;

    // Escape de la bandera persistida: geometría de TEE genuina (par colineal + rama
    // perpendicular) y el punto PAR de la yee doble ya NO es una unión viva → la identidad
    // murió: limpiar la bandera y clasificar tee. Sin esto, un punto convertido en tee sobre
    // los restos de la yee quedaba forzado a yee (y contado doble) para siempre. La yee
    // recortada (tronco que TERMINA en el punto, sin par colineal) NO escapa: su forma
    // bestPair.dot >= -0.9 no entra aquí.
    let persistedEscape = false;
    if (onPersistedYee && bestPair.dot < -0.9 && isTee) {
      const pair = pairOf(P);
      if (pair && !pairOtherAlive(pair, P)) {
        for (const rr of conYeeDoble) {
          if (!rr.yeeDobleAt) continue;
          const [fa, fb] = rr.yeeDobleAt;
          const matches =
            (nearPt(fa, pair.a) && nearPt(fb, pair.b)) ||
            (nearPt(fa, pair.b) && nearPt(fb, pair.a));
          if (matches) rr.yeeDobleAt = undefined;
        }
        persistedEscape = true;
      }
    }

    if (isYee || (onPersistedYee && !persistedEscape)) {
      // TODOS los ramales san que tocan el punto (vértice propio o cuerpo atravesado):
      // tronco + laterales. La identidad de la yee doble se escribe en todos para que el
      // símbolo sobreviva al borrado de CUALQUIERA de ellos (antes solo el primer ramal
      // encontrado llevaba la bandera y al borrarlo el glifo desaparecía — orig. usuario).
      const idsAtP: string[] = [];
      for (const rr of candidatos) {
        let found = false;
        const vs = verts.get(rr);
        if (vs && vs.length) found = true;
        else {
          const ss = [...(cuerpos.get(rr) || [])].sort((a, b) => a - b);
          for (const i of ss) {
            const pr = proyectar(rr, i, P);
            if (pr && pr.dist < 0.5) {
              found = true;
              break;
            }
          }
        }
        if (found) idsAtP.push(String(rr.id));
      }
      if (idsAtP.length > 0) {
        // Host canónico: primer ramal NO tributario que toca el punto (la tubería principal) —
        // misma regla que el hostKey de la tabla de resumen. Antes el orden del array podía
        // registrar la yee bajo el id del lateral y la tabla la perdía (orig. usuario: contaba
        // 2 de 3 yees simples).
        const hostId =
          idsAtP.find((id) => {
            const rr = ramalesPorId.get(id);
            return !!rr && rr.tipo !== 'tributario';
          }) || idsAtP[0];
        junctionRamalIds.push(hostId);
        junctionPositions.push({ x: P[0], y: P[1] });
        junctionBranchCos.push(cosVal);
      }
    }

    if (isTee && (!onPersistedYee || persistedEscape)) {
      for (const rr of candidatos) {
        const vs = verts.get(rr);
        if (vs && vs.length) {
          teeRamalIds.push(String(rr.id));
          return;
        }
        const ss = [...(cuerpos.get(rr) || [])].sort((a, b) => a - b);
        for (const i of ss) {
          const pr = proyectar(rr, i, P);
          if (pr && pr.dist < 0.5) {
            teeRamalIds.push(String(rr.id));
            return;
          }
        }
      }
    }
  });

  return { junctionRamalIds, junctionPositions, junctionBranchCos, teeRamalIds };
}
