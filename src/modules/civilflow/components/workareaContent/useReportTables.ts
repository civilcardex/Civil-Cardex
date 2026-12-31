/** Tablas y estado del Informe: compone por red activa los hooks de tablas (san (Sanitaria), ll (Lluvias), af (Agua Fría), ac (Agua Caliente), gas (Gas), bom (Bomba), ep (Equipo de Presión)) más resumen y cumplimiento global; una red inactiva no aporta tablas.
 * Ej: allOk = true solo si toda red activa pasó sus chequeos. */
import { useSanTables } from './useSanTables.ts';
import { useLlTables } from './useLlTables.ts';
import { useAfTables } from './useAfTables.ts';
import { useAcTables } from './useAcTables.ts';
import { useRciInforme } from './useRCIReport.ts';
import { useRainwater } from '../../context/RainwaterContext.tsx';
import { perfilDe } from '../../constants/countryStandards';
import { checksDelProyecto, gateNormativo } from '../../lib/normative/reportGate.ts';
import type { EntradaRegla } from '../../lib/normative/evaluate.ts';
import { epAlertas, epAvisos } from '../../utils/equipmentRows.ts';
import {
  useSanCumple,
  useLlCumple,
  usePresionAfAc,
  useGasInforme,
  useEquiposInforme,
} from './reportTables/index.ts';
import { entradasSanPendiente } from './sanReportTables.ts';
import { estadoDescarga, evaluarElegibilidadDescarga } from './reportEligibility.ts';
import { construirItemsResumen } from './reportSummary.ts';
import type { useWorkAreaState } from '../useWorkAreaState.ts';

type WorkAreaState = ReturnType<typeof useWorkAreaState>;

/** Compone las tablas del Informe delegando cada red a su hook (useSanTables/useLlTables/useAfTables/useAcTables…) y calculando ítems de resumen y estado por red; las redes sin activar se omiten por completo. */
export function useInfTablas(state: WorkAreaState) {
  const {
    proy,
    redesActivas,
    pisos,
    plans,
    confirmedPlanos,
    tramosSan,
    tramosLl,
    tramosAf,
    tramosAc,
    aps,
    udBase,
  } = state;
  const { bajantesLl, canalesLl, conRecolectora } = useRainwater();
  const hasSan = redesActivas.some((r) => r.id === 'san');
  const hasLl = redesActivas.some((r) => r.id === 'll');
  const hasAf = redesActivas.some((r) => r.id === 'af');
  const hasAc = redesActivas.some((r) => r.id === 'ac');
  const hasGas = redesActivas.some((r) => r.id === 'gas');
  const hasBom = redesActivas.some((r) => r.id === 'bom');
  const hasEp = redesActivas.some((r) => r.id === 'ep');
  const hasRci = redesActivas.some((r) => r.id === 'rci');
  // Rangos por país (normasPais) — identificación del proyecto.
  const perfil = perfilDe(proy.pais);

  const f2 = (n: number) => (n > 0 ? n.toFixed(2) : '—');

  // ── SAN ──
  // Las tablas de cada red viven en su propio hook (useSanTables/useLlTables/useAfTables/
  // useAcTables): este hook las compone con las de gas y la lista final.
  const san = useSanTables({
    pisos,
    plans,
    tramosSan,
    aps,
    udBase,
    hasSan,
    hasLl,
    hasAf,
    pais: proy.pais,
    hasAc,
  });
  const {
    sanMergedBase,
    ucSanTable,
    bajVentSanTable,
    sanAccTable,
    tuberiasSanTable,
    tuberiasLlTable,
    tuberiasAfTable,
    tuberiasAcTable,
    sanRowsCalc,
    sanTable,
  } = san;
  const ll = useLlTables({
    plans,
    tramosLl,
    bajantesLl,
    canalesLl,
    conRecolectora,
    hasLl,
  });
  const { llRowsCalc, llTable, llBajTable, llCanalTable } = ll;
  const af = useAfTables({ proy, plans, tramosAf, aps, hasAf });
  const { buildAcometidaTables, ucAfTable, accAfTable, accAfDiamTable, afTable } = af;
  const ac = useAcTables({ proy, plans, tramosAf, tramosAc, aps, hasAc });
  const { ucAcTable, heaterTables, accAcTable, accAcDiamTable, acTable } = ac;

  // Bloque RCI del informe: estado guardado en BD + motor corrido en fresco (useRciInforme).
  const { informe: rciInf, aviso: avisoRci, guardarInf: guardarInfRci } = useRciInforme(hasRci);

  // ── Cumplimiento por red ──
  // El juicio de cada red (fallos, sin verificar, OK) vive en reportTables/: este hook los
  // ensambla en el candado de descarga (allOk) y en las filas del resumen.
  const { conDatosSan, fallosSanLabs } = useSanCumple({ sanRowsCalc, bajVentSanTable, perfil });
  const {
    conDatosLl,
    fallosLl,
    fallosBajLl,
    pisoDeBajLl,
    fallosCanalLl,
    fallosCanalSinVerificar,
    fallosBajSinVerificar,
    canalSinVerificarHay,
    bajSinVerificarHay,
  } = useLlCumple({
    llRowsCalc,
    tramosLl,
    bajantesLl,
    canalesLl,
    plans,
    pisos,
    perfil,
  });
  const {
    tramosAfJ,
    filasVelAf,
    tramosAcJ,
    okAF,
    okAC,
    fallosAf,
    fallosAc,
    sinVerificarAf,
    sinVerificarAc,
    acometidaOk,
  } = usePresionAfAc({ plans, tramosAf, tramosAc, aps, pais: proy.paisCodigo ?? proy.pais });
  const { gasRowsCalc, gasTable, fallosGas } = useGasInforme({
    hasGas,
    plans,
    pais: proy.pais,
    tipoGas: proy.tipoGas,
  });
  const { alertasBomba, buildBombaTables, buildEpTables } = useEquiposInforme({
    hasBom,
    hasEp,
    pais: proy.pais,
  });
  // Una sola lectura por render: antes epAlertas() corría dos veces (allOk y filas del resumen).
  // alertasEp (solo errores bloqueantes) gatea la descarga; avisosEp es lo que muestra el chip.
  const alertasEp = hasEp ? epAlertas() : null;
  const avisosEp = hasEp ? epAvisos() : null;

  const hasCheckedNet = hasSan || hasLl || hasAf || hasAc || hasGas || hasEp || hasBom || hasRci;
  const entradaManual = (reglaId: 'EC-RCI-VISTO' | 'PE-RCI-OBLIG'): EntradaRegla => {
    const registro = proy.evidenciaNormativa?.[reglaId];
    return {
      aplica: registro?.aplica,
      evidencia: Boolean(registro?.referencia?.trim()),
      referencia: registro?.referencia,
    };
  };
  // La cita no basta: cada regla aplicable debe tener su verificación resuelta en la tabla.
  // Las reglas aún sin entrada de proyecto quedan PENDIENTE y bloquean la memoria final.
  const entradasPresionAparato: EntradaRegla[] = tramosAfJ
    .filter((t) => t.tipo !== 'montante')
    .map((t) => ({ valor: t.pFin && t.pFin > 0 ? t.pFin : null, tramo: t._key || t.id }));
  const entradasNorma: Record<string, EntradaRegla[]> = {
    // Velocidad de AF/AC: la misma fila de diseño alimenta la regla de cada país; país del
    // proyecto decide cuál se evalúa (las demás no se consultan).
    ...Object.fromEntries(
      ['PE-AF-VMAX', 'BO-AF-VMAX', 'CO-AF-VMAX', 'CL-AF-VMAX', 'EC-AF-VMAX', 'AR-AF-VMAX'].map(
        (id) => [id, filasVelAf],
      ),
    ),
    'PE-AF-PRED': [{ valor: Number(proy.p_red) > 0 ? Number(proy.p_red) : null }],
    'PE-AF-PAPARATO': entradasPresionAparato,
    'CO-AF-PAPARATO': entradasPresionAparato,
    ...entradasSanPendiente(sanRowsCalc),
    'BO-LL-PEND': [
      ...(llRowsCalc ?? []).map((r) => ({
        valor: r.sVal > 0 ? r.sVal : null,
        tramo: r.tKey || r.id,
      })),
      ...(canalesLl ?? []).map((c) => ({
        valor: c.pendiente > 0 ? c.pendiente : null,
        tramo: c.id,
      })),
    ],
    'EC-RCI-VISTO': [entradaManual('EC-RCI-VISTO')],
    'PE-RCI-OBLIG': [entradaManual('PE-RCI-OBLIG')],
  };
  const normChecks = checksDelProyecto(
    proy.pais,
    redesActivas.map((r) => r.id),
    entradasNorma,
  );
  const normGate = gateNormativo(normChecks);
  const allOk = evaluarElegibilidadDescarga({
    hasCheckedNet,
    hasSan,
    conDatosSan,
    fallosSanLabs,
    hasLl,
    conDatosLl,
    bajantesLl,
    canalesLl,
    fallosLl,
    fallosBajLl,
    fallosCanalLl,
    canalSinVerificarHay,
    bajSinVerificarHay,
    hasAf,
    okAF,
    acometidaOk,
    hasAc,
    okAC,
    hasGas,
    fallosGas,
    hasEp,
    alertasEp,
    hasBom,
    alertasBomba,
    avisoRci,
    hasRci,
    rciInf,
    normGateOk: normGate.ok,
  });

  const items = construirItemsResumen({
    proy,
    redesActivas,
    normGate,
    pisos,
    hasSan,
    hasLl,
    hasAf,
    hasAc,
    hasGas,
    hasEp,
    hasBom,
    hasRci,
    conDatosSanLength: conDatosSan.length,
    fallosSanLabs,
    conDatosLlLength: conDatosLl.length,
    bajantesLl,
    canalesLl,
    fallosLl,
    fallosBajLl,
    pisoDeBajLl,
    fallosCanalLl,
    fallosCanalSinVerificar,
    fallosBajSinVerificar,
    llBajTable,
    tramosAfJ,
    fallosAf,
    sinVerificarAf,
    acometidaOk,
    okAF,
    tramosAcJ,
    fallosAc,
    sinVerificarAc,
    okAC,
    gasRowsCalc,
    fallosGas,
    alertasEp,
    avisosEp,
    alertasBomba,
    avisoRci,
    rciInf,
  });
  const { estadoLabel, estadoColor } = estadoDescarga({ hasCheckedNet, normGate, allOk });

  return {
    proy,
    redesActivas,
    pisos,
    tramosSan,
    tramosLl,
    tramosAf,
    tramosAc,
    plans,
    aps,
    udBase,
    confirmedPlanos,
    bajantesLl,
    canalesLl,
    conRecolectora,
    perfil,
    f2,
    sanMergedBase,
    sanRowsCalc,
    llRowsCalc,
    hasSan,
    hasLl,
    hasAf,
    hasAc,
    hasGas,
    hasBom,
    hasEp,
    hasRci,
    ucSanTable,
    bajVentSanTable,
    sanAccTable,
    tuberiasSanTable,
    tuberiasLlTable,
    tuberiasAfTable,
    tuberiasAcTable,
    sanTable,
    llTable,
    llBajTable,
    llCanalTable,
    ucAfTable,
    accAfTable,
    accAfDiamTable,
    afTable,
    buildAcometidaTables,
    ucAcTable,
    heaterTables,
    accAcTable,
    accAcDiamTable,
    acTable,
    gasTable,
    rciTable: rciInf?.tabla ?? null,
    rciZonasTable: rciInf?.tablaZonas ?? null,
    /* Memoria RCI: resumen ejecutivo + capítulos incluidos + zonas, en el orden del HTML. */
    rciTables: rciInf
      ? [
          rciInf.resumen,
          ...rciInf.capitulos.filter((c) => c.incluido).flatMap((c) => c.tables),
          ...(rciInf.tablaZonas ? [rciInf.tablaZonas] : []),
        ]
      : [],
    rciCapitulos: rciInf?.capitulos ?? [],
    rciResumen: rciInf?.resumen ?? null,
    rciIncidencias: rciInf?.incidencias ?? [],
    guardarInfRci,
    rciFirma: rciInf?.firma ?? null,
    avisoRci,
    hasCheckedNet,
    allOk,
    normChecks,
    normGate,
    items,
    estadoLabel,
    estadoColor,
    buildBombaTables,
    buildEpTables,
  };
}
