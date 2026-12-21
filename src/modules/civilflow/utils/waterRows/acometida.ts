/**
 * Bloque acometida de la red: fila Red Pública→Contador→Montante con los defaults de la pantalla
 * (L1 10 m + 0.47 m de Le, presión inicial 20 m.c.a.), el Q (Caudal) de la acometida (Qaco: curva
 * Hunter (metodo de probabilidad de uso simultaneo) del montante AC-02 o fórmula con el UC total)
 * y la presión con que entra la red ac (Agua Caliente) desde el pFin (presion final) del calentador de la red af (Agua Fria).
 * Ej: sin tramos AC dibujados, la fila 1 arranca en 20 y — sin caudal — termina en 20.
 */
import { matHazenC } from '../../constants';
import { calcLeAcces } from '../fittingsUtils.ts';
import { demandaSuministroViva, redondearQLps } from '../waterDemand/demandLive.ts';
import { tramoKeyOf } from '../keys.ts';
import { isAf, isAC1, isAC2 } from '../waterRowsShared.ts';
import { calcFila } from './acometidaCalc.ts';
import type { Tramo } from '../../context/tramosReducer';
import type { LoadsResult } from './loads.ts';

/** Fila 1 de la acometida resuelta: su Pfin (presión de salida) es el Pin de la raíz de la red af. */
export interface AcometidaFila {
  dInt: number;
  V: number;
  Lt: number;
  hfPct: number;
  hfM: number;
  Pfin: number;
}

/** Resultado del bloque acometida: el montante (AC-02), el Qaco, la fila 1 y la presión del calentador. */
export interface AcometidaResult {
  tr2: Tramo | null | undefined;
  Qaco: number;
  f1: AcometidaFila;
  afHeaterPfin: number | null;
}

/** Cargas que la acometida lee: UC propia (para el ucTotal), UC total por clave y Q ya calculado por tramo (para el Qaco del montante). */
export type CargasAcometida = Pick<LoadsResult, 'propiaMap' | 'componentTotalMap'> & {
  /** Q por tramo del grafo; si falta se recalcula con la UC (compatibilidad). */
  qpropMap?: Record<string, number>;
};

/** Resuelve la acometida de la red (solo af tiene fila propia; ac entra por el calentador). */
export function resolveAcometida(
  networkType: 'af' | 'ac',
  tramos: Tramo[],
  tramosAf: Tramo[],
  diamTable: Array<{ pulg: number; nominal: string; label?: string; dInt: number }>,
  loads: CargasAcometida,
  pais?: string,
): AcometidaResult {
  const { propiaMap, componentTotalMap, qpropMap } = loads;
  // ── Acometida (solo AF) — mismos defaults con los que arranca el useState propio de WaterNetworkDesign.tsx ──
  const tr1 = isAf(networkType) ? tramos.find(isAC1) : null;
  const tr2 = isAf(networkType) ? tramos.find(isAC2) : null;
  const acoContMonDiam = 1.25;
  const acoL1Default = { h: 10.0, v: 0.0, le: 0.47 };
  const acoPini = 20.0;
  const acoLeMed = 0;

  const resolvedContMonDiam = (() => {
    if (tr2) {
      if (tr2.diametroOriginal) {
        const match = diamTable.find((o) => tr2.diametroOriginal?.startsWith(o.nominal));
        if (match) return match.nominal;
      }
      const match = diamTable.find((o) => Math.abs(o.pulg - (tr2.diamDisPulg ?? 0)) < 0.01);
      if (match) return match.nominal;
    }
    const fallbackPulg = acoContMonDiam || 0.75;
    const match = diamTable.find((o) => Math.abs(o.pulg - fallbackPulg) < 0.01);
    return match ? match.nominal : '3/4" RDE 11';
  })();
  const resolvedRedContDiam = resolvedContMonDiam;

  const resolvedL1 = (() => {
    if (tr1) {
      const opt = resolvedRedContDiam
        ? diamTable.find((d) => d.nominal === resolvedRedContDiam)
        : null;
      const realPulg = opt ? opt.pulg : tr1.diamDisPulg || 0;
      const cHW = matHazenC(tr1.material || '') ?? 150;
      const le = calcLeAcces(tr1.accesorios ?? {}, realPulg, cHW);
      return { h: tr1.totalL || tr1.Lh || 0, v: 0.0, le };
    }
    return acoL1Default;
  })();

  // Solo filas no-tributarias: el tributario no tiene fila y su carga ya vive plegada
  // en la propia del padre (sumarlo duplicaría).
  let ucTotal = 0;
  for (const t of tramos) {
    if (t.tipo === 'tributario') continue;
    ucTotal += propiaMap[tramoKeyOf(t)] || 0;
  }

  const Qaco = (() => {
    if (tr2) {
      const ownKey = tramoKeyOf(tr2);
      // Q del montante ya calculado por el grafo (misma tabla/descarga que la fila de diseño);
      // sin qpropMap se recalcula con la UC agregada (compatibilidad).
      const qTr2 = redondearQLps(
        qpropMap?.[ownKey] ??
          demandaSuministroViva(pais, componentTotalMap[ownKey] || 0, 'af').qLps,
      );
      if (qTr2 > 0) {
        return qTr2;
      }
    }
    // Fallback documentado: sin tramo montante identificable solo queda el total agregado de la red.
    return redondearQLps(demandaSuministroViva(pais, ucTotal, 'af').qLps);
  })();

  const cHW1 = matHazenC(tr1?.material || '') ?? 150;
  const acoL1LeTotal = resolvedL1.le + acoLeMed;
  const f1 = calcFila(
    resolvedRedContDiam || '',
    resolvedL1.h,
    resolvedL1.v,
    acoL1LeTotal,
    acoPini,
    cHW1,
    diamTable,
    Qaco,
  );

  // AC no tiene acometida propia — se alimenta del calentador de agua, que a su vez se alimenta
  // de la presión resuelta propia de AF en el nodo calentador compartido (persistida en el Tramo
  // de AF como `pFin`).
  const afHeaterPfin = isAf(networkType)
    ? null
    : (tramosAf.find(
        (t) => String(t.ini || '').startsWith('CALENT') || String(t.fin || '').startsWith('CALENT'),
      )?.pFin ?? null);

  return { tr2, Qaco, f1, afHeaterPfin };
}
