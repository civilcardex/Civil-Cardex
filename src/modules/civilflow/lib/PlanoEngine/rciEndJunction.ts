/**
 * Ajuste de PUNTAS de la red rci (Red Contra Incendio) al cerrar un trazo: llegada/arranque
 * sobre la punta de otro ramal.
 *
 * POR QUÉ: al hacer clic cerca de una punta el punto se pegaba al CUERPO (proyección) antes que
 * al vértice, el trazo quedaba 2-3 px antes de la punta y la unión salía como tee con muñón en
 * vez de codo. Este módulo mueve los extremos EXACTOS antes de clasificar las uniones y sabe
 * DESHACER lo aplicado si el trazo se rechaza después.
 * Ej: trazo que llega a 3 px de la punta → se apoya en ella → codo 90° de 2 brazos.
 */

import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { proyectarEnSegmento } from '../shared/geometry.ts';

/** Tolerancia (px de PLANO) para considerar que un cruce/punta es un CONTACTO: un cruce a menos
 *  de esta distancia de un extremo del ramal golpeado no alerta, y una punta a menos de esta
 *  distancia de otra punta se apoya en ella. 3 px cubre el error de dibujo del clic cerca de la
 *  punta sin confundir un cruce transversal (antes eran 6 px y se movían puntas ajenas). */
export const TOL_EXTREMO_RCI = 3;

/** Tolerancia de llegada al cerrar el trazo: la MISMA que el snap del editor al dibujar
 *  (`20 / zoom` px de plano = 20 px de pantalla), con piso de `TOL_EXTREMO_RCI`. A zoom bajo,
 *  3 px de plano es sub-píxel en pantalla y ramas que terminan junto al tronco (visualmente
 *  tocándolo, a 10-20 px de su eje) quedaban sin partirlo ni dibujar la tee. */
function toleranciaLlegada(engine: IPlanoEngineCore): number {
  return Math.max(TOL_EXTREMO_RCI, 20 / (engine.zoom || 1));
}

/** ¿El punto cae a menos de TOL_EXTREMO_RCI de uno de los EXTREMOS del ramal? Lo usa el chequeo
 *  de cruce en vivo: tocar cerca de la punta es llegar/arrancar, no cruzar. */
export function cercaExtremoRci(punto: number[], ramal: { pts: number[][] }): boolean {
  if (!ramal.pts || ramal.pts.length < 2) return false;
  const first = ramal.pts[0];
  const last = ramal.pts[ramal.pts.length - 1];
  return (
    Math.hypot(punto[0] - first[0], punto[1] - first[1]) < TOL_EXTREMO_RCI ||
    Math.hypot(punto[0] - last[0], punto[1] - last[1]) < TOL_EXTREMO_RCI
  );
}

/** Un ajuste aplicado por ajustarExtremosRci, con el estado EXACTO anterior para deshacerlo. */
export interface MovimientoExtremoRci {
  /** Ramal ajustado: el trazo nuevo cuya punta se apoyó (o el ajeno en un roce). */
  ramalId: string;
  /** llegada/arranque = punta del trazo apoyada en punta/cuerpo ajeno; roce = punta ajena
   *  apoyada en el cuerpo del trazo nuevo (con o sin vértice nuevo en él). */
  tipo: 'llegada' | 'arranque' | 'roce';
  /** Índice del punto ajustado en el ramal antes del cambio. */
  indice: number;
  /** Punto exacto anterior y punto nuevo donde quedó apoyado. */
  anterior: [number, number];
  nuevo: [number, number];
  /** Copia exacta de los pts del ramal ANTES del ajuste: deshacer la restaura tal cual. */
  ptsAnteriores: [number, number][];
}

/**
 * Ajusta las puntas del trazo rci `r` contra los ramales ajenos de su misma red y piso:
 * 1) un extremo del trazo a ≤ TOL de una punta ajena se apoya EXACTA en ella (luego
 *    `completarConexionesRamal` estampa el codo 90°);
 * 2) un extremo del trazo a ≤ TOL del CUERPO de un ramal ajeno (sin llegar a tocarlo: el
 *    clic quedó antes del tronco) se apoya en su proyección sobre ese cuerpo —
 *    luego `clasificarUnionesRci`/`autoSplitJunctionAndSumFlow` parten el tronco ahí y
 *    la tee se dibuja. Si la llegada es casi perpendicular (ángulo a ≤20° de 90°), la
 *    tolerancia se duplica (`40/zoom`): el usuario buscaba la tee, solo falló la precisión.
 * 3) ROCE (el trazo nuevo es el tronco y pasa junto a la punta de un ramal ya dibujado):
 *    el trazo nuevo se desplaza para pasar exacto por esa punta (su vértice interior más
 *    cercano se apoya en ella, o ella se inserta como vértice nuevo; la punta ajena NO se
 *    mueve), y si el quiebre en ese vértice es casi recto pero torcido, el resto del trazo
 *    nuevo se desplaza desde el vértice para enderezarlo (la tee queda a 90° exactos).
 * Solo se mueve el trazo NUEVO. Devuelve los
 * movimientos aplicados para que el caller los DESHAGA si rechaza el trazo.
 * Ej: punta a 2 px de la punta ajena → exacta; rama que termina antes del tronco →
 * apoyada en su cuerpo y tronco partido en la tee.
 */
export function ajustarExtremosRci(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  opts?: { soloRoce?: boolean },
): MovimientoExtremoRci[] {
  /* soloRoce (creación desde línea guía): solo el ROCE de laterales sobre el cuerpo del
   * trazo nuevo — las puntas propias ya vienen ancladas por el cruce de la guía y no se
   * deben resnappear a puntas ajenas (una llegada a 10 px del extremo del anfitrión es
   * tee interior, no fusión en la punta). */
  const soloRoce = !!opts?.soloRoce;
  const movimientos: MovimientoExtremoRci[] = [];
  if (r.net !== 'rci' || !r.pts || r.pts.length < 2) return movimientos;
  const ajenos = engine.ramales.filter(
    (o) =>
      o.id !== r.id &&
      o.net === r.net &&
      !!o.pts &&
      o.pts.length >= 2 &&
      (!o.piso || !r.piso || o.piso === r.piso),
  );
  const copia = (ramal: PlanoRamal): [number, number][] =>
    ramal.pts.map((p) => [p[0], p[1]] as [number, number]);
  const tolLlegada = toleranciaLlegada(engine);
  const registrar = (
    ramal: PlanoRamal,
    tipo: MovimientoExtremoRci['tipo'],
    indice: number,
    anterior: [number, number],
    nuevo: [number, number],
    ptsAnteriores: [number, number][],
  ): void => {
    ramal.totalL = calculateRamalLength(ramal.pts, engine);
    movimientos.push({ ramalId: ramal.id, tipo, indice, anterior, nuevo, ptsAnteriores });
  };

  // LLEGADA/ARRANQUE: la punta del trazo a < TOL de una punta ajena se apoya EXACTA en ella.
  for (const idx of soloRoce ? [] : [0, r.pts.length - 1]) {
    const p = r.pts[idx];
    let mejor: { punto: number[]; dist: number } | null = null;
    for (const o of ajenos) {
      for (const q of [o.pts[0], o.pts[o.pts.length - 1]]) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < tolLlegada && (!mejor || d < mejor.dist)) mejor = { punto: q, dist: d };
      }
    }
    if (!mejor || mejor.dist < 0.01) continue; // ya está sobre la punta: nada que mover
    const anterior: [number, number] = [p[0], p[1]];
    const nuevo: [number, number] = [mejor.punto[0], mejor.punto[1]];
    const ptsAnteriores = copia(r);
    r.pts[idx] = [nuevo[0], nuevo[1]];
    registrar(r, idx === 0 ? 'arranque' : 'llegada', idx, anterior, nuevo, ptsAnteriores);
  }

  // LLEGADA A MITAD DE CUERPO: la punta del trazo queda a ≤ TOL del cuerpo de un ramal ajeno
  // sin tocarlo (rama dibujada hasta el tronco pero el clic paró antes): se apoya en la
  // proyección sobre ese cuerpo. Si la llegada es casi perpendicular (≤20° de 90°), la
  // tolerancia se duplica: la intención de tee es clara y solo falló la precisión.
  // Si ya está EXACTA sobre el cuerpo (dist < 0,01) no se mueve nada — autoSplit la parte igual.
  const tolPerp = Math.max(tolLlegada, 40 / (engine.zoom || 1));
  for (const idx of soloRoce ? [] : [0, r.pts.length - 1]) {
    const p = r.pts[idx];
    const vecino = r.pts[idx === 0 ? 1 : r.pts.length - 2];
    const lenPropio = Math.hypot(p[0] - vecino[0], p[1] - vecino[1]) || 1;
    const dirPropio = [(p[0] - vecino[0]) / lenPropio, (p[1] - vecino[1]) / lenPropio];
    let mejor: { punto: [number, number]; dist: number } | null = null;
    for (const o of ajenos) {
      for (let i = 0; i < o.pts.length - 1; i++) {
        const a = o.pts[i];
        const b = o.pts[i + 1];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const pr = proyectarEnSegmento(p, a, b);
        if (!pr) continue;
        const lenSeg = Math.hypot(dx, dy);
        const casiPerp =
          Math.abs((dx / lenSeg) * dirPropio[0] + (dy / lenSeg) * dirPropio[1]) <= 0.342;
        const tol = casiPerp ? tolPerp : tolLlegada;
        if (pr.dist <= tol && (!mejor || pr.dist < mejor.dist))
          mejor = { punto: [pr.x, pr.y], dist: pr.dist };
      }
    }
    if (!mejor || mejor.dist < 0.01) continue; // ya está sobre el cuerpo: nada que mover
    const anterior: [number, number] = [p[0], p[1]];
    const ptsAnteriores = copia(r);
    r.pts[idx] = [mejor.punto[0], mejor.punto[1]];
    registrar(r, idx === 0 ? 'arranque' : 'llegada', idx, anterior, mejor.punto, ptsAnteriores);
  }

  // ROCE: el trazo NUEVO es el tronco y pasa junto a la punta de un ramal ya dibujado. El
  // trazo nuevo se DESPLAZA para pasar exacto por esa punta (la punta ajena NO se mueve):
  // su vértice interior más cercano se apoya en ella, o ella se inserta como vértice nuevo.
  // Si el quiebre en ese vértice es casi recto pero torcido, el resto del trazo nuevo se
  // desplaza para enderezarlo (la tee queda a 90° exactos y el tronco continuo).
  for (const o of ajenos) {
    for (const oi of [0, o.pts.length - 1]) {
      const p = o.pts[oi];
      const vecino = o.pts[oi === 0 ? 1 : o.pts.length - 2];
      const lenAj = Math.hypot(p[0] - vecino[0], p[1] - vecino[1]) || 1;
      const dirAj = [(p[0] - vecino[0]) / lenAj, (p[1] - vecino[1]) / lenAj];
      let mejor: { punto: [number, number]; dist: number; seg: number; tol: number } | null = null;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = r.pts[i];
        const b = r.pts[i + 1];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const pr = proyectarEnSegmento(p, a, b);
        if (!pr) continue;
        const lenSeg = Math.hypot(dx, dy);
        const casiPerp = Math.abs((dx / lenSeg) * dirAj[0] + (dy / lenSeg) * dirAj[1]) <= 0.342;
        const tol = casiPerp ? tolPerp : tolLlegada;
        if (pr.dist <= tol && (!mejor || pr.dist < mejor.dist))
          mejor = { punto: [pr.x, pr.y], dist: pr.dist, seg: i, tol };
      }
      if (!mejor) continue;
      /* soloRoce: una punta ajena que roza junto a un EXTREMO del trazo nuevo es la
       * llegada de este (la resuelve el cruce/fusión), no un lateral — no se desplaza. */
      if (soloRoce) {
        const ult = r.pts[r.pts.length - 1];
        const dIni = Math.hypot(mejor.punto[0] - r.pts[0][0], mejor.punto[1] - r.pts[0][1]);
        const dFin = Math.hypot(mejor.punto[0] - ult[0], mejor.punto[1] - ult[1]);
        if (Math.min(dIni, dFin) < tolLlegada) continue;
      }
      // El trazo NUEVO se desplaza entero hasta que su cuerpo pase EXACTO por la punta ajena
      // (traslación perpendicular: sus ángulos no cambian, la punta ajena no se mueve). Sin
      // esto el tronco pasaba a 1-2 px de la punta y no había tee ni símbolo.
      const deltaX = p[0] - mejor.punto[0];
      const deltaY = p[1] - mejor.punto[1];
      if (Math.hypot(deltaX, deltaY) >= 0.01) {
        const ptsAntes = copia(r);
        for (let j = 0; j < r.pts.length; j++)
          r.pts[j] = [r.pts[j][0] + deltaX, r.pts[j][1] + deltaY];
        registrar(r, 'roce', mejor.seg, [p[0], p[1]], [p[0], p[1]], ptsAntes);
      }
      // Vértice interior más cercano a la punta (para enderezar el quiebre si lo hay).
      let kVert = -1;
      let dVertMasCercano = Infinity;
      for (let k = 0; k < r.pts.length; k++) {
        const d = Math.hypot(r.pts[k][0] - p[0], r.pts[k][1] - p[1]);
        if (d < dVertMasCercano) {
          dVertMasCercano = d;
          kVert = k;
        }
      }
      // ENDEREZAR el quiebre casi recto en el vértice de la tee: si los tramos a ambos lados
      // son casi colineales (>160°) pero torcidos, se desplaza el resto del trazo nuevo para
      // alinear el siguiente vértice sobre la recta del tramo anterior.
      if (kVert > 0 && kVert < r.pts.length - 1) {
        const vk = r.pts[kVert];
        const vin = [vk[0] - r.pts[kVert - 1][0], vk[1] - r.pts[kVert - 1][1]];
        const lin = Math.hypot(vin[0], vin[1]);
        const vout = [r.pts[kVert + 1][0] - vk[0], r.pts[kVert + 1][1] - vk[1]];
        const lout = Math.hypot(vout[0], vout[1]);
        if (lin > 0.1 && lout > 0.1) {
          const dot = (vin[0] * vout[0] + vin[1] * vout[1]) / (lin * lout);
          if (dot > 0.94 && dot < 0.999999) {
            const ux = vin[0] / lin;
            const uy = vin[1] / lin;
            const sig = r.pts[kVert + 1];
            const relX = sig[0] - vk[0];
            const relY = sig[1] - vk[1];
            const proyT = relX * ux + relY * uy;
            const deltaX = vk[0] + proyT * ux - sig[0];
            const deltaY = vk[1] + proyT * uy - sig[1];
            if (Math.hypot(deltaX, deltaY) > 0.01) {
              const ptsAntes = copia(r);
              for (let j = kVert + 1; j < r.pts.length; j++) {
                r.pts[j] = [r.pts[j][0] + deltaX, r.pts[j][1] + deltaY];
              }
              registrar(r, 'roce', kVert, [vk[0], vk[1]], [vk[0], vk[1]], ptsAntes);
            }
          }
        }
      }
    }
  }
  return movimientos;
}

/** Deshace los movimientos de ajustarExtremosRci en orden inverso: cada uno restaura los pts
 *  EXACTOS que había antes de su cambio (el snapshot más viejo de un ramal gana al final). */
export function deshacerAjustesRci(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  movimientos: readonly MovimientoExtremoRci[],
): void {
  for (let i = movimientos.length - 1; i >= 0; i--) {
    const m = movimientos[i];
    const ramal = m.ramalId === r.id ? r : engine.ramales.find((x) => x.id === m.ramalId);
    if (!ramal) continue;
    ramal.pts = m.ptsAnteriores.map((p) => [p[0], p[1]]);
    ramal.totalL = calculateRamalLength(ramal.pts, engine);
  }
}
