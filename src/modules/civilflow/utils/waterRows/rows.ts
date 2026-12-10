/**
 * Filas de diseño finales (WnRow) para la tabla y las memorias: mapea cada tramo no-tributario con
 * su UC (Unidades de Consumo) propia/total, Q (Caudal) Hunter (metodo de probabilidad de uso
 * simultaneo), diámetro estimado √Q, velocidad y pérdidas Hazen-Williams, y las presiones ya
 * resueltas. Ej: RS1 con 1 UC y Q 0.116 L/s → diamEst 0.34 y Vmms 334.9 en 3/4" (dInt 21 mm).
 */
import { computeDesignRow } from './rowPhysics.ts';
import { tramoKeyOf } from '../keys.ts';
import type { Tramo } from '../../context/tramosReducer';
import type { WnRow, DiamOpt } from './types.ts';

/** Todo lo que el mapeo final de filas lee del resto del cálculo (evita 9 parámetros sueltos). */
export interface RowsCtx {
  propiaMap: Record<string, number>;
  componentTotalMap: Record<string, number>;
  qpropMap: Record<string, number>;
  Qaco: number;
  tr2: Tramo | null | undefined;
  DIAM_OPTS: DiamOpt[];
  lookupFn: (pulg: number) => number;
  result: Record<string, { Pin: number; Pfin: number }>;
  pRed: number;
}

/** Construye las WnRow en el orden de tramosOrden (piso desc, luego etiqueta). */
export function buildWaterRows(tramosOrden: Tramo[], ctx: RowsCtx): WnRow[] {
  const { propiaMap, componentTotalMap, qpropMap, Qaco, tr2, DIAM_OPTS, lookupFn, result, pRed } =
    ctx;
  return tramosOrden.map((t) => {
    const ownKey = tramoKeyOf(t);
    const propia = propiaMap[ownKey] || 0;
    const total = componentTotalMap[ownKey] || 0;
    const isTr2Row = t === tr2;
    const Qprob = isTr2Row ? Qaco : qpropMap[ownKey] || 0;
    const raizQ = Qprob > 0 ? Math.round(Math.sqrt(Qprob) * 100) / 100 : 0;
    const { matchedOpt, internoMm, Vmms, H, Vvert, cHW, Le, Lt, hfPct, hfM } = computeDesignRow(t, {
      qprob: Qprob,
      diamOpts: DIAM_OPTS,
      lookupFn,
    });
    const { Pin, Pfin } = result[ownKey] ?? { Pin: pRed, Pfin: pRed };
    return {
      id: t.id,
      ini: typeof t.ini === 'string' ? t.ini : '—',
      fin: typeof t.fin === 'string' ? t.fin : '—',
      piso: t.piso,
      udPropia: propia,
      udTotal: total,
      Qprob,
      diamEst: raizQ,
      diamDis: matchedOpt?.nominal || '—',
      dInt: internoMm,
      cHW,
      Vmms,
      Lh: H,
      Lv: Vvert,
      Le,
      Lt,
      hfPct,
      hfM,
      Pin,
      Pfin,
    };
  });
}
