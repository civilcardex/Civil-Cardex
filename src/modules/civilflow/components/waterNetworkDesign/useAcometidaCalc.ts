import { useMemo } from 'react';
import type { Tramo } from '../../context/tramosReducer';
import type { LData } from '../supplyConnection/types.ts';
import { matHazenC } from '../../constants';
import { calcFila } from '../../utils/waterRows/acometidaCalc.ts';
import { hunterQ } from '../../utils/hunterCurve.ts';

type DiamTable = Array<{ pulg: number; nominal: string; label?: string; dInt: number }>;

interface UseAcometidaCalcInput {
  /** Tramos dibujados de la acometida (null = usar los valores manuales). */
  tr1: Tramo | null;
  tr2: Tramo | null;
  componentTotalMap: Record<string, number>;
  /** UD (Unidades de Desague) propias sumadas de la red, sin tributarios. */
  ucTotal: number;
  resolvedRedContDiam: string;
  resolvedContMonDiam: string;
  resolvedL1: LData;
  resolvedL2: LData;
  acoPini: number;
  acoLeMed: number;
  contadorSel: { dn: string; q: number };
  acoPResMin: number;
  diamTable: DiamTable;
}

/** Física de la acometida: caudal Qaco (con curva de Hunter (metodo de probabilidad de uso
 *  simultaneo)), pérdidas por Hazen-Williams de los dos tramos (f1 red→contador, f2
 *  contador→montante), pérdida del contador y chequeo de presión residual. Ej: si f2.Pfin
 *  queda bajo acoPResMin, okPresion = false y la UI pide revisar la acometida. */
export function useAcometidaCalc({
  tr1,
  tr2,
  componentTotalMap,
  ucTotal,
  resolvedRedContDiam,
  resolvedContMonDiam,
  resolvedL1,
  resolvedL2,
  acoPini,
  acoLeMed,
  contadorSel,
  acoPResMin,
  diamTable,
}: UseAcometidaCalcInput) {
  const Qaco = useMemo(() => {
    if (tr2) {
      const ownKey = tr2._key || tr2.id;
      const qTr2 = hunterQ(componentTotalMap[ownKey] || 0);
      if (qTr2 > 0) {
        return qTr2;
      }
    }
    return hunterQ(ucTotal);
  }, [ucTotal, tr2, componentTotalMap]);

  const cHW1 = matHazenC(tr1?.material || '') ?? 150;
  const cHW2 = matHazenC(tr2?.material || '') ?? 150;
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
  const f2 = calcFila(
    resolvedContMonDiam || '',
    resolvedL2.h,
    resolvedL2.v,
    resolvedL2.le,
    f1.Pfin,
    cHW2,
    diamTable,
    Qaco,
  );
  const hfContador =
    Qaco > 0 && contadorSel.q > 0
      ? Math.round(10 * Math.pow(Qaco / contadorSel.q, 2) * 100) / 100
      : 0;
  const pResidual = f2.Pfin;
  const okPresion = f2.Pfin >= acoPResMin;

  return { Qaco, cHW1, cHW2, f1, f2, hfContador, pResidual, okPresion };
}
