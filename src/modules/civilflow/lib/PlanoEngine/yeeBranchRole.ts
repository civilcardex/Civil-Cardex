import type { PlanoRamal } from './PlanoState.ts';

/** Dirección (vector unitario) de la tubería principal que pasa por el punto: busca el par de
 * brazos sobrevivientes que salen en direcciones opuestas (producto punto < −0,9). Ej: brazos
 * hacia (1,0) y (−1,0) → devuelve uno de esos dos vectores; sin par opuesto devuelve null. */
function trunkAxisAt(survivors: PlanoRamal[], p: number[]): { x: number; y: number } | null {
  const vecs: number[][] = [];
  for (const sr of survivors) {
    const pts = sr.pts || [];
    let isVertex = false;
    for (let i = 0; i < pts.length; i++) {
      if (Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]) < 0.5) {
        isVertex = true;
        if (i > 0) {
          const dx = pts[i - 1][0] - p[0];
          const dy = pts[i - 1][1] - p[1];
          const l = Math.hypot(dx, dy);
          if (l > 0.1) vecs.push([dx / l, dy / l]);
        }
        if (i < pts.length - 1) {
          const dx = pts[i + 1][0] - p[0];
          const dy = pts[i + 1][1] - p[1];
          const l = Math.hypot(dx, dy);
          if (l > 0.1) vecs.push([dx / l, dy / l]);
        }
      }
    }
    if (!isVertex) {
      // cuerpo atravesado: dos brazos opuestos a lo largo del segmento que contiene a p
      for (let i = 0; i + 1 < pts.length; i++) {
        const A = pts[i];
        const B = pts[i + 1];
        const dx = B[0] - A[0];
        const dy = B[1] - A[1];
        const l2 = dx * dx + dy * dy;
        if (l2 < 1e-6) continue;
        const t = ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / l2;
        if (t <= 0.001 || t >= 0.999) continue;
        if (Math.hypot(p[0] - (A[0] + t * dx), p[1] - (A[1] + t * dy)) < 0.5) {
          const l = Math.sqrt(l2);
          vecs.push([dx / l, dy / l]);
          vecs.push([-dx / l, -dy / l]);
        }
      }
    }
  }
  const uniq: number[][] = [];
  for (const v of vecs) {
    if (!uniq.some((u) => u[0] * v[0] + u[1] * v[1] > 0.99)) uniq.push(v);
  }
  for (let i = 0; i < uniq.length; i++) {
    for (let j = i + 1; j < uniq.length; j++) {
      if (uniq[i][0] * uniq[j][0] + uniq[i][1] * uniq[j][1] < -0.9) {
        return { x: uniq[i][0], y: uniq[i][1] };
      }
    }
  }
  return null;
}

/** Distancia mínima (en unidades de plano) de un punto a una lista de vértices; Infinity si la
 * lista está vacía. Ej: punto (0,0) con vértices en (3,4) y (1,1) → ≈1,41. */
function minDistToPts(p: number[], pts: number[][]): number {
  let d = Infinity;
  for (const q of pts) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1]));
  return d;
}

/** Identifica el ramal lateral que se puede quitar de una yee doble sin dejar un tapón.
 * Por ejemplo, con el eje del tronco definido, un ramal a 45° cuenta como lateral.
 * Un tributario con ese mismo ángulo sigue la regla de tapado del tronco. */
export function clasificaBrazoBorrado(
  deleted: PlanoRamal,
  survivors: PlanoRamal[],
): { esLateral: boolean; delPt: number[] } {
  // Para los ramales, la dirección respecto al eje distingue un lateral (RS2/RS4)
  // del segmento terminal del tronco, cuyo extremo abierto se tapa.
  // · Doble de DOS uniones [P1,P2]: eje = P1→P2 (colineal aunque el tronco esté partido).
  // · Doble en UN punto [P,P]: eje = el par OPUESTO de brazos sobrevivientes en el punto
  //   (tronco pasante o partido en piezas). Sin par no hay eje → no se clasifica → tapón.
  // El lateral entra a ~45°/90° (|dot| < 0.9); el tronco a ~0°/180° (|dot| ≥ 0.9).
  const f1 = deleted.yeeDobleAt![0];
  const f2 = deleted.yeeDobleAt![1];
  // Punto de la yee doble que ocupaba el brazo borrado: el más cercano a su trazo.
  const delPt =
    [...deleted.yeeDobleAt!].toSorted(
      (a, b) => minDistToPts(a, deleted.pts || []) - minDistToPts(b, deleted.pts || []),
    )[0] || deleted.yeeDobleAt![0];
  let dirIn: { x: number; y: number } | null = null;
  for (const q of deleted.pts || []) {
    const d = Math.hypot(q[0] - delPt[0], q[1] - delPt[1]);
    if (d > 1) {
      dirIn = { x: (delPt[0] - q[0]) / d, y: (delPt[1] - q[1]) / d };
      break;
    }
  }
  let axis: { x: number; y: number } | null = null;
  if (Math.hypot(f2[0] - f1[0], f2[1] - f1[1]) >= 0.5) {
    const l = Math.hypot(f2[0] - f1[0], f2[1] - f1[1]);
    axis = { x: (f2[0] - f1[0]) / l, y: (f2[1] - f1[1]) / l };
  } else {
    axis = trunkAxisAt(survivors, f1);
  }
  // Regla del usuario consolidada: borrar un TRIBUTARIO de la doble SIEMPRE deja el extremo
  // abierto → tapón (T1RS1/T1RS2, vertical o diagonal — orig. usuario). El discriminador por
  // dirección aplica solo a RAMALES: lateral a ~45° sin tapón (RS2/RS4), colineal al eje =
  // tronco → tapón. El recorte con borrador (trim) sigue su propia ruta del codo.
  const isLateral =
    deleted.tipo !== 'tributario' &&
    !!axis &&
    !!dirIn &&
    Math.abs(axis.x * dirIn.x + axis.y * dirIn.y) < 0.9;
  return { esLateral: isLateral, delPt };
}
