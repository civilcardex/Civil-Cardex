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

/** Tolerancia (px de PLANO) para considerar que un cruce/punta es un CONTACTO: un cruce a menos
 *  de esta distancia de un extremo del ramal golpeado no alerta, y una punta a menos de esta
 *  distancia de otra punta se apoya en ella. 3 px cubre el error de dibujo del clic cerca de la
 *  punta sin confundir un cruce transversal (antes eran 6 px y se movían puntas ajenas). */
export const TOL_EXTREMO_RCI = 3;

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
  /** Ramal ajustado: el trazo nuevo cuya punta se apoyó. */
  ramalId: string;
  /** llegada/arranque = punta del trazo apoyada en punta ajena. */
  tipo: 'llegada' | 'arranque';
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
 * un extremo del trazo a < TOL de una punta ajena se apoya EXACTA en ella (luego
 * `completarConexionesRamal` estampa el codo 90°). Solo se mueve el trazo NUEVO: la geometría
 * ajena no se toca. Devuelve los movimientos aplicados para que el caller los DESHAGA si
 * rechaza el trazo.
 * Ej: punta a 2 px de la punta ajena → queda exacta sobre ella.
 */
export function ajustarExtremosRci(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
): MovimientoExtremoRci[] {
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
  for (const idx of [0, r.pts.length - 1]) {
    const p = r.pts[idx];
    let mejor: { punto: number[]; dist: number } | null = null;
    for (const o of ajenos) {
      for (const q of [o.pts[0], o.pts[o.pts.length - 1]]) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < TOL_EXTREMO_RCI && (!mejor || d < mejor.dist)) mejor = { punto: q, dist: d };
      }
    }
    if (!mejor || mejor.dist < 0.01) continue; // ya está sobre la punta: nada que mover
    const anterior: [number, number] = [p[0], p[1]];
    const nuevo: [number, number] = [mejor.punto[0], mejor.punto[1]];
    const ptsAnteriores = copia(r);
    r.pts[idx] = [nuevo[0], nuevo[1]];
    registrar(r, idx === 0 ? 'arranque' : 'llegada', idx, anterior, nuevo, ptsAnteriores);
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
