/**
 * Al soltar un extremo arrastrado sobre el CUERPO de otro ramal (rci), lo apoya
 * exactamente en la proyección si quedó a pocos px. El split en T (autoSplit) solo
 * detecta contactos a 0,5 px: sin esto el usuario ve el extremo tocando el trazo
 * pero no se forma la unión ni el símbolo de tee.
 */
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { proyectarEnSegmento } from '../../shared/geometry.ts';

/** Tolerancia de llegada (px de plano), la misma del snap de arrastre (20/zoom). */
function tol(engine: IPlanoEngineCore): number {
  return Math.max(0.5, 20 / (engine.zoom || 1));
}

/** ¿El punto cae sobre el cuerpo de otro ramal de la misma red (a tolerancia)? */
export function tocaCuerpoAjeno(engine: IPlanoEngineCore, r: PlanoRamal, p: number[]): boolean {
  const TOL = tol(engine);
  for (const o of engine.ramales) {
    if (o.id === r.id || o.net !== r.net || !o.pts || o.pts.length < 2) continue;
    for (let i = 0; i < o.pts.length - 1; i++) {
      const pr = proyectarEnSegmento(p, o.pts[i], o.pts[i + 1]);
      if (!pr || pr.t < 0.02 || pr.t > 0.98) continue;
      if (pr.dist <= TOL) return true;
    }
  }
  return false;
}

/**
 * Reancla sobre cuerpos ajenos el extremo soltado (o ambos si no se pasa índice —
 * compatibilidad); devuelve cuántos se movieron. Al soltar un arrastre solo debe
 * ajustarse el extremo arrastrado: ajustar también el opuesto podía mover en
 * silencio un origen que el usuario no editó (y crear una unión fantasma ahí).
 */
export function reanclarExtremosAlCuerpo(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  ptIdx?: number,
): number {
  if (r.net !== 'rci' || !r.pts || r.pts.length < 2) return 0;
  const TOL = tol(engine);
  let movidos = 0;
  const indices =
    ptIdx === undefined
      ? [0, r.pts.length - 1]
      : ptIdx === 0 || ptIdx === r.pts.length - 1
        ? [ptIdx]
        : [];
  for (const idx of indices) {
    const p = r.pts[idx];
    let mejor: { x: number; y: number; d: number } | null = null;
    for (const o of engine.ramales) {
      if (o.id === r.id || o.net !== r.net || !o.pts || o.pts.length < 2) continue;
      for (let i = 0; i < o.pts.length - 1; i++) {
        const pr = proyectarEnSegmento(p, o.pts[i], o.pts[i + 1]);
        if (!pr || pr.t < 0.02 || pr.t > 0.98) continue;
        if (pr.dist <= TOL && (!mejor || pr.dist < mejor.d))
          mejor = { x: pr.x, y: pr.y, d: pr.dist };
      }
    }
    if (mejor && mejor.d >= 0.01) {
      r.pts[idx] = [mejor.x, mejor.y];
      movidos++;
    }
  }
  return movidos;
}
