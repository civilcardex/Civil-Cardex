/**
 * Geometría de ramales RCI (Red Contra Incendio) para el cierre de piso: proyección de puntos
 * sobre segmentos, punto más cercano de una polilínea, dirección y arco recorrido de la tubería
 * y centros de rociador. Ej: arcoEn([[0, 0], [100, 0], [100, 100]], 2) → 200 px.
 */
import { proyectarEnSegmento } from '../../lib/shared/geometry';
import { numeroRociador } from '../../lib/PlanoEngine/RCIAutoDraw.ts';

/** Ramal rci (Red Contra Incendio) tal como llega del engine (piso activo) o del doc guardado
 *  (otros pisos). Ej: { id: 'RRCI1', pts: [[0, 0], [200, 0]], accesorioInicio: 'rociador' }. */
export type RamalRciIn = {
  id?: string;
  label?: string;
  net?: string;
  tipo?: string;
  pts?: number[][];
  accesorioInicio?: string;
  accesorioFin?: string;
  accMed?: Record<string, string>;
  /** Ø y material del ramal (para los límites de soportes por diámetro). */
  diametro?: string;
  material?: string;
};

/** Punto del segmento AB más cercano a P (proyección acotada al segmento).
 *  Ej: puntoEnSegmento([5, 3], [0, 0], [10, 0]) → [5, 0]. */
export function puntoEnSegmento(p: number[], a: number[], b: number[]): number[] {
  const pr = proyectarEnSegmento(p, a, b);
  return pr ? [pr.x, pr.y] : a;
}

/** Punto de la polilínea más cercano a P y si la proyección cayó DENTRO del tramo (o en su extremo) o más allá de una punta (distancia diagonal, no perpendicular entre ramales).
 *  Ej: puntoMasCercanoEnPoli([50, 20], [[0, 0], [100, 0]]) → { q: [50, 0], dentro: true }. */
export function puntoMasCercanoEnPoli(
  p: number[],
  pts: number[][],
): { q: number[]; dentro: boolean } {
  let mejor = pts[0];
  let mejorD = Infinity;
  let dentro = false;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 < 1e-12 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
    const q = puntoEnSegmento(p, a, b);
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < mejorD) {
      mejorD = d;
      mejor = q;
      dentro = t >= -1e-9 && t <= 1 + 1e-9;
    }
  }
  return { q: mejor, dentro };
}

/** Dirección unitaria del tramo del ramal que contiene a P (vértice o punto proyectado).
 *  Ej: direccionEnPunto([[0, 0], [100, 0]], [50, 0]) → [1, 0]. */
export function direccionEnPunto(pts: number[][], p: number[]): [number, number] | null {
  let k = pts.findIndex((q) => q === p);
  if (k < 0) {
    let mejorD = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const q = puntoEnSegmento(p, pts[i], pts[i + 1]);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < mejorD) {
        mejorD = d;
        k = i;
      }
    }
  }
  if (k < 0 || pts.length < 2) return null;
  const a = pts[Math.min(k, pts.length - 2)];
  const b = pts[Math.min(k + 1, pts.length - 1)];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return l > 1e-9 ? [dx / l, dy / l] : null;
}

/** Arco (px) de un vértice a lo largo de la polilínea: la distancia real de recorrido.
 *  Ej: arcoEn([[0, 0], [100, 0], [100, 100]], 2) → 200 px. */
export function arcoEn(pts: number[][], idx: number): number {
  let s = 0;
  for (let i = 0; i < idx && i + 1 < pts.length; i++)
    s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return s;
}

/** Centros de rociador de un ramal (extremos y accMed marcados rociador, fluyan o no — están
 *  físicamente ahí). Ej: accMed1='rociador#2' → [{ pt: pts[1], lbl: 'ROC-2' }]. */
export function centrosRociadorDe(r: RamalRciIn): Array<{ pt: number[]; lbl: string }> {
  const pts = r.pts || [];
  const centros: Array<{ pt: number[]; lbl: string }> = [];
  const push = (v: string | undefined, pt: number[] | undefined): void => {
    if (!v || !/rociador/i.test(v) || !pt) return;
    centros.push({ pt, lbl: numeroRociador(v) || 'rociador' });
  };
  push(r.accesorioInicio, pts[0]);
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = k.match(/^accMed(\d+)$/);
    push(v, m ? pts[+m[1]] : undefined);
  }
  push(r.accesorioFin, pts[pts.length - 1]);
  return centros;
}
