/** Cavitación del motor EPC: presión de vapor del agua (Antoine), presión atmosférica según
 *  la altitud y NPSH (Net Positive Suction Head) disponible, requerido, margen y veredicto.
 *  Ej: 0 msnm y 20 °C → patm 10,33 m.c.a., pv 0,24 m.c.a. y NPSHd 19,82 m en el caso red. */
import type { EpcIn, EpcR } from './epTypes.ts';

/** Presión de vapor del agua (Antoine, 1–100 °C) en m.c.a. Ej: pvAgua(20) ≈ 0,24 m.c.a. */
export const pvAgua = (t: number): number =>
  (Math.pow(10, 8.07131 - 1730.63 / (233.426 + t)) * 0.133322) / 9.80665;

/** Presión atmosférica por altitud (m.s.n.m.) en m.c.a. Ej: patmAlt(0) → 10,33 m.c.a. */
export const patmAlt = (h: number): number => 10.33 * Math.pow(1 - 2.2557e-5 * h, 5.2559);

/** Resultado NPSH del motor: pérdida de succión considerada, NPSH disponible, requerido,
 *  margen y estado ('sin-dato' si no hay NPSHr, 'no-cumple' con margen < 0,5 m). */
export interface EpcNpsh {
  hfsc: number;
  npshd: number;
  npshReq: number | null;
  npshMargen: number | null;
  npshEstado: EpcR['npshEstado'];
}

/** Calcula el NPSH disponible y lo compara con el requerido del fabricante; el margen mínimo
 *  es 0,5 m. Ej: caso red (0 msnm, 20 °C, pred 10 m y hfsc 0,28 m) → npshd 19,82 m. */
export function calcularNpsh(
  ep: EpcIn,
  red: boolean,
  patm: number,
  pvMca: number,
  hfSucCuarto: number,
): EpcNpsh {
  const hfsc = !ep.hfauto && ep.hfSucMan != null ? ep.hfSucMan : hfSucCuarto;
  const npshd = red
    ? patm + ep.pred - hfsc - pvMca
    : patm + (ep.zcis - ep.zbomba) - ep.hfcis - hfsc - pvMca;
  const npshReq = ep.npshr ?? null;
  const npshMargen = npshReq != null ? npshd - npshReq : null;
  // Mismo margen de 0,5 m que la alerta de cavitación: una sola regla.
  const npshEstado: EpcR['npshEstado'] =
    npshReq == null ? 'sin-dato' : (npshMargen ?? 0) < 0.5 ? 'no-cumple' : 'cumple';
  return { hfsc, npshd, npshReq, npshMargen, npshEstado };
}
