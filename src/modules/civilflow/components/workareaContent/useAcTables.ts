/** Tablas de memoria técnica para la red ac (Agua Caliente): UC (Unidades de Consumo), selección de calentadores y accesorios por ramal. Ej: con 2 duchas arma la tabla "Diseño de red agua caliente" con caudal y diámetro por tramo. */
import { descripcionDemanda } from '../../utils/waterDemand/demandLive.ts';
import { useMemo } from 'react';
import { tablaDisenoRed } from './tablaDisenoRed.ts';
import type { MemoriaTable } from '../../utils/exportReportFinal.ts';
import type { useWorkAreaState } from '../useWorkAreaState.ts';
import { computeUcTable } from '../../utils/ucRows.ts';
import { computeAccesoriosTableLarga } from '../../utils/sanFittingsRows.ts';
import { computeAccesoriosPorRamalTable } from '../../utils/fittingsByRamalRows.ts';
import { computeWaterNetworkRows } from '../../utils/waterNetworkRows.ts';
import { computeHeaterSelectionTables } from '../../utils/heaterSelectionRows.ts';
import { DIAMETROS_AC } from '../../constants/hydraulicsData.ts';
import { lookupInternoAC } from '../../utils/fittingsUtils.ts';
import { pisoCorto } from '../../constants';

type WorkAreaState = ReturnType<typeof useWorkAreaState>;

/** Tablas de la red AC (agua caliente): UC, calentadores y accesorios. */
export function useAcTables(args: {
  proy: WorkAreaState['proy'];
  plans: WorkAreaState['plans'];
  tramosAf: WorkAreaState['tramosAf'];
  tramosAc: WorkAreaState['tramosAc'];
  aps: WorkAreaState['aps'];
  hasAc: boolean;
}) {
  const { proy, plans, tramosAf, tramosAc, aps, hasAc } = args;
  const ucAcTable = useMemo<MemoriaTable | null>(() => {
    if (!hasAc) return null;
    return computeUcTable('ac', tramosAc, aps);
  }, [hasAc, tramosAc, aps]);

  const heaterTables = useMemo<MemoriaTable[]>(() => {
    if (!hasAc) return [];
    return computeHeaterSelectionTables(tramosAc, plans, proy.pais, aps);
  }, [hasAc, tramosAc, plans, proy.pais, aps]);

  const accAcTable = useMemo<MemoriaTable | null>(() => {
    if (!hasAc) return null;
    return computeAccesoriosPorRamalTable(tramosAc, 'Accesorios por ramal — agua caliente');
  }, [hasAc, tramosAc]);

  const accAcDiamTable = useMemo<MemoriaTable | null>(() => {
    if (!hasAc) return null;
    return computeAccesoriosTableLarga('ac', tramosAc, plans);
  }, [hasAc, tramosAc, plans]);

  const acTable = useMemo<MemoriaTable | null>(() => {
    if (!hasAc) return null;
    const rows = computeWaterNetworkRows(
      'ac',
      tramosAc,
      tramosAf,
      plans,
      proy.p_red,
      DIAMETROS_AC,
      lookupInternoAC as (pulg: number) => number,
      proy.pais,
      aps,
    );
    return tablaDisenoRed(
      rows,
      `Diseño de red agua caliente — ${descripcionDemanda(proy.pais)}`,
      (p) => pisoCorto(Number(p)),
    );
  }, [hasAc, tramosAc, tramosAf, plans, proy.p_red, proy.pais, aps]);

  // ── GAS (calculado en fresco desde los datos de dibujo/accesorios persistidos — sin depender de haber visitado esa pantalla) ──
  /** Filas del diseño de gas (Gas) (compartidas: tabla + resumen por red). */
  return {
    ucAcTable,
    heaterTables,
    accAcTable,
    accAcDiamTable,
    acTable,
  };
}
