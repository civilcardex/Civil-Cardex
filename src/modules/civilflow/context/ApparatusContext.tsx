import { useMemo, createContext, useContext, type ReactNode } from 'react';
import type { ApsProyectoRow } from '../services/projectApparatusService.ts';
import { useApparatusPersistence } from './useApparatusPersistence.ts';

/** Aparato sanitario de la lista UD base: id, nombre y cuántas UD (Unidades de Desague) gasta. Ej: lavamanos -> 2 UD. */
export interface UdBaseItem {
  id: string;
  nombre: string;
  ud: number;
}
/** Fila del catálogo APS (Aparatos del Proyecto): sigla, nombre, grupo, UC (Unidades de Consumo) af/ac, UD, presiones mín/máx, consumo de gas y control. Ej: inodoro con ucaf=4.2, ud=4. */
export interface ApsItem {
  id: string;
  s: string;
  n: string;
  g: string;
  ucaf: number;
  ucac: number;
  ud: number;
  pmin: number;
  pmax: number;
  qg: number;
  ctrl: string;
  _blkUd: boolean;
  /** Procedencia del valor efectivo (plan aparatos 2026-11-30): 'norma' verificado,
   *  'criterio' base CivilFlow, 'manual' editado, 'legado' resuelto del histórico.
   *  Registro interno — la UI no pinta distintivo de discrepancia. */
  procedencia?: string;
}

interface ApparatusContextValue {
  udBase: UdBaseItem[];
  aps: ApsItem[];
  setAps: React.Dispatch<React.SetStateAction<ApsItem[]>>;
}

const ApparatusContext = createContext<ApparatusContextValue | null>(null);

/** Concilia la copia del servidor con las ediciones hechas mientras cargaba: cada updater
 *  pendiente se reaplica en orden sobre la lista remota (por id, sin perder lo editado).
 *  Ej: servidor [A,B] + pendiente «A.ud = 5» → [A.ud 5, B]. */
export function conciliarAps(
  servidor: ApsItem[],
  pendientes: Array<(p: ApsItem[]) => ApsItem[]>,
): ApsItem[] {
  return pendientes.reduce((acc, fn) => fn(acc), servidor);
}

/** Entrega la lista de aparatos que usan las tablas, con COPIA POR PROYECTO (plan aparatos 2026-11-30): al montar carga cf_aparatos_proyecto del proyecto activo —no el catálogo de la cuenta— y cada edición guarda SOLO ese proyecto.
 *  La caché local va por proyecto (`aps_v5:<id>`): abrir otro del mismo dueño no muestra el snapshot anterior ni acepta respuestas cruzadas; sin proyecto activo cae al catálogo de la cuenta en lectura.
 *  Ej: proyecto legado sin copia → al PRIMER guardado se crea la copia del histórico (`procedencia: 'legado'`), no al abrir. */
export function ApparatusProvider({ children }: { children?: ReactNode }) {
  const { udBase, aps, setAps } = useApparatusPersistence(conciliarAps);

  const value = useMemo(
    () => ({
      udBase,
      aps,
      setAps,
    }),
    [udBase, aps, setAps],
  );

  return <ApparatusContext.Provider value={value}>{children}</ApparatusContext.Provider>;
}

/** Lee el catálogo de aparatos. Falla fuera del provider. */
export function useApparatus() {
  const ctx = useContext(ApparatusContext);
  if (!ctx) throw new Error('useApparatus must be used within ApparatusProvider');
  return ctx;
}

/** Tipo de fila con procedencia, para servicios y pruebas. */
export type { ApsProyectoRow };
