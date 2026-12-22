/** Tablas y estado del Informe: compone por red activa los hooks de tablas (san (Sanitaria), ll (Lluvias), af (Agua Fría), ac (Agua Caliente), gas (Gas), bom (Bomba), ep (Equipo de Presión)) más resumen y cumplimiento global; una red inactiva no aporta tablas.
 * Ej: allOk = true solo si toda red activa pasó sus chequeos. */
import { useMemo } from 'react';
import { useSanTables } from './useSanTables.ts';
import { useLlTables } from './useLlTables.ts';
import { useAfTables } from './useAfTables.ts';
import { useAcTables } from './useAcTables.ts';
import { useRciInforme } from './useRCIReport.ts';
import { pisoLbl } from '../../constants';
import { useRainwater } from '../../context/RainwaterContext.tsx';
import { perfilDe } from '../../constants/countryStandards';
import { checksDelProyecto, gateNormativo } from '../../lib/normative/reportGate.ts';
import type { EntradaRegla } from '../../lib/normative/evaluate.ts';
import { epAlertas } from '../../utils/equipmentRows.ts';
import {
  useSanCumple,
  useLlCumple,
  usePresionAfAc,
  useGasInforme,
  useEquiposInforme,
  etiq,
  fallosDeTabla,
} from './reportTables/index.ts';
import { entradasSanPendiente, filaResumenSan } from './sanReportTables.ts';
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
  // Gate ÚNICO: derivado de los mismos labs que alimentan el resumen (auditoría F-4).
  // Sin verificar (materiales sin elegir): la tabla no chequea, pero no es OK. Los chips se
  // calculan UNA vez — son insumo del gate Y de la lista del resumen (antes vivían 2 veces).
  // Sin calcular ≠ OK: una red activa sin elementos calculados bloquea la descarga igual que
  // un fallo (mismos umbrales que producen '◌ Sin calcular' en las filas del resumen).
  const allOk =
    hasCheckedNet &&
    (!hasSan || conDatosSan.length > 0) &&
    fallosSanLabs.length === 0 &&
    // Términos de lluvias TODOS bajo hasLl: bajantesLl/canalesLl vienen del espejo del
    // RainwaterContext (persiste en localStorage aunque el proyecto no tenga la red activa)
    // — sin el gate, datos stale de otra red bloqueaban la descarga con todas las filas
    // visibles en verde (reporte: "redes ok pero no deja descargar").
    (!hasLl || conDatosLl.length + bajantesLl.length + (canalesLl?.length ?? 0) > 0) &&
    (!hasLl || fallosLl.length === 0) &&
    (!hasLl || fallosBajLl.length === 0) &&
    (!hasLl || fallosCanalLl.length === 0) &&
    (!hasLl || !canalSinVerificarHay) &&
    (!hasLl || !bajSinVerificarHay) &&
    (!hasAf || okAF) &&
    acometidaOk &&
    (!hasAc || okAC) &&
    (!hasGas || fallosGas.length === 0) &&
    (!hasEp || (epAlertas() ?? []).length === 0) &&
    (!hasBom || alertasBomba === null || alertasBomba.length === 0) &&
    // RCI: sin datos guardados no bloquea (paralelo a gas con 0 filas); con datos, alguna
    // verificación NO CUMPLE sí bloquea la descarga.
    !avisoRci &&
    (!hasRci || rciInf === null || rciInf.fallos.length === 0) &&
    normGate.ok;

  const items = useMemo<[string, string, string[]?][]>(() => {
    const rows: [string, string, string[]?][] = [
      ['PROYECTO', proy.nombre],
      ['DIRECCIÓN', proy.dir || '—'],
      ['USO', proy.uso],
      ['REDES', redesActivas.map((r) => r.lbl).join(' · ')],
      [
        'NORMATIVA',
        normGate.label,
        normGate.ok && normGate.sinCobertura.length === 0
          ? []
          : [
              ...normGate.incumplimientos,
              ...normGate.revisiones,
              ...normGate.pendientes,
              ...normGate.sinCobertura,
            ],
      ],
      [
        'NIVELES',
        pisos
          .toSorted((a, b) => a.n - b.n)
          .map((p) => pisoLbl(p.n))
          .join(' · '),
      ],
    ];
    const labs = (fs: { id: unknown; piso?: number }[]) => fs.map((t) => etiq(t.id, t.piso));
    const fallosLlLabs2 = [
      ...fallosLl.map((t) => etiq(t.id, t.piso)),
      ...fallosBajLl.map((b) =>
        etiq(b.bajante || b.id, pisoDeBajLl.get(String(b.bajante || b.id))),
      ),
      ...fallosCanalLl,
      ...fallosDeTabla(llBajTable),
      ...fallosCanalSinVerificar,
      ...fallosBajSinVerificar,
    ];
    const estadoLl = fallosLlLabs2.length
      ? '✗ Revisar'
      : conDatosLl.length === 0 && bajantesLl.length === 0 && (canalesLl?.length ?? 0) === 0
        ? '◌ Sin calcular'
        : '✓ OK';
    const fallosDe = (ok: boolean, labs2: string[]): string[] => (ok ? [] : labs2);
    if (hasSan) rows.push(filaResumenSan({ fallosSanLabs, hayConDatos: conDatosSan.length > 0 }));
    if (hasLl)
      rows.push(['AGUAS LLUVIAS', estadoLl, estadoLl === '✗ Revisar' ? fallosLlLabs2 : []]);
    const sinVerificarLabs = (ts: typeof tramosAfJ) =>
      ts.map((t) => `${etiq(t.id, t.piso)} (sin verificar)`);
    const fallosAfLabs = [
      ...labs(fallosAf),
      ...sinVerificarLabs(sinVerificarAf),
      ...(acometidaOk ? [] : ['ACOMETIDA']),
    ];
    if (hasAf)
      rows.push([
        'AGUA FRÍA',
        tramosAfJ.length === 0 ? '◌ Sin calcular' : okAF && acometidaOk ? '✓ OK' : '✗ Revisar',
        fallosDe(okAF && acometidaOk, fallosAfLabs),
      ]);
    const fallosAcLabs = [...labs(fallosAc), ...sinVerificarLabs(sinVerificarAc)];
    if (hasAc)
      rows.push([
        'AGUA CALIENTE',
        tramosAcJ.length === 0 ? '◌ Sin calcular' : okAC ? '✓ OK' : '✗ Revisar',
        fallosDe(okAC, fallosAcLabs),
      ]);
    if (hasGas)
      rows.push([
        'GAS',
        (gasRowsCalc ?? []).length === 0
          ? '◌ Sin calcular'
          : fallosGas.length === 0
            ? '✓ OK'
            : '✗ Revisar',
        fallosGas.map((r) => etiq(r.id, r.piso)),
      ]);
    if (hasEp) {
      const alertasEp = epAlertas();
      rows.push([
        'EQUIPO PRESIÓN',
        alertasEp === null ? '◌ Sin calcular' : alertasEp.length === 0 ? '✓ OK' : '✗ Revisar',
        alertasEp ?? [],
      ]);
    }
    if (hasBom)
      rows.push([
        'BOMBA AR',
        alertasBomba === null ? '◌ Sin calcular' : alertasBomba.length === 0 ? '✓ OK' : '✗ Revisar',
        alertasBomba ?? [],
      ]);
    if (hasRci)
      rows.push([
        'CONTRA INCENDIO',
        avisoRci
          ? avisoRci
          : rciInf === null
            ? '◌ Sin calcular'
            : rciInf.fallos.length === 0
              ? '✓ OK'
              : '✗ Revisar',
        rciInf?.fallos ?? [],
      ]);
    return rows;
  }, [
    proy,
    redesActivas,
    normGate,
    pisos,
    okAF,
    okAC,
    hasSan,
    hasLl,
    hasAf,
    hasAc,
    hasGas,
    hasEp,
    fallosSanLabs,
    fallosLl,
    fallosAf,
    fallosAc,
    fallosBajLl,
    fallosCanalLl,
    fallosCanalSinVerificar,
    fallosBajSinVerificar,
    fallosGas,
    pisoDeBajLl,
    tramosAfJ,
    tramosAcJ,
    llBajTable,
    conDatosSan.length,
    conDatosLl.length,
    bajantesLl,
    canalesLl,
    gasRowsCalc,
    acometidaOk,
    hasBom,
    alertasBomba,
    hasRci,
    avisoRci,
    rciInf,
    sinVerificarAf,
    sinVerificarAc,
  ]);
  const estadoLabel = !hasCheckedNet
    ? '—'
    : !normGate.ok
      ? normGate.label
      : allOk
        ? normGate.sinCobertura.length
          ? '◌ Descarga disponible; revisar cobertura local'
          : '✓ Listo para descargar'
        : '✗ Revisar redes con errores';
  const estadoColor = !hasCheckedNet
    ? 'var(--txt3)'
    : !normGate.ok
      ? normGate.color
      : allOk
        ? normGate.sinCobertura.length
          ? 'var(--warn)'
          : 'var(--ok)'
        : 'var(--err)';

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
