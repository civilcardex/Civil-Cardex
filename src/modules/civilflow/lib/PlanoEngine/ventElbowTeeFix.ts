import type { IPlanoEngineCore } from './PlanoState.ts';
import { uniqDirs } from '../shared/geometry.ts';

/** Cuando un punto de unión se vuelve una T (3+ tuberías), el codo que ahí quedó sobra: se detecta y se limpia para que la T geométrica tome el lugar. */

function sameNet(a: string, b: string): boolean {
  return a === b || ((a === 'san' || a === 'vent') && (b === 'san' || b === 'vent'));
}

/** Vectores unitarios que SALEN del punto en los ramales cuya red es la misma (`san` (Sanitaria)/`vent` (Ventilación) cuentan como un grupo): vértices a <0.5 aportan sus tramos vecinos; sin repetir dirección. Ej: T con 3 tuberías → 3 vectores; el tronco pasante solo → 2 opuestos. */
function collectVectorsAtPoint(
  engine: IPlanoEngineCore,
  pt: number[],
  net: string,
): { x: number; y: number }[] {
  const TOL = 0.5;
  const vectors: { x: number; y: number }[] = [];
  for (const r of engine.ramales) {
    if (!sameNet(r.net, net)) continue;
    if (!r.pts || r.pts.length < 2) continue;
    for (let i = 0; i < r.pts.length; i++) {
      if (Math.hypot(r.pts[i][0] - pt[0], r.pts[i][1] - pt[1]) < TOL) {
        if (i > 0) {
          const dx = r.pts[i - 1][0] - pt[0];
          const dy = r.pts[i - 1][1] - pt[1];
          const len = Math.hypot(dx, dy);
          if (len > 0.1) vectors.push({ x: dx / len, y: dy / len });
        }
        if (i < r.pts.length - 1) {
          const dx = r.pts[i + 1][0] - pt[0];
          const dy = r.pts[i + 1][1] - pt[1];
          const len = Math.hypot(dx, dy);
          if (len > 0.1) vectors.push({ x: dx / len, y: dy / len });
        }
      }
    }
  }
  return uniqDirs(vectors);
}

/** ¿Hay una T en el punto? Cuenta direcciones distintas de tuberías que tocan (3+ = T). */
export function hasTeeAtPoint(engine: IPlanoEngineCore, pt: number[], net: string): boolean {
  const vecs = collectVectorsAtPoint(engine, pt, net);
  return vecs.length >= 3;
}

/** Borra los codos (accMed y de extremo) que quedaron en puntos que hoy son una T: la T geométrica de renderJunctions los reemplaza. */
export function fixVentCodoToTee(engine: IPlanoEngineCore): void {
  // Cualquier red: un codo (Q90) en un punto que ahora es T (3+ vectores) debe desaparecer — solo queda T.
  // Para vent/san es geométrico (renderJunctions dibuja T); para AF/AC/Gas limpia el Q90 para que el modal de T pueda abrirse (N6).
  const allRamales = engine.ramales;
  for (const r of allRamales) {
    if (!r.pts) continue;
    // interior accMed codos — delete, let renderJunctions draw geometric T
    if (r.accMed) {
      for (const key of Object.keys(r.accMed)) {
        const m = key.match(/^accMed(\d+)$/);
        if (!m) continue;
        const idx = parseInt(m[1], 10);
        const pt = r.pts[idx];
        if (!pt) continue;
        const acc = r.accMed[key];
        if (!acc || !acc.toLowerCase().includes('codo')) continue;
        if (hasTeeAtPoint(engine, pt, r.net)) {
          delete r.accMed[key];
        }
      }
    }
    // endpoint codos — clear, geometric T will be drawn
    const checkEndpoint = (field: 'accesorioInicio' | 'accesorioFin', idx: number) => {
      const acc = r[field] as string | undefined;
      if (!acc || !acc.toLowerCase().includes('codo')) return;
      const pt = r.pts[idx];
      if (!pt) return;
      if (hasTeeAtPoint(engine, pt, r.net)) {
        r[field] = '';
      }
    };
    if (r.pts.length >= 2) {
      checkEndpoint('accesorioInicio', 0);
      checkEndpoint('accesorioFin', r.pts.length - 1);
    }
  }
}
