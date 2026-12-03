import { supabase } from '../../../lib/supabase';
import {} from './storageService.ts';
import { emitErrorGuardado } from '../../../utils/saveEvents.ts';
import { devError } from '../../../utils/devError.ts';
import { CF_TABLES } from '../constants/tableNames.ts';
import { normalizarMatsRci } from '../constants/engineeringDataMaterials.ts';
import type { Piso } from '../lib/shared/projectTypes.ts';
import type { Proyecto, MaterialItem, ProfItem, CritItem } from '../context/ProjectContext.tsx';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
import type { GasDatosGenerales } from '../utils/gasRows.ts';
import type { RciState } from '../lib/rci/index.ts';
import type { PaisCodigo } from '../constants/jurisdiction.ts';

/** Lectura/escritura del dataset core del proyecto en la BD (proyecto_general, pisos, materiales, profundidades, criterios, metadatos de planos y datos de gas) — una sola puerta para los RPCs (funciones seguras del servidor) de contenido. */

export type { GasDatosGenerales } from '../utils/gasRows.ts';

interface ProyectoCoreData {
  pisos: Piso[];
  proy: Proyecto;
  mats: Record<string, MaterialItem[]>;
  profs: ProfItem[];
  crits: CritItem[];
}

interface ProyectoDataRow extends Partial<ProyectoCoreData> {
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
interface ProyectoGeneralRow {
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
interface PisoRow {
  id: number;
  n: number;
  npt: number | null;
  ok: boolean;
  tipo: string;
  h: number | null;
}
interface ProfundidadRow {
  client_id: string;
  red: string;
  col?: string;
  prof?: number;
  norma?: string;
  nota?: string;
}
interface CriterioRow {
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
interface PlanoMetaRow {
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
interface GetProyectoDataResult {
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
const CAMPOS_GENERAL: Array<[keyof ProyectoGeneralRow, keyof Proyecto]> = [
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

function proyectoGeneralRowToProy(row: ProyectoGeneralRow): Partial<Proyecto> {
  const proy: Partial<Proyecto> = {};
  for (const [rowKey, proyKey] of CAMPOS_GENERAL)
    (proy as Record<string, unknown>)[proyKey] = row[rowKey];
  return proy;
}

function proyToProyectoGeneralRow(proy: Proyecto) {
  const row: Record<string, unknown> = {};
  for (const [rowKey, proyKey] of CAMPOS_GENERAL) row[rowKey] = proy[proyKey];
  return row;
}

function planoMetaRowToPlanMeta(row: PlanoMetaRow): PlanMeta {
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

/**
 * Esqueleto común de los guardados RPC (Remote Procedure Call, funciones seguras en la BD):
 * exige sesión (emite 'sin-sesion' si no hay), corre la escritura, emite el error etiquetado
 * y convierte la excepción en false.
 * Ej: conSesion('save-gas', () => supabase.rpc('save_gas_datos', {...})) → true solo si la
 * RPC volvió sin error.
 * @param etiqueta etiqueta corta para el canal de alertas (ej. 'save-core').
 * @param fn la escritura; se ejecuta solo con sesión activa.
 * @returns true si la RPC terminó sin error; false sin sesión, con error o con excepción.
 */
async function conSesion(
  etiqueta: string,
  // PromiseLike: el builder de Postgrest es thenable pero no Promise nativa.
  fn: () => PromiseLike<{ error: { message: string } | null }>,
): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      emitErrorGuardado('sin-sesion', 'proyectoDataService: sin sesión, respaldo no guardado.');
      return false;
    }
    const { error } = await fn();
    if (error) {
      emitErrorGuardado(etiqueta, error.message);
      return false;
    }
    return true;
  } catch (e) {
    devError(`proyectoDataService ${etiqueta} exception:`, e);
    return false;
  }
}

/** Guarda juntos país y código, incluso antes de crear pisos. Ej: CO→PE deja ambos en Perú. */
export async function saveProjectCountry(proyectoId: string, codigo: PaisCodigo): Promise<boolean> {
  return conSesion('save-country', () =>
    supabase.rpc('cf_set_project_country', {
      p_proyecto_id: proyectoId,
      p_pais_codigo: codigo,
    }),
  );
}

/** Registra una referencia profesional para una revisión manual. Ej: expediente RCI-42 de Quito. */
export async function saveNormativeEvidence(
  proyectoId: string,
  reglaId: 'EC-RCI-VISTO' | 'PE-RCI-OBLIG',
  aplica: boolean,
  referencia: string,
): Promise<boolean> {
  return conSesion('save-normative-evidence', () =>
    supabase.rpc('cf_set_normative_evidence', {
      p_proyecto_id: proyectoId,
      p_regla_id: reglaId,
      p_aplica: aplica,
      p_referencia: referencia,
    }),
  );
}

/**
 * Reemplaza las filas de pisos/proyecto_general/materiales/profundidades/criterios de un
 * proyecto con el snapshot dado, vía RPC seguro en la BD (borra e inserta por tabla en una
 * transacción atómica). Ver supabase/migrations/20260813000002_rls_security_definer_writes.sql.
 * @returns true si el guardado terminó sin error.
 */
export async function saveProyectoCoreData(
  proyectoId: string,
  core: ProyectoCoreData,
): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      emitErrorGuardado('sin-sesion', 'proyectoDataService: sin sesión, respaldo no guardado.');
      return false;
    }

    const { error } = await supabase.rpc('save_proyecto_core', {
      p_proyecto_id: proyectoId,
      p_data: {
        proyecto_general: proyToProyectoGeneralRow(core.proy),
        pisos: core.pisos.map((p) => ({
          n: p.n,
          npt: typeof p.npt === 'number' ? p.npt : Number(p.npt) || null,
          ok: p.ok,
          tipo: p.tipo,
          h: p.h ? Number(p.h) : null,
        })),
        mats: normalizarMatsRci(
          Object.fromEntries(
            Object.entries(core.mats).map(([categoria, items]) => [
              categoria,
              items.map((item) => ({ id: item.id, val: item.val })),
            ]),
          ),
        ),
        profs: core.profs.map((p, i) => ({
          client_id: p.id,
          red: p.red,
          col: p.col,
          prof: p.prof,
          norma: p.norma,
          nota: p.nota,
          orden: i,
        })),
        crits: core.crits.map((c, i) => ({
          client_id: c.id,
          red: c.red,
          param: c.param,
          val: c.val,
          uni: c.uni,
          norma: c.norma,
          art: c.art,
          cumple: c.cumple,
          nota: c.nota,
          orden: i,
        })),
      },
    });
    if (error) {
      emitErrorGuardado('save-core', error.message);
      return false;
    }
    return true;
  } catch (e) {
    devError('proyectoDataService saveCore exception:', e);
    return false;
  }
}

/** Guarda la elección de una red antes de que el proyecto tenga niveles. */
export function saveMaterialDeRed(proyectoId: string, red: string, material: string) {
  return conSesion('save-material-red', () =>
    supabase.rpc('save_cf_network_material', {
      p_proyecto_id: proyectoId,
      p_red: red,
      p_material: material,
    }),
  );
}

/**
 * Actualiza solo la columna `redes_activas` del proyecto vía RPC seguro — no toca el resto
 * de los datos del proyecto. Lo usa el toggle "Redes activas"/"Equipos activos", que es
 * independiente del guardado principal del proyecto.
 */
export async function saveRedesActivas(proyectoId: string, redes: string[]): Promise<boolean> {
  return conSesion('save-redes', () =>
    supabase.rpc('save_redes_activas', {
      p_proyecto_id: proyectoId,
      p_redes: redes,
    }),
  );
}

/**
 * Carga los datos generales de diseño de gas (gas_datos_proyecto, 1:1 con el proyecto).
 * Devuelve null cuando la fila no existe aún — el llamador decide si usar defaults.
 */

export async function loadGasDatos(proyectoId: string): Promise<GasDatosGenerales | null> {
  try {
    const { data, error } = await supabase
      .from(CF_TABLES.gasDatos)
      .select('altitud, presion_atm, temperatura, presion_min, densidad_relativa')
      .eq('proyecto_id', proyectoId)
      .maybeSingle();
    if (error) {
      devError('proyectoDataService loadGasDatos:', error.message);
      return null;
    }
    if (!data) return null;
    return {
      alt: data.altitud,
      patm: data.presion_atm,
      temp: data.temperatura,
      pmin: data.presion_min,
      densRel: data.densidad_relativa,
    };
  } catch (e) {
    devError('proyectoDataService loadGasDatos exception:', e);
    return null;
  }
}

/**
 * Upsert parcial de gas_datos_proyecto vía RPC SECURITY DEFINER — igual que
 * saveRedesActivas, no toca otras tablas. Lo usa GasDesign (debounced) como fuente de
 * verdad; localStorage queda como caché en vivo.
 */
export async function saveGasDatos(proyectoId: string, datos: GasDatosGenerales): Promise<boolean> {
  return conSesion('save-gas', () =>
    supabase.rpc('save_gas_datos', {
      p_proyecto_id: proyectoId,
      p_datos: {
        altitud: datos.alt,
        presion_atm: datos.patm,
        temperatura: datos.temp,
        presion_min: datos.pmin,
        densidad_relativa: datos.densRel,
      },
    }),
  );
}

/**
 * Chequeo mínimo de que un blob leído de la BD parece un RciState (Red Contra Incendio:
 * estado completo del diseño). Ej: tras cambiar la forma del estado en una fase nueva, el
 * dato viejo no debe colarse — null y listo, sin crashear la carga del proyecto.
 */
function pareceRciState(v: unknown): v is RciState {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.meta === 'object' && o.meta !== null && typeof o.pisos === 'object' && o.pisos !== null
  );
}

/**
 * Error de "la tabla/función aún no existe en la BD" (migración sin aplicar): PostgREST lo
 * reporta con código 42P01/PGRST205 (tabla ausente del esquema cacheado) o PGRST202 (función
 * RPC (Remote Procedure Call, funciones seguras en la BD) ausente). Ej: el usuario no corrió
 * 20261102000000 en el SQL Editor → la app sigue sin persistencia RCI, sin pantallas de error.
 */
function esObjetoAusente(err: { message?: string; code?: string }): boolean {
  if (err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST202') return true;
  return /does not exist|could not find the (table|function)/i.test(err.message ?? '');
}

/**
 * Carga el estado RCI (RciState completo — gris del plano + amarillos digitados) guardado en
 * la BD (cf_rci_datos_proyecto, 1:1 con el proyecto). Devuelve null cuando la fila no existe,
 * cuando el blob no parece un RciState o cuando la migración aún no está aplicada — el
 * llamador decide si usar defaults.
 */
export async function loadRciDatos(proyectoId: string): Promise<RciState | null> {
  try {
    const { data, error } = await supabase
      .from(CF_TABLES.rciDatos)
      .select('datos, updated_at')
      .eq('proyecto_id', proyectoId)
      .maybeSingle();
    if (error) {
      if (!esObjetoAusente(error)) devError('proyectoDataService loadRciDatos:', error.message);
      return null;
    }
    if (!data) return null;
    const fila = data as { datos: unknown };
    if (!pareceRciState(fila.datos)) {
      devError(
        'proyectoDataService loadRciDatos: el blob guardado no parece un RciState; se ignora.',
      );
      return null;
    }
    return fila.datos;
  } catch (e) {
    devError('proyectoDataService loadRciDatos exception:', e);
    return null;
  }
}

/**
 * Guarda el estado RCI completo del proyecto vía el RPC save_rci_datos (upsert 1:1; el impl
 * resuelve user_id y updated_at=now()). Last-write-wins (ped. usuario 2026-11-24): se omite
 * p_cliente_ts (default null = el servidor pisa SIEMPRE) — el guardado local gana. Misma
 * tolerancia que load con la migración sin aplicar: false con devError limpio.
 */
export async function saveRciDatos(proyectoId: string, estado: RciState): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      emitErrorGuardado('sin-sesion', 'proyectoDataService: sin sesión, respaldo no guardado.');
      return false;
    }
    const { error } = await supabase.rpc('save_rci_datos', {
      p_proyecto_id: proyectoId,
      p_datos: estado,
    });
    if (error) {
      if (esObjetoAusente(error)) {
        devError(
          'proyectoDataService saveRciDatos: save_rci_datos no existe aún (migración 20261102000000 sin aplicar); RCI sin persistencia en esta sesión.',
          error.message,
        );
        return false;
      }
      emitErrorGuardado('save-rci', error.message);
      return false;
    }
    return true;
  } catch (e) {
    devError('proyectoDataService saveRciDatos exception:', e);
    return false;
  }
}

/**
 * Reemplaza las filas `planos` de un proyecto (solo metadatos — los binarios PDF van por
 * pdfStorageService) vía RPC SECURITY DEFINER.
 */
export async function saveProyectoPlansMeta(
  proyectoId: string,
  plansMeta: PlanMeta[],
): Promise<boolean> {
  return conSesion('save-planos-meta', () =>
    supabase.rpc('save_planos_meta', {
      p_proyecto_id: proyectoId,
      p_planos: plansMeta.map((p) => ({
        id: p.id,
        name: p.name,
        nivel: p.nivel,
        scale: p.scale,
        status: p.status,
        origen_x_px: p.origen?.x_px ?? null,
        origen_y_px: p.origen?.y_px ?? null,
        factor_x: p.factorX ?? null,
        factor_y: p.factorY ?? null,
        cal_global: p.calGlobal ?? null,
        defined_scale: p.definedScale ?? null,
      })),
    }),
  );
}

/**
 * Carga el dataset core completo de un proyecto en una sola ida y vuelta vía el
 * RPC get_proyecto_data (proyecto_general + pisos + materiales + profundidades +
 * criterios + metadatos de planos), en lugar de 6 selects secuenciales a tablas.
 */
export async function loadProyectoData(proyectoId: string): Promise<ProyectoDataRow | null> {
  const { data } = await loadProyectoDataConError(proyectoId);
  return data;
}

/**
 * Igual que loadProyectoData, pero DISTINGUE "el proyecto no tiene datos" (recién creado:
 * legítimo) de "la carga falló" (sin red, RLS, suscripción vencida) — con un único null el
 * workarea abría VACÍO y el usuario redibujaba encima de un proyecto que sí está en la nube.
 * @param proyectoId id del proyecto.
 * @returns los datos (o null si no hay) y el mensaje de error (o null si no hubo).
 */
export async function loadProyectoDataConError(
  proyectoId: string,
): Promise<{ data: ProyectoDataRow | null; error: string | null }> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return { data: null, error: 'sin-sesion' };

    const { data, error } = await supabase.rpc('get_proyecto_data', { p_proyecto_id: proyectoId });

    if (error) {
      devError('proyectoDataService load:', error.message);
      return { data: null, error: error.message };
    }
    if (!data) return { data: null, error: null };

    const result = data as GetProyectoDataResult;
    /* Nombre de cf_proyectos: el rename vive SOLO ahí, la ficha general puede quedar vieja.
       Si esta lectura falla no se bloquea la apertura (se cae al nombre de la ficha). */
    let nombreProyecto = '';
    try {
      const { data: fila, error: errNombre } = await supabase
        .from(CF_TABLES.proyectos)
        .select('nombre')
        .eq('id', proyectoId)
        .maybeSingle();
      if (!errNombre) nombreProyecto = String(fila?.nombre ?? '').trim();
    } catch (eNombre) {
      devError('proyectoDataService load nombre:', eNombre);
    }
    return {
      data: {
        nombreProyecto: nombreProyecto || undefined,
        pisos: (result.pisos ?? []).map((p) => ({
          id: p.id,
          n: p.n,
          npt: p.npt ?? '',
          ok: p.ok,
          tipo: p.tipo,
          h: p.h != null ? String(p.h) : '',
        })),
        proy: result.proyecto_general
          ? (proyectoGeneralRowToProy(result.proyecto_general) as Proyecto)
          : undefined,
        mats: normalizarMatsRci(result.materiales ?? {}),
        profs: (result.profundidades ?? []).map((r) => ({
          id: r.client_id,
          red: r.red,
          col: r.col ?? '',
          prof: r.prof ?? 0,
          norma: r.norma ?? '',
          nota: r.nota ?? '',
        })),
        crits: (result.criterios ?? []).map((r) => ({
          id: r.client_id,
          red: r.red,
          param: r.param ?? '',
          val: r.val ?? '',
          uni: r.uni ?? '',
          norma: r.norma ?? '',
          art: r.art ?? '',
          cumple: r.cumple ?? '',
          nota: r.nota ?? '',
        })),
        plans_meta: (result.planos_meta ?? []).map(planoMetaRowToPlanMeta),
        redesActivas: result.proyecto_general?.redes_activas ?? undefined,
      },
      error: null,
    };
  } catch (e) {
    devError('proyectoDataService load exception:', e);
    return { data: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Escribe UN campo whitelisteado de cf_proyecto_general vía RPC SECURITY DEFINER — el
 *  upsert directo chocaba con el revoke de 20260813000003 (permission denied silencioso). */
export async function saveCampoProyectoGeneral(
  proyectoId: string,
  campo: 'af_alimentacion' | 'tanque_npt' | 'presion_garantizada' | 'rejillas',
  value: string,
): Promise<void> {
  await conSesion(`save-${campo}`, () =>
    supabase.rpc('save_proyecto_general_campo', {
      p_proyecto_id: proyectoId,
      p_campo: campo,
      p_valor: value,
    } as never),
  );
}

/** Lee UNA columna whitelisteada de cf_proyecto_general por proyecto (null si no hay fila). */
export async function loadCampoProyectoGeneral<T>(
  proyectoId: string,
  campo: 'af_alimentacion' | 'tanque_npt' | 'presion_garantizada' | 'rejillas',
): Promise<T | null> {
  try {
    const { data, error } = await supabase
      .from(CF_TABLES.proyectoGeneral)
      .select(campo)
      .eq('proyecto_id', proyectoId)
      .maybeSingle();
    if (error) {
      devError(`loadCampoProyectoGeneral(${campo}):`, error.message);
      return null;
    }
    return (data as Record<string, T | null> | null)?.[campo] ?? null;
  } catch (e) {
    devError(`loadCampoProyectoGeneral(${campo}) exception:`, e);
    return null;
  }
}

/** Guarda lo de rejillas (huecos de ventilación) del proyecto en la BD. Ej: NTC (Norma Tecnica Colombiana) 3631 + gas (Gas) natural/glp en un solo blob. */
export interface RejillasBlob {
  overrides?: Record<string, unknown>;
  gas?: 'natural' | 'glp';
  gasod?: Record<string, Record<string, number>>;
  ts?: number;
}

/** Guarda el blob de rejillas del proyecto en la BD (campo 'rejillas' de proyecto_general). Ej: tras editar la tabla de NTC (Norma Técnica Colombiana) 3631. */
export async function saveRejillasProyecto(proyectoId: string, blob: RejillasBlob): Promise<void> {
  return saveCampoProyectoGeneral(proyectoId, 'rejillas', JSON.stringify(blob ?? {}));
}

/** Lee el blob de rejillas del proyecto (null si no hay fila o aún no se guardó). */
export async function loadRejillasProyecto(proyectoId: string): Promise<RejillasBlob | null> {
  return loadCampoProyectoGeneral<RejillasBlob | null>(proyectoId, 'rejillas');
}
