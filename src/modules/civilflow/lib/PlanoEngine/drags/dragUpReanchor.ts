/** Al soltar un extremo sobre el CUERPO de otro ramal (rci (Red Contra Incendio)), lo apoya exacto en su proyección si quedó a pocos px: sin esto, el split en T (que detecta contactos a 0,5 px) dejaba el extremo «tocando» sin formar unión ni tee. */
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

/** Reancla sobre cuerpos ajenos el extremo soltado (o ambos si no se pasa índice, compatibilidad) y devuelve cuántos se movieron. Al soltar solo se ajusta el extremo arrastrado: ajustar el opuesto podía mover en silencio un origen no editado y crear una unión fantasma. */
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
