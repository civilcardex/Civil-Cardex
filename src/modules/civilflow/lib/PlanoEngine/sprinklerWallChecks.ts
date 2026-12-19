/** Comprueba que cada rociador respete la distancia mínima y máxima a los muros. Ej: junto a una esquina, el rociador se chequea contra cada
 * pared próxima.
 * Extraído de RCIAutoDraw.ts (ficha 43); RCIAutoDraw re-exporta estos símbolos para no romper a sus consumidores.
 */
import type { IPlanoEngineCore } from './PlanoState.ts';
import { cmToPlanePx } from './planoCoords.ts';
import { distSegSeg, segmentosSeCruzan, MIN_MURO_M } from '../shared/geometry.ts';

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
  /** Tramo evaluado que produjo la medida (para citar solo rociadores de ESE tramo). */
  tramo?: number[][];
};

/** Chequeo EN VIVO de muros de un trazo rci (Red Contra Incendio), estructurado (la variante de texto es chequeoMurosTrazo). CRUCE permitido (ped. usuario 2026-12-17): un par de segmentos que se cruzan no cuenta como pegado ni alejado. MÍNIMO: a < MIN_MURO_M (0,10 m, NFPA 13) de CUALQUIER muro sin cruzar → "minima", independiente de la Dmuro.
 * MÁXIMO direccional: trazo horizontal vs muro vertical se mide con los ROCIADORES del trazo (el más cercano; sin rociadores, los EXTREMOS) — debe llegar a ≤ Dmuro del muro vertical más cercano a cada lado — y simétrico vertical/horizontal; paralelo al muro, distancia perpendicular del cuerpo. Multisegmento: por segmento según su dirección; la excusa («otro ramal ya cubre ese muro») se mide igual. BLINDAJE (ped. usuario 2026-12-17): si otro ramal paralelo queda entre este tramo y el muro (proyección solapada), este tramo no responde por ese muro. Ej: muro a 2,65 m con Dmuro 1,70 → { tipo: "dmr", dPx: 200 }.
 */
export function analizarMurosTrazo(
  engine: IPlanoEngineCore,
  ptsNuevos: number[][],
  dm: number | null | undefined,
): AnalisisMurosTrazo {
  const muros = engine.guideLines.filter((g) => g.esMuro && g.pts && g.pts.length >= 2);
  if (!muros.length) return { tipo: 'ok', dPx: 0 };
  if (dm == null) return { tipo: 'sin-dm', dPx: 0 };
  /* MÍNIMO contra TODOS los muros (pegarse es violación independientemente del Dmuro; CRUZAR no:
   * el par que se cruza se exime, los demás pares siguen midiendo la distancia perpendicular). */
  const minPx = cmToPlanePx(engine.scaleM, MIN_MURO_M * 100);
  for (const muro of muros) {
    let dMin = Infinity;
    let aristaMin: number[][] | undefined;
    for (let i = 0; i < muro.pts.length - 1; i++) {
      for (let j = 0; j < ptsNuevos.length - 1; j++) {
        if (segmentosSeCruzan(muro.pts[i], muro.pts[i + 1], ptsNuevos[j], ptsNuevos[j + 1]))
          continue;
        const d = distSegSeg(muro.pts[i], muro.pts[i + 1], ptsNuevos[j], ptsNuevos[j + 1]);
        if (d < dMin) {
          dMin = d;
          aristaMin = [muro.pts[i], muro.pts[i + 1]];
        }
      }
    }
    if (dMin < minPx - 1e-9) return { tipo: 'minima', dPx: dMin, arista: aristaMin };
  }
  if (!(dm && dm > 0)) return { tipo: 'ok', dPx: 0 };
  /* Distancia máxima: cada tramo elige la arista físicamente más cercana. Otro ramal solo
   * lo exime si está a ≤ Dmuro de esa arista real, no de su prolongación. */
  const dmPx = cmToPlanePx(engine.scaleM, dm * 100);
  let peor = 0;
  let peorArista: number[][] | undefined;
  let peorPunto: number[] | undefined;
  let peorTramo: number[][] | undefined;
  const aristas = muros.flatMap(({ pts }) => pts.slice(1).map((b, i) => [pts[i], b]));
  /* El trazado evaluado SE EXCLUYE de la red existente: al mover (dragUp) el ramal ya vive en
   * engine.ramales y sin esto se cubriría a sí mismo a distancia 0. */
  const redPx = engine.ramales
    .filter((r) => r.net === 'rci' && r.pts && r.pts.length >= 2 && r.pts !== ptsNuevos)
    .map((r) => r.pts);
  /* Fusiona segmentos colineales consecutivos: una recta larga partida por los vértices de los
   * rociadores sigue siendo UN tramo para la DMR. Sin esto, un ramal inferior que empieza unos
   * píxeles antes que el ramal paralelo superior no quedaba blindado en su primer segmento,
   * aunque el paralelo lo cubre desde ROC-6 hacia la derecha (ped. usuario 2026-12-17). */
  const tramosCrudos = ptsNuevos.slice(1).map((b, i) => [ptsNuevos[i], b]);
  const tramos: number[][][] = [];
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
  for (const t of tramosCrudos) {
    const previo = tramos[tramos.length - 1];
    if (previo && cosCon(previo, t) > 0.999) {
      const [a, b] = previo;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const cruz = Math.abs(dx * (a[1] - t[0][1]) - dy * (a[0] - t[0][0])) / len;
      if (cruz <= Math.max(1e-6, 1e-6 * len)) {
        previo[1] = t[1];
        continue;
      }
    }
    tramos.push([t[0], t[1]]);
  }
  const otros = redPx.flatMap((pts) => pts.slice(1).map((b, i) => [pts[i], b]));
  /* Distancia arista↔tramo SEGÚN LA DIRECCIÓN relativa (ped. usuario 2026-11-27):
   *  - paralelos: distancia perpendicular entre segmentos (cuerpo del ramal);
   *  - perpendiculares: SOLO los EXTREMOS del tramo y distancia PERPENDICULAR a la recta del
   *    muro (nunca diagonal hacia la punta del muro): en un tramo recto el punto más cercano
   *    al muro es uno de sus extremos, no un rociador interior;
   *  - diagonal: distancia real entre segmentos. Ej: trazo horizontal a 2 m de un muro
   *    vertical se juzga con dónde TERMINA el trazo, no con su cuerpo. */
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
    /* Tramo que cruza/toca el muro (cerca ≈ 0): está EN el muro, no alejado → cumple la DMR ahí. */
    const medida = cerca <= 1e-9 ? 0 : punto ? dPerpArista(punto, muro) : cerca;
    if (medida <= dmPx + 1e-9 || medida <= peor) continue;
    if (otros.some((tramo) => distanciaReal(muro, tramo) <= dmPx + 1e-9)) continue;
    /* BLINDAJE por ramal intermedio (ped. usuario 2026-12-17): si otro segmento paralelo al
     * tramo evaluado queda entre este tramo y el muro del mismo lado, con proyección solapada
     * sobre el eje del muro, este tramo ya no responde por ese muro (el de arriba sí). */
    const [ma, mb] = muro;
    const mdx = mb[0] - ma[0];
    const mdy = mb[1] - ma[1];
    const mLen = Math.hypot(mdx, mdy) || 1;
    const ux = mdx / mLen;
    const uy = mdy / mLen;
    /** Distancia CON SIGNO a la recta del muro (negativa/positiva = lado del muro). */
    const dSigno = (p: number[]): number => (mdx * (ma[1] - p[1]) - mdy * (ma[0] - p[0])) / mLen;
    const proy = (p: number[]): number => (p[0] - ma[0]) * ux + (p[1] - ma[1]) * uy;
    const intervalo = (s: number[][]): [number, number] =>
      s[0].map((_, k) => proy(s[k])).sort((a, b) => a - b) as [number, number];
    const [t0, t1] = intervalo(t);
    const dT = dSigno(t[0]);
    const blindado = otros.some((o) => {
      if (cosCon(o, t) < 0.85) return false;
      const dO = dSigno(o[0]);
      if (Math.sign(dO) !== Math.sign(dT) || Math.abs(dO) >= Math.abs(dT)) return false;
      const [o0, o1] = intervalo(o);
      return Math.min(t1, o1) - Math.max(t0, o0) > 1e-9;
    });
    if (blindado) continue;
    peor = medida;
    peorArista = muro;
    peorPunto = punto;
    peorTramo = t;
  }
  if (peor === 0) return { tipo: 'ok', dPx: 0 };
  return { tipo: 'dmr', dPx: peor, arista: peorArista, punto: peorPunto, tramo: peorTramo };
}
