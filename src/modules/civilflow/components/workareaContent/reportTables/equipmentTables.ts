/** Tablas del Informe para bom (Bomba) y ep (Equipo de Presion): se reconstruyen en fresco
 *  al descargar, sin depender de haber visitado cada pantalla ni de useMemo obsoleto.
 *  Ej: buildEpTables() → computeEpTables(pais): secciones de la memoria de cálculo del HTML V24. */
import { useCallback, useMemo } from 'react';
import type { MemoriaTable } from '../../../utils/exportReportFinal.ts';
import { computeBombaTables, computeEpTables, bombaAlertas } from '../../../utils/equipmentRows.ts';
import type { useWorkAreaState } from '../../useWorkAreaState.ts';

type WorkAreaState = ReturnType<typeof useWorkAreaState>;

/** Builders de tablas bom/ep + alertas de bomba para el resumen. */
export function useEquiposInforme(args: {
  hasBom: boolean;
  hasEp: boolean;
  pais: WorkAreaState['proy']['pais'];
}) {
  const { hasBom, hasEp, pais } = args;
  // Bomba AR: hoy sin filas cumple/no cumple — gate por presencia de memoria calculada.
  const alertasBomba = useMemo(() => (hasBom ? bombaAlertas() : null), [hasBom]);
  const buildBombaTables = (): MemoriaTable[] => (hasBom ? computeBombaTables() : []);
  const buildEpTables = useCallback(
    (): MemoriaTable[] => (hasEp ? computeEpTables(pais) : []),
    [hasEp, pais],
  );
  return { alertasBomba, buildBombaTables, buildEpTables };
}
