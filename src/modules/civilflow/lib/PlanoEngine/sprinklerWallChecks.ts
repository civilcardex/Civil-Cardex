/** Comprueba que cada rociador respete la distancia mínima y máxima a los muros. Ej: junto a una esquina, el rociador se chequea contra cada
 * pared próxima.
 * Extraído de RCIAutoDraw.ts (ficha 43); RCIAutoDraw re-exporta estos símbolos para no romper a sus consumidores.
 */
import type { IPlanoEngineCore } from './PlanoState.ts';
import { cmToPlanePx } from './planoCoords.ts';
import { distSegSeg, MIN_MURO_M } from '../shared/geometry.ts';

/** Distancia mínima (px) entre dos polilíneas (el mínimo entre todos sus pares de segmentos). Ej: [[0,0],[10,0]] frente a [[0,5],[10,5]] → 5 px. */
export function distPoli(a: number[][], b: number[][]): number {
  let mejor = Infinity;
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < b.length - 1; j++) {
      mejor = Math.min(mejor, distSegSeg(a[i], a[i + 1], b[j], b[j + 1]));
    }
  }
  return mejor;
}

/** Resultado ESTRUCTURADO del chequeo de muros: qué regla falló y DÓNDE. tipo: "ok" cumple · "sin-dm" hay muros pero falta la Dmuro · "minima" pegado/cruzando un muro · "dmr" alejado del muro más cercano.
 * dPx = distancia culpable en px del plano; arista = tramo de muro culpable ([a, b]) para ubicarlo en el resumen («a la derecha de ROC-2»). Ej: { tipo: "dmr", dPx: 2100, arista: [[100, 0], [100, 4000]] }.
 */
export type AnalisisMurosTrazo = {
  tipo: 'ok' | 'sin-dm' | 'minima' | 'dmr';
  dPx: number;
  arista?: number[][];
  /** Extremo del tramo que produjo la medida en un muro PERPENDICULAR (para citarlo en el
   *  detalle). Ausente en muros paralelos, donde la medida es del cuerpo del ramal. */
  punto?: number[];
};

/** Chequeo EN VIVO de muros de un trazo rci (Red Contra Incendio), estructurado (la variante de texto es chequeoMurosTrazo). MÍNIMO: a < MIN_MURO_M (0,10 m, NFPA 13) de CUALQUIER muro → "minima", independiente de la Dmuro.
 * MÁXIMO direccional: trazo horizontal vs muro vertical se mide con los ROCIADORES del trazo (el más cercano; sin rociadores, los EXTREMOS) — debe llegar a ≤ Dmuro del muro vertical más cercano a cada lado — y simétrico vertical/horizontal; paralelo al muro, distancia perpendicular del cuerpo. Multisegmento: por segmento según su dirección; la excusa («otro ramal ya cubre ese muro») se mide igual. Ej: muro a 2,65 m con Dmuro 1,70 → { tipo: "dmr", dPx: 200 }.
 */
export function analizarMurosTrazo(
  engine: IPlanoEngineCore,
  ptsNuevos: number[][],
  dm: number | null | undefined,
): AnalisisMurosTrazo {
  const muros = engine.guideLines.filter((g) => g.esMuro && g.pts && g.pts.length >= 2);
  if (!muros.length) return { tipo: 'ok', dPx: 0 };
  if (dm == null) return { tipo: 'sin-dm', dPx: 0 };
  /* MÍNIMO contra TODOS los muros (pegarse/cruzar es violación independientemente del Dmuro). */
  const minPx = cmToPlanePx(engine.scaleM, MIN_MURO_M * 100);
  /** Segmento del muro más cercano al trazo (para ubicar el muro culpable en el resumen). */
  const segmentoCercano = (muroPts: number[][], trazo: number[][]): number[][] => {
    let mejor: number[][] = [muroPts[0], muroPts[1]];
    let mejorD = Infinity;
    for (let i = 0; i < muroPts.length - 1; i++) {
      const d = distPoli([muroPts[i], muroPts[i + 1]], trazo);
      if (d < mejorD) {
        mejorD = d;
        mejor = [muroPts[i], muroPts[i + 1]];
      }
    }
    return mejor;
  };
  for (const muro of muros) {
    const d = distPoli(muro.pts, ptsNuevos);
    if (d < minPx - 1e-9)
      return { tipo: 'minima', dPx: d, arista: segmentoCercano(muro.pts, ptsNuevos) };
  }
  if (!(dm && dm > 0)) return { tipo: 'ok', dPx: 0 };
  /* Distancia máxima: cada tramo elige la arista físicamente más cercana. Otro ramal solo
   * lo exime si está a ≤ Dmuro de esa arista real, no de su prolongación. */
  const dmPx = cmToPlanePx(engine.scaleM, dm * 100);
  let peor = 0;
  let peorArista: number[][] | undefined;
  let peorPunto: number[] | undefined;
  const aristas = muros.flatMap(({ pts }) => pts.slice(1).map((b, i) => [pts[i], b]));
  /* El trazado evaluado SE EXCLUYE de la red existente: al mover (dragUp) el ramal ya vive en
   * engine.ramales y sin esto se cubriría a sí mismo a distancia 0. */
  const redPx = engine.ramales
    .filter((r) => r.net === 'rci' && r.pts && r.pts.length >= 2 && r.pts !== ptsNuevos)
    .map((r) => r.pts);
  const tramos = ptsNuevos.slice(1).map((b, i) => [ptsNuevos[i], b]);
  const otros = redPx.flatMap((pts) => pts.slice(1).map((b, i) => [pts[i], b]));
  /* Distancia arista↔tramo SEGÚN LA DIRECCIÓN relativa (ped. usuario 2026-11-27):
   *  - paralelos: distancia perpendicular entre segmentos (cuerpo del ramal);
   *  - perpendiculares: SOLO los EXTREMOS del tramo y distancia PERPENDICULAR a la recta del
   *    muro (nunca diagonal hacia la punta del muro): en un tramo recto el punto más cercano
   *    al muro es uno de sus extremos, no un rociador interior;
   *  - diagonal: distancia real entre segmentos. Ej: trazo horizontal a 2 m de un muro
   *    vertical se juzga con dónde TERMINA el trazo, no con su cuerpo. */
  /* Coseno director entre dos segmentos (0 = perpendiculares, 1 = paralelos). */
  const cosCon = (s1: number[][], s2: number[][]): number => {
    const l1 = Math.hypot(s1[1][0] - s1[0][0], s1[1][1] - s1[0][1]) || 1;
    const l2 = Math.hypot(s2[1][0] - s2[0][0], s2[1][1] - s2[0][1]) || 1;
    return Math.abs(
      ((s1[1][0] - s1[0][0]) * (s2[1][0] - s2[0][0]) +
        (s1[1][1] - s1[0][1]) * (s2[1][1] - s2[0][1])) /
        (l1 * l2),
    );
  };
  /** Distancia PERPENDICULAR de p a la RECTA del muro (sin desviar hacia sus extremos). */
  const dPerpArista = (p: number[], edge: number[][]): number => {
    const [a, b] = edge;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    return Math.abs(dx * (a[1] - p[1]) - dy * (a[0] - p[0])) / l;
  };
  const distanciaReal = (edge: number[][], t: number[][]): number =>
    distSegSeg(edge[0], edge[1], t[0], t[1]);
  /* La proyección perpendicular se usa solo para medir el muro ELEGIDO; no para elegirlo
   * ni para decidir si otro ramal lo atiende. Una guía remota no puede competir con su recta. */
  for (const t of tramos) {
    let arista: number[][] | undefined;
    let cerca = Infinity;
    for (const candidata of aristas) {
      const d = distanciaReal(candidata, t);
      if (d < cerca) {
        cerca = d;
        arista = candidata;
      }
    }
    if (!arista) continue;
    const muro = arista;
    const perpendicular = cosCon(muro, t) <= 0.15;
    const punto = perpendicular
      ? dPerpArista(t[0], muro) <= dPerpArista(t[1], muro)
        ? t[0]
        : t[1]
      : undefined;
    const medida = punto ? dPerpArista(punto, muro) : cerca;
    if (medida <= dmPx + 1e-9 || medida <= peor) continue;
    if (otros.some((tramo) => distanciaReal(muro, tramo) <= dmPx + 1e-9)) continue;
    peor = medida;
    peorArista = muro;
    peorPunto = punto;
  }
  if (peor === 0) return { tipo: 'ok', dPx: 0 };
  return { tipo: 'dmr', dPx: peor, arista: peorArista, punto: peorPunto };
}
