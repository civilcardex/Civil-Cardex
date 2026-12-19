import { supabase } from '../../../lib/supabase';
import {
  getWorkspaceWriteAccess,
  notifyWorkspaceWriteRejected,
} from '../../../lib/subscriptions/writeAccess.ts';
import {} from './storageService.ts';
import { emitErrorGuardado } from '../../../utils/saveEvents.ts';
import { devError } from '../../../utils/devError.ts';
import { CF_TABLES } from '../constants/tableNames.ts';
import { normalizarMatsRci } from '../constants/engineeringDataMaterials.ts';
import { type ProyectoCoreData, proyToProyectoGeneralRow } from './projectRows.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
import type { GasDatosGenerales } from '../utils/gasRows.ts';
import type { RciState } from '../lib/rci/index.ts';
import { normalizarZonaAlmacenamiento } from '../lib/rci/storageZones.ts';
import type { PaisCodigo } from '../constants/jurisdiction.ts';

/** Lectura/escritura del dataset core del proyecto en la BD (proyecto_general, pisos, materiales, profundidades, criterios, metadatos de planos y datos de gas) — una sola puerta para los RPCs (funciones seguras del servidor) de contenido. */

export { loadProyectoDataConError } from './projectReadService.ts';
export type { ProyectoDataRow } from './projectRows.ts';

export type { GasDatosGenerales } from '../utils/gasRows.ts';

/** Esqueleto común de los guardados RPC (Remote Procedure Call, funciones seguras en la BD): exige sesión, corre la escritura, emite el error etiquetado y convierte la excepción en `false`.
 *  Ej: `conSesion('save-gas', proyectoId, () => supabase.rpc('save_gas_datos', {...}))` → `true` solo si la RPC volvió sin error.
 *  @param etiqueta corta de alerta, proyectoId y fn (solo se ejecuta con sesión). @returns `true` si terminó sin error; `false` sin sesión, sin permiso de escritura (solo lectura) o ante error/excepción. */
async function conSesion(
  etiqueta: string,
  proyectoId: string,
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
    const scope = { modulo: 'flow', proyectoId, userId: session.user?.id } as const;
    if (getWorkspaceWriteAccess(scope) !== 'allowed') return false;
    const { error } = await fn();
    if (error) {
      notifyWorkspaceWriteRejected(scope, error);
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
  return conSesion('save-country', proyectoId, () =>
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
  return conSesion('save-normative-evidence', proyectoId, () =>
    supabase.rpc('cf_set_normative_evidence', {
      p_proyecto_id: proyectoId,
      p_regla_id: reglaId,
      p_aplica: aplica,
      p_referencia: referencia,
    }),
  );
}

/** Reemplaza pisos/proyecto_general/materiales/profundidades/criterios de un proyecto con el snapshot dado, vía RPC seguro en la BD (borra e inserta por tabla en una transacción atómica; ver migración 20260813000002).
 *  Ej: guardar el core tras editar pisos y criterios → reemplazar todo o nada. @returns `true` si terminó sin error. */
export async function saveProyectoCoreData(
  proyectoId: string,
  core: ProyectoCoreData,
): Promise<boolean> {
  return conSesion('save-core', proyectoId, () =>
    supabase.rpc('save_proyecto_core', {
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
    }),
  );
}

/** Guarda la elección de una red antes de que el proyecto tenga niveles. */
export function saveMaterialDeRed(proyectoId: string, red: string, material: string) {
  return conSesion('save-material-red', proyectoId, () =>
    supabase.rpc('save_cf_network_material', {
      p_proyecto_id: proyectoId,
      p_red: red,
      p_material: material,
    }),
  );
}

/** Actualiza solo `redes_activas` vía RPC seguro, sin tocar el resto del proyecto: lo usa el toggle «Redes activas»/«Equipos activos», independiente del guardado principal.
 *  Ej: apagar la red `ll` → solo esa columna cambia. */
export async function saveRedesActivas(proyectoId: string, redes: string[]): Promise<boolean> {
  return conSesion('save-redes', proyectoId, () =>
    supabase.rpc('save_redes_activas', {
      p_proyecto_id: proyectoId,
      p_redes: redes,
    }),
  );
}

/** Carga los datos generales de diseño de gas (gas_datos_proyecto, 1:1 con el proyecto); `null` si la fila aún no existe (el llamador decide usar defaults).
 *  Ej: `loadGasDatos('uuid-p1')` → `{ alt, patm, temp, pmin, densRel }` o `null`. */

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

/** Upsert parcial de gas_datos_proyecto vía RPC SECURITY DEFINER (como saveRedesActivas, no toca otras tablas): GasDesign lo usa con debounce como fuente de verdad; `localStorage` queda de caché en vivo.
 *  Ej: editar altitud en GasDesign → solo esa fila de gas se actualiza. */
export async function saveGasDatos(proyectoId: string, datos: GasDatosGenerales): Promise<boolean> {
  return conSesion('save-gas', proyectoId, () =>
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

/** Chequeo mínimo de que un blob leído de la BD parece un RciState (estado completo RCI, Red Contra Incendio): si la forma cambió en una fase nueva, el dato viejo no se cuela y la carga no crashea.
 *  Ej: blob sin `meta`/`pisos` → `false`; el llamador devuelve `null` y listo. */
function pareceRciState(v: unknown): v is RciState {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.meta === 'object' && o.meta !== null && typeof o.pisos === 'object' && o.pisos !== null
  );
}

/** Detecta «tabla/función aún no existe en la BD» (migración sin aplicar): PostgREST reporta 42P01/PGRST205 (tabla ausente) o PGRST202 (función RPC (Remote Procedure Call, funciones seguras en la BD) ausente).
 *  Ej: sin correr la migración 20261102000000 → `true` y la app sigue sin persistencia RCI, sin pantallas de error. */
function esObjetoAusente(err: { message?: string; code?: string }): boolean {
  if (err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST202') return true;
  return /does not exist|could not find the (table|function)/i.test(err.message ?? '');
}

const versionesLeidas = new WeakMap<RciState, string>();

/** Carga el estado RCI (RciState completo) guardado en la BD (cf_rci_datos_proyecto, 1:1); `null` solo en ausencia confirmada (sin fila, blob inválido o migración sin aplicar, el llamador decide usar defaults) y LANZA ante error real de lectura (red, permisos): con un solo `null` la pantalla creaba defaults y el autoguardado pisaba el diseño existente al volver la conexión.
 *  Ej: proyecto sin fila RCI aún → `null`; corte de red → lanza, sin defaults que se guarden. */
export async function loadRciDatos(
  proyectoId: string,
  opciones?: { estricta: boolean; version?: (ts: string) => void },
): Promise<RciState | null> {
  try {
    const { data, error } = await supabase
      .from(CF_TABLES.rciDatos)
      .select('datos, updated_at')
      .eq('proyecto_id', proyectoId)
      .maybeSingle();
    if (error) {
      // Tabla/función ausente (migración sin aplicar) = ausencia confirmada, no fallo de lectura.
      if (!opciones?.estricta && esObjetoAusente(error)) return null;
      devError('proyectoDataService loadRciDatos:', error.message);
      throw new Error(error.message);
    }
    if (!data) return null;
    const fila = data as { datos: unknown; updated_at: string };
    opciones?.version?.(fila.updated_at);
    if (!pareceRciState(fila.datos)) {
      if (opciones?.estricta) throw new Error('Diseño guardado inválido');
      devError(
        'proyectoDataService loadRciDatos: el blob guardado no parece un RciState; se ignora.',
      );
      return null;
    }
    // Fichas viejas: `pale` (formato anterior) → `estiba`, una sola vez al leer. Es el único
    // lector de cf_rci_datos_proyecto, así que el resto de la app ya ve el formato actual.
    const zonas = fila.datos.clas?.zonasAlmacenamiento;
    const estado = Array.isArray(zonas)
      ? {
          ...fila.datos,
          clas: {
            ...fila.datos.clas,
            zonasAlmacenamiento: zonas.map(normalizarZonaAlmacenamiento),
          },
        }
      : fila.datos;
    versionesLeidas.set(estado, fila.updated_at);
    return estado;
  } catch (e) {
    // El `throw` de arriba (Error real) se re-lanza tal cual; una excepción del cliente
    // de lectura también es fallo real, nunca ausencia: no debe volverse `null`.
    if (e instanceof Error) throw e;
    devError('proyectoDataService loadRciDatos exception:', e);
    throw new Error(String(e));
  }
}

/** Un diseño nuevo solo puede insertar. Para editar se usa la fecha exacta del servidor. */
export const PRIMERA_RCI = '1970-01-01T00:00:00Z';

export async function cargarEditorRci(proyecto: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) throw new Error('Sin sesión activa');
  let ts = PRIMERA_RCI;
  const datos = await loadRciDatos(proyecto, {
    estricta: true,
    version: (valor) => {
      ts = valor;
    },
  });
  if (!ts || (!datos && ts !== PRIMERA_RCI)) throw new Error('Diseño guardado inválido');
  return {
    datos,
    revision: { ts, cuenta: session.user.id, proyecto, sesion: crypto.randomUUID() },
  };
}

export async function saveRciDatos(proyectoId: string, estado: RciState): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      emitErrorGuardado('sin-sesion', 'proyectoDataService: sin sesión, respaldo no guardado.');
      return false;
    }
    const scope = { modulo: 'flow', proyectoId, userId: session.user?.id } as const;
    if (getWorkspaceWriteAccess(scope) !== 'allowed') return false;
    const { revisionLocal, ...datos } = estado;
    if (
      revisionLocal &&
      (revisionLocal.cuenta !== session.user.id || revisionLocal.proyecto !== proyectoId)
    )
      return false;
    const args = {
      p_proyecto_id: proyectoId,
      p_datos: datos,
      p_cliente_ts: revisionLocal?.ts || versionesLeidas.get(estado) || PRIMERA_RCI,
    };
    const { data: ts, error } = await supabase.rpc('save_rci_datos', args);
    if (error) {
      notifyWorkspaceWriteRejected(scope, error);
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
    if (typeof ts !== 'string' || !Number.isFinite(Date.parse(ts))) return false;
    versionesLeidas.set(estado, ts);
    if (revisionLocal) revisionLocal.ts = ts;
    return true;
  } catch (e) {
    devError('proyectoDataService saveRciDatos exception:', e);
    return false;
  }
}

/** Reemplaza las filas `planos` de un proyecto (solo metadatos; los binarios PDF van por pdfStorageService) vía RPC SECURITY DEFINER.
 *  Ej: sincronizar la lista de planos tras restaurar → la BD queda con esas metas. */
export async function saveProyectoPlansMeta(
  proyectoId: string,
  plansMeta: PlanMeta[],
): Promise<boolean> {
  return conSesion('save-planos-meta', proyectoId, () =>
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

/** Escribe UN campo whitelisteado de cf_proyecto_general vía RPC SECURITY DEFINER — el
 *  upsert directo chocaba con el revoke de 20260813000003 (permission denied silencioso). */
export async function saveCampoProyectoGeneral(
  proyectoId: string,
  campo: 'af_alimentacion' | 'tanque_npt' | 'presion_garantizada' | 'rejillas',
  value: string,
): Promise<void> {
  await conSesion(`save-${campo}`, proyectoId, () =>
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
