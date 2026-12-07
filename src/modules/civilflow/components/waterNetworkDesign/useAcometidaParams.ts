import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Tramo } from '../../context/tramosReducer';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { matHazenC } from '../../constants';
import { CONTADORES as CONTADORES_CAT } from '../../pages/catalog/catalogData.ts';
import {
  writeContadorDiamToDrawing,
  findContadorBajante,
} from '../../utils/writeDiameterToDrawing.ts';
import { isAf, isAC1, isAC2, isContador } from '../../utils/waterNetworkRows.ts';
import { calcLeAcces } from '../../utils/fittingsUtils.ts';
import { perfilDe } from '../../constants/countryStandards';

type DiamTable = Array<{ pulg: number; nominal: string; label?: string; dInt: number }>;

interface UseAcometidaParamsInput {
  networkType: 'af' | 'ac';
  tramos: Tramo[];
  plans: PlanItem[];
  diamTable: DiamTable;
  diamNomMap: Record<string, string>;
  pais: string | undefined;
}

/** Estado y valores resueltos de la acometida (conexión al acueducto): contador detectado en el
 *  dibujo, nombre del montante, longitudes y diámetros reales de los tramos tr1/tr2 (con fallback
 *  a los manuales cuando no están dibujados) y la presión residual mínima del país. Ej: si el
 *  dibujo trae el contador de 5/8", `contadorSel` pasa a ser ese DN sin tocar la tabla. */
export function useAcometidaParams({
  networkType,
  tramos,
  plans,
  diamTable,
  diamNomMap,
  pais,
}: UseAcometidaParamsInput) {
  const [acoContIx, setAcoContIx] = useState(2);
  const contIxDeps = networkType === 'af' ? String(plans?.length ?? 0) + '|' + networkType : '';
  const detectedContIx = useMemo(() => {
    if (networkType !== 'af') return null;
    const found = findContadorBajante(plans, networkType);
    if (!found?.bajante.dNominal) return null;
    const dNom = found.bajante.dNominal.replace('½', '1/2').replace('¾', '3/4');
    const idx = CONTADORES_CAT.findIndex((c) => `${c.dn}"` === dNom);
    return idx === -1 ? null : idx;
  }, [plans, networkType]);
  const [previousContIxDeps, setPreviousContIxDeps] = useState(contIxDeps);
  if (contIxDeps !== previousContIxDeps) {
    setPreviousContIxDeps(contIxDeps);
    if (detectedContIx !== null) setAcoContIx(detectedContIx);
  }
  const [acoMonName, setAcoMonName] = useState('Mon');
  const acoContMonDiam = 1.25;
  const [acoL1, setAcoL1] = useState({ h: 10.0, v: 0.0, le: 0.47 });
  const [acoL2, setAcoL2] = useState({ h: 7.54, v: 0.0, le: 0.0 });
  const [acoPini, setAcoPini] = useState(20.0);
  const [acoLeMed, setAcoLeMed] = useState(0);
  const [acoHfMax, setAcoHfMax] = useState(5.0);
  // Presión residual mínima exigida al final de la acometida (montante): la del aparato más
  // desfavorable del país (pMinAparato) — editable por el usuario.
  const [acoPResMin, setAcoPResMin] = useState(() => perfilDe(pais).af.pMinAparato);
  // Al cambiar de país se retoma el mínimo normativo (no se pisan ediciones manuales del mismo país).
  const paisVisto = useRef(pais);
  useEffect(() => {
    if (paisVisto.current !== pais) {
      paisVisto.current = pais;
      setAcoPResMin(perfilDe(pais).af.pMinAparato);
    }
  }, [pais]);

  const handleContDiamChange = useCallback(
    (dNom: string) => {
      writeContadorDiamToDrawing(dNom, plans, networkType);
    },
    [plans, networkType],
  );

  // Tramos reales dibujados (tr1 red→contador, tr2 contador→montante) con fallback a
  // manuales; antes en useAcometidaParams de un solo uso — inline aquí (ponytail).
  const tr1 = useMemo(
    () => (isAf(networkType) ? (tramos.find((t) => isAC1(t)) ?? null) : null),
    [tramos, networkType],
  );
  const tr2 = useMemo(
    () => (isAf(networkType) ? (tramos.find((t) => isAC2(t)) ?? null) : null),
    [tramos, networkType],
  );
  const resolvedMonName = useMemo(() => {
    if (tr2) {
      const iniStr = typeof tr2.ini === 'string' ? tr2.ini : '';
      const finStr = typeof tr2.fin === 'string' ? tr2.fin : '';
      if (isContador(iniStr)) return finStr || acoMonName;
      if (isContador(finStr)) return iniStr || acoMonName;
      return iniStr || finStr || acoMonName;
    }
    return acoMonName;
  }, [tr2, acoMonName]);
  const resolvedContMonDiam = useMemo(() => {
    if (tr2) {
      const ownKey = tr2._key || tr2.id;
      if (diamNomMap[ownKey]) return diamNomMap[ownKey];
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
  }, [tr2, diamNomMap, acoContMonDiam, diamTable]);
  const resolvedRedContDiam = resolvedContMonDiam;
  const resolvedL1 = useMemo(() => {
    if (tr1) {
      const opt = resolvedRedContDiam
        ? diamTable.find((d) => d.nominal === resolvedRedContDiam)
        : null;
      const realPulg = opt ? opt.pulg : tr1.diamDisPulg || 0;
      const cHW = matHazenC(tr1.material || '') ?? 150;
      const le = calcLeAcces(tr1.accesorios ?? {}, realPulg, cHW);
      return { h: tr1.totalL || tr1.Lh || 0, v: 0.0, le };
    }
    return acoL1;
  }, [tr1, acoL1, resolvedRedContDiam, diamTable]);
  const resolvedL2 = useMemo(() => {
    if (tr2) {
      const opt = resolvedContMonDiam
        ? diamTable.find((d) => d.nominal === resolvedContMonDiam)
        : null;
      const realPulg = opt ? opt.pulg : tr2.diamDisPulg || 0;
      const cHW = matHazenC(tr2.material || '') ?? 150;
      const le = calcLeAcces(tr2.accesorios ?? {}, realPulg, cHW);
      return { h: tr2.totalL || tr2.Lh || 0, v: 0.0, le };
    }
    return acoL2;
  }, [tr2, acoL2, resolvedContMonDiam, diamTable]);
  const isTr1Drawn = !!tr1;
  const isTr2Drawn = !!tr2;

  const contadorSel = CONTADORES_CAT[acoContIx] || CONTADORES_CAT[0];

  return {
    acoContIx,
    setAcoContIx,
    resolvedMonName,
    setAcoMonName,
    resolvedRedContDiam,
    resolvedContMonDiam,
    resolvedL1,
    setAcoL1,
    resolvedL2,
    setAcoL2,
    acoPini,
    setAcoPini,
    acoLeMed,
    setAcoLeMed,
    acoHfMax,
    setAcoHfMax,
    acoPResMin,
    setAcoPResMin,
    contadorSel,
    tr1,
    tr2,
    isTr1Drawn,
    isTr2Drawn,
    handleContDiamChange,
  };
}
