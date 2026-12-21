/** Diseño de af (Agua Fría)/ac (Agua Caliente): acometida (conexión al acueducto), parámetros
 *  y tabla de diseño por tramo. Ej: editar la presión de acometida recalcula la tabla completa.
 *  El estado/cálculo vive en hooks de waterNetworkDesign/ y las dos secciones (tabla y
 *  acometida) en componentes propios — aquí queda solo el cableado. */
import { descripcionDemanda } from '../utils/waterDemand/demandLive.ts';
import React, { useState, useMemo } from 'react';
import { useTramos } from '../context/TramosContext.tsx';
import { useProyecto } from '../context/ProjectContext.tsx';
import { usePlans } from '../context/PlansContext.tsx';
import { useApparatus } from '../context/ApparatusContext.tsx';
import { AF_UC_IDS, AC_UC_IDS } from '../constants';
import { compareTramosPisoDesc } from '../utils/componentHelpers.tsx';
import { isAf, isAC1 } from '../utils/waterNetworkRows.ts';
import { fracAscii } from '../utils/formatUtils.ts';
import { resolvePressures } from '../utils/waterRows/pressures.ts';
import { useWaterNetworkGraph } from './waterNetworkDesign/useWaterNetworkGraph.ts';
import { useAparatosPropagation } from './waterNetworkDesign/useAparatosPropagation.ts';
import { useTramoLoads } from './waterNetworkDesign/useTramoLoads.ts';
import { useDiameterEdits } from './waterNetworkDesign/useDiameterEdits.ts';
import { useAcometidaParams } from './waterNetworkDesign/useAcometidaParams.ts';
import { useAcometidaCalc } from './waterNetworkDesign/useAcometidaCalc.ts';
import { useTramoChequeos } from './waterNetworkDesign/useTramoChequeos.ts';
import { DesignTableSection } from './waterNetworkDesign/designTableSection.tsx';
import { AcometidaSection } from './waterNetworkDesign/acometidaSection.tsx';

interface WaterNetworkDesignProps {
  networkType: 'af' | 'ac';
  diamTable: Array<{ pulg: number; nominal: string; label?: string; dInt: number }>;
  lookupFn: (pulg: number) => number;
  showOnlyAcometida?: boolean;
  hideAcometida?: boolean;
}

function WaterNetworkDesign({
  networkType,
  diamTable,
  lookupFn,
  showOnlyAcometida,
  hideAcometida,
}: WaterNetworkDesignProps) {
  const [edit, setEdit] = useState(false);
  const { tramosAf, tramosAc, updTramoAf, updTramoAc } = useTramos();
  const { proy } = useProyecto();
  const { plans } = usePlans();
  const { aps } = useApparatus();

  const tramos = isAf(networkType) ? tramosAf : tramosAc;
  const { propTick } = useAparatosPropagation(networkType);
  const updTramo = isAf(networkType) ? updTramoAf : updTramoAc;

  const ucIds = isAf(networkType) ? AF_UC_IDS : AC_UC_IDS;
  const cssClass = networkType;
  const colorVar = `var(--${networkType})`;
  const ucField = isAf(networkType) ? 'uc_af' : 'uc_ac';
  const title = isAf(networkType) ? 'agua fr\u00EDa' : 'agua caliente';
  const icon = isAf(networkType) ? 'hidraulica/RAF_Diseno.webp' : 'hidraulica/RAC_Diseno.webp';

  const DIAM_OPTS = useMemo(
    () =>
      diamTable.map((d) => ({
        pulg: d.pulg,
        nominal: d.nominal,
        label: fracAscii(d.nominal),
        dInt: d.dInt,
      })),
    [diamTable],
  );

  const {
    diamIntMap,
    diamNomMap,
    handleDiamChange,
    presIniEdit,
    presFinEdit,
    setPresIni,
    setPresFin,
  } = useDiameterEdits({ diamOpts: DIAM_OPTS, networkType, plans, updTramo });

  const { AP, conexionesDisplay, componentTotalMap, tramoParentOf, pressureRootKey, qpropMap } =
    useWaterNetworkGraph({ plans, tramos, networkType, ucIds, ucField, aps, pais: proy?.pais });

  // mergeBranches ahora se indexa directamente por el ramal que debe MOSTRAR el total combinado
  // (existing, el tronco estructural) en lugar del ramal auto-creado — así componentTotalMap ya
  // tiene el valor correcto en la key correcta sin paso de reetiquetado aparte. Se mantiene como
  // alias nombrado porque los puntos de llamada de abajo ya leen `displayTotalMap`.
  const displayTotalMap = componentTotalMap;

  const { propiaMap, ucTotal } = useTramoLoads({ tramos, AP, propTick });

  const pRed = parseFloat(proy.p_red) || 20;

  const tramosOrden = useMemo(
    () =>
      tramos
        .filter((t) => t.tipo !== 'tributario' && !t.esBajante && !isAC1(t))
        .sort(compareTramosPisoDesc),
    [tramos],
  );

  const {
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
  } = useAcometidaParams({ networkType, tramos, plans, diamTable, diamNomMap, pais: proy?.pais });

  const { Qaco, cHW1, cHW2, f1, f2, hfContador, pResidual, okPresion } = useAcometidaCalc({
    tr1,
    tr2,
    componentTotalMap,
    qpropMap,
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
    pais: proy?.pais,
  });

  // AC no tiene acometida propia — se alimenta del calentador de agua, que a su vez se alimenta
  // de AF. Leer la presión resuelta de AF en ese nodo calentador compartido (persistida abajo)
  // para que el tramo raíz de AC arranque desde ella en lugar del pRed plano de respaldo.
  const afHeaterPfin = useMemo(() => {
    if (isAf(networkType)) return null;
    const heaterTramo = tramosAf.find(
      (t) => String(t.ini || '').startsWith('CALENT') || String(t.fin || '').startsWith('CALENT'),
    );
    return heaterTramo?.pFin ?? null;
  }, [networkType, tramosAf]);

  // Propagación de presión real basada en árbol, resuelta una vez por render (recursiva, memoizada
  // sobre la marcha) en lugar de que cada tramo lea planamente la presión de acometida:
  //   1. La raíz de la red (tr2 para AF, el tramo del calentador para AC) arranca de su propia fuente.
  //   2. Un tramo que comienza en un aparato (t.ini coincide con una sigla de aparato) arranca del
  //      Pmax de ese aparato — misma regla que usa la hoja de cálculo de referencia.
  //   3. Todo lo demás hereda Pinicial del Pfinal de su tramo aguas arriba real (tramoParentOf,
  //      la versión dirigida del mismo grafo de conectividad usado para totales UD).
  //   4. Los tramos huérfanos/desconectados caen a pRed, igual que hoy.
  // Límites de velocidad del país (mm/s) — identidad estable para el memo de fila.

  const pressureByKey = useMemo(
    () =>
      resolvePressures({
        tramosOrden,
        tr2,
        qpropMap,
        Qaco,
        diamNomMap,
        diamIntMap,
        diamOpts: DIAM_OPTS,
        lookupFn,
        tramoParentOf,
        pressureRootKey,
        networkType,
        f1Pfin: f1.Pfin,
        afHeaterPfin,
        pRed,
        presIniEdit,
        presFinEdit,
      }),
    [
      tramosOrden,
      tr2,
      qpropMap,
      Qaco,
      diamNomMap,
      diamIntMap,
      DIAM_OPTS,
      lookupFn,
      tramoParentOf,
      pressureRootKey,
      networkType,
      f1.Pfin,
      afHeaterPfin,
      pRed,
      presIniEdit,
      presFinEdit,
    ],
  );

  useTramoChequeos({
    tramosOrden,
    pressureByKey,
    updTramo,
    tr2,
    componentTotalMap,
    qpropMap,
    Qaco,
    diamOpts: DIAM_OPTS,
    diamNomMap,
    diamIntMap,
    lookupFn,
    okPresion,
    networkType,
    pais: proy.pais,
    paisCodigo: proy.paisCodigo,
    pRed,
  });

  const acometidaEl = isAf(networkType) && !hideAcometida && (
    <AcometidaSection
      onTr1DiamChange={(nominal) => {
        if (tr1) handleDiamChange(tr1._key || tr1.id, nominal);
      }}
      onTr2DiamChange={(nominal) => {
        if (tr2) handleDiamChange(tr2._key || tr2.id, nominal);
      }}
      Qaco={Qaco}
      contadorSel={contadorSel}
      acoContIx={acoContIx}
      setAcoContIx={setAcoContIx}
      acoMonName={resolvedMonName}
      setAcoMonName={setAcoMonName}
      acoRedContDiam={resolvedRedContDiam || ''}
      acoContMonDiam={resolvedContMonDiam || ''}
      acoL1={resolvedL1}
      setAcoL1={setAcoL1}
      acoL2={resolvedL2}
      setAcoL2={setAcoL2}
      acoPini={acoPini}
      setAcoPini={setAcoPini}
      acoLeMed={acoLeMed}
      setAcoLeMed={setAcoLeMed}
      acoHfMax={acoHfMax}
      setAcoHfMax={setAcoHfMax}
      acoPResMin={acoPResMin}
      setAcoPResMin={setAcoPResMin}
      f1={f1}
      f2={f2}
      hfContador={hfContador}
      pResidual={pResidual}
      okPresion={okPresion}
      cHW1={cHW1}
      cHW2={cHW2}
      AF_DIAM_OPTS={DIAM_OPTS}
      isTr1Drawn={isTr1Drawn}
      isTr2Drawn={isTr2Drawn}
      onContDiamChange={handleContDiamChange}
    />
  );

  const metodo = <p className="muted">{descripcionDemanda(proy?.pais)}</p>;
  if (showOnlyAcometida) {
    return (
      <>
        {metodo}
        {acometidaEl}
      </>
    );
  }

  return (
    <>
      {metodo}
      <DesignTableSection
        title={title}
        icon={icon}
        cssClass={cssClass}
        pais={proy.pais}
        edit={edit}
        setEdit={setEdit}
        tramosOrden={tramosOrden}
        tramos={tramos}
        colorVar={colorVar}
        diamOpts={DIAM_OPTS}
        diamNomMap={diamNomMap}
        diamIntMap={diamIntMap}
        lookupFn={lookupFn}
        handleDiamChange={handleDiamChange}
        setPresIni={setPresIni}
        setPresFin={setPresFin}
        pRed={pRed}
        pressureByKey={pressureByKey}
        propiaMap={propiaMap}
        displayTotalMap={displayTotalMap}
        conexionesDisplay={conexionesDisplay}
        qpropMap={qpropMap}
        tr2={tr2}
        Qaco={Qaco}
      />

      {acometidaEl}
    </>
  );
}
export default React.memo(WaterNetworkDesign);
