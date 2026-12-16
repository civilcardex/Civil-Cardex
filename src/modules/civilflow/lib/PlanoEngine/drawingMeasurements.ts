import type { IPlanoEngineCore } from './PlanoState.ts';

/** Punto a mitad del recorrido total de la tubería (no el vértice central de
 *  la lista), para centrar etiquetas sobre el tubo.
 *  Ej: [[0,0],[30,0],[30,40]] (70 de recorrido) → [30,5]. */
export function _midpoint(pts: number[][]): [number, number] {
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLens.push(l);
    totalLen += l;
  }
  const half = totalLen / 2;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    if (acc + segLens[i] >= half) {
      const t = segLens[i] > 0 ? (half - acc) / segLens[i] : 0;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
      ];
    }
    acc += segLens[i];
  }
  return [pts[pts.length - 1][0], pts[pts.length - 1][1]];
}

/** Área del polígono en m² reales según la escala del plano, para rotular
 *  superficies verdaderas y no en píxeles del dibujo.
 *  Ej: cuadrado 96×96 con scaleM (escala metros por pixel) 0.5 → 1.61 m². */
export function _calcPolyArea(engine: IPlanoEngineCore, pts: number[][]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i][0] * pts[j][1];
    area -= pts[j][0] * pts[i][1];
  }
  area = Math.abs(area) / 2;
  const m2 = area * Math.pow((2.54 * engine.scaleM) / 96, 2);
  return +m2.toFixed(2);
}
