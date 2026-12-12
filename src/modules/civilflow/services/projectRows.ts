import type { Piso, PlanMeta } from '../lib/shared/projectTypes.ts';
import type { Proyecto, MaterialItem, ProfItem, CritItem } from '../context/ProjectContext.tsx';

/** Formas de fila de la BD y su traducción a los tipos de la app (proyecto, pisos,
 *  materiales, criterios, metadatos de planos). Compartidas por la lectura y la escritura
 *  para que ambas direcciones usen la MISMA tabla de campos. */

export interface ProyectoCoreData {
  pisos: Piso[];
  proy: Proyecto;
  mats: Record<string, MaterialItem[]>;
  profs: ProfItem[];
  crits: CritItem[];
}

export interface ProyectoDataRow extends Partial<ProyectoCoreData> {
  plans_meta?: PlanMeta[];
  redesActivas?: string[];
  /** Nombre de la fila cf_proyectos (fuente de verdad del rename). Puede diferir del nombre
   *  guardado en la ficha general; al reabrir manda este si no está vacío. */
  nombreProyecto?: string;
}

// Formas de fila devueltas por el RPC get_proyecto_data(proyecto_id) — lee en una sola
// ida y vuelta proyecto_general + pisos + materiales + profundidades + criterios + planos
// meta, en lugar de 6 consultas secuenciales separadas. Ver
// supabase/migrations/20260730000001_civilflow_schema.sql.
export interface ProyectoGeneralRow {
  nombre?: string;
  dir?: string;
  ciudad?: string;
  pais?: string;
  pais_codigo?: string | null;
  normative_evidence?: Proyecto['evidenciaNormativa'];
  uso?: string;
  empresa?: string;
  p_red?: string;
  dot?: string;
  mat_af?: string;
  mat_ac?: string;
  mat_rci?: string;
  mat_san?: string;
  mat_ll?: string;
  mat_ven?: string;
  mat_gas?: string;
  altitud?: string;
  p_atm?: string;
  pobl_fija?: number;
  pobl_flot?: number;
  area_piscina?: number;
  area_verdes?: number;
  c_escorrentia?: number;
  pendiente_san?: number;
  redes_activas?: string[] | null;
  af_alimentacion?: string | null;
  tanque_npt?: string | null;
}
export interface PisoRow {
  id: number;
  n: number;
  npt: number | null;
  ok: boolean;
  tipo: string;
  h: number | null;
}
export interface ProfundidadRow {
  client_id: string;
  red: string;
  col?: string;
  prof?: number;
  norma?: string;
  nota?: string;
}
export interface CriterioRow {
  client_id: string;
  red: string;
  param?: string;
  val?: string;
  uni?: string;
  norma?: string;
  art?: string;
  cumple?: string;
  nota?: string;
}
export interface PlanoMetaRow {
  id: number;
  name: string;
  nivel: number | null;
  scale: number;
  status: string;
  origen_x_px?: number | null;
  origen_y_px?: number | null;
  factor_x?: number | null;
  factor_y?: number | null;
  cal_global?: boolean | null;
  defined_scale?: number | null;
}
export interface GetProyectoDataResult {
  /** Nombre autoritativo de cf_proyectos (ronda 3). Solo en backends nuevos: en uno
   *  antiguo la clave no existe y el cliente conserva la consulta separada. */
  proyecto_nombre?: string | null;
  proyecto_general: ProyectoGeneralRow | null;
  pisos: PisoRow[];
  materiales: Record<string, MaterialItem[]>;
  profundidades: ProfundidadRow[];
  criterios: CriterioRow[];
  planos_meta: PlanoMetaRow[];
}

// Campos proyecto_general ↔ Proyecto: [clave en la fila BD, clave en Proyecto]. 15 comparten
// nombre; 8 cambian de caso (pobl_fija↔poblFija...). Una sola tabla genera AMBAS direcciones,
// así las 23 columnas viajan siempre en el mismo orden y ninguna queda desalineada.
export const CAMPOS_GENERAL: Array<[keyof ProyectoGeneralRow, keyof Proyecto]> = [
  ['nombre', 'nombre'],
  ['dir', 'dir'],
  ['ciudad', 'ciudad'],
  ['pais', 'pais'],
  ['pais_codigo', 'paisCodigo'],
  ['normative_evidence', 'evidenciaNormativa'],
  ['uso', 'uso'],
  ['empresa', 'empresa'],
  ['p_red', 'p_red'],
  ['dot', 'dot'],
  ['mat_af', 'mat_af'],
  ['mat_ac', 'mat_ac'],
  ['mat_rci', 'mat_rci'],
  ['mat_san', 'mat_san'],
  ['mat_ll', 'mat_ll'],
  ['mat_ven', 'mat_ven'],
  ['mat_gas', 'mat_gas'],
  ['altitud', 'altitud'],
  ['p_atm', 'p_atm'],
  ['pobl_fija', 'poblFija'],
  ['pobl_flot', 'poblFlot'],
  ['area_piscina', 'areaPiscina'],
  ['area_verdes', 'areaVerdes'],
  ['c_escorrentia', 'C_escorrentia'],
  ['pendiente_san', 'pendienteSan'],
];

export function proyectoGeneralRowToProy(row: ProyectoGeneralRow): Partial<Proyecto> {
  const proy: Partial<Proyecto> = {};
  for (const [rowKey, proyKey] of CAMPOS_GENERAL)
    (proy as Record<string, unknown>)[proyKey] = row[rowKey];
  return proy;
}

export function proyToProyectoGeneralRow(proy: Proyecto) {
  const row: Record<string, unknown> = {};
  for (const [rowKey, proyKey] of CAMPOS_GENERAL) row[rowKey] = proy[proyKey];
  return row;
}

/** Fila `planos_meta` de BD → PlanMeta de la app: origen solo si vienen ambas coordenadas px; factor/calibración caen a `null` si faltan.
 *  Ej: fila con `origen_x_px: 10, origen_y_px: 20` → `origen: { x_px: 10, y_px: 20 }`; sin origen → `null`. */
export function planoMetaRowToPlanMeta(row: PlanoMetaRow): PlanMeta {
  return {
    id: row.id,
    name: row.name,
    nivel: row.nivel,
    scale: row.scale,
    status: row.status,
    origen:
      row.origen_x_px != null && row.origen_y_px != null
        ? { x_px: row.origen_x_px, y_px: row.origen_y_px }
        : null,
    factorX: row.factor_x ?? null,
    factorY: row.factor_y ?? null,
    calGlobal: row.cal_global ?? null,
    definedScale: row.defined_scale ?? null,
  };
}
