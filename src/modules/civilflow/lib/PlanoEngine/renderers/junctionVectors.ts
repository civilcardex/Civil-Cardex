import type { PlanoRamal } from '../PlanoState.ts';
import { proyectarEnSegmento } from '../../shared/geometry.ts';
import type { indiceFrame } from './frameIndex.ts';

/** Direcciones unitarias que salen del punto P: las del ramal que lo tiene como vértice y las dos
 * del ramal cuyo cuerpo pasa a <0,5 unidades de plano sin vértice ahí. Ej: un ramal que cruza
 * sobre el cuerpo de otro a 0,3 unidades aporta sus 2 direcciones; uno que no lo toca, ninguna. */
export function vectoresEnPunto(
  idx: ReturnType<typeof indiceFrame>,
  P: number[],
  visible: (r: PlanoRamal) => boolean,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const enVertice = new Set<PlanoRamal>();
  for (const ref of idx.tocan(P[0], P[1])) {
    const r = ref.r;
    if (!visible(r)) continue;
    enVertice.add(r);
    const i = ref.i;
    if (i > 0) {
      const prev = r.pts[i - 1];
      const dx = prev[0] - P[0],
        dy = prev[1] - P[1];
      const len = Math.hypot(dx, dy);
      if (len > 0.1) out.push({ x: dx / len, y: dy / len });
    }
    if (i < r.pts.length - 1) {
      const next = r.pts[i + 1];
      const dx = next[0] - P[0],
        dy = next[1] - P[1];
      const len = Math.hypot(dx, dy);
      if (len > 0.1) out.push({ x: dx / len, y: dy / len });
    }
  }
  for (const r of idx.cruzan(P[0], P[1])) {
    if (enVertice.has(r) || !visible(r)) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const A = r.pts[i];
      const B = r.pts[i + 1];
      const pr = proyectarEnSegmento(P, A, B);
      if (!pr || pr.dist >= 0.5) continue;
      const lenA = Math.hypot(A[0] - P[0], A[1] - P[1]);
      const lenB = Math.hypot(B[0] - P[0], B[1] - P[1]);
      if (lenA > 0.5 && lenB > 0.5) {
        out.push({ x: (A[0] - P[0]) / lenA, y: (A[1] - P[1]) / lenA });
        out.push({ x: (B[0] - P[0]) / lenB, y: (B[1] - P[1]) / lenB });
      }
    }
  }
  return out;
}
