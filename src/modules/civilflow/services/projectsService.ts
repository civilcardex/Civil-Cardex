import { supabase } from '../../../lib/supabase';
import { devError } from '../../../utils/devError.ts';
import { CF_TABLES } from '../constants/tableNames.ts';
import {} from './storageService.ts';
import { emitErrorGuardado } from '../../../utils/saveEvents.ts';

export interface ProyectoRow {
  /** Identificador único universal (uuid) del proyecto (cf_proyectos.id); mismo formato que cm_proyectos, para deep-links. */
  id: string;
  user_id: string;
  codigo: string;
  nombre: string;
  created_at?: string;
}

/** Mapea la fila cruda de BD a la forma del cliente (id uuid). */
function rowToProyecto(raw: Record<string, unknown>): ProyectoRow {
  return { ...(raw as unknown as ProyectoRow), id: String(raw.id) };
}

/** Tamaño de página del listado (el server paga por página; recorrer hasta el final). */
const PROYECTOS_PAGINA = 200;

/** Trae TODAS las páginas del listado (auditoría 2026-11-27: antes quedaba el proyecto 201
 *  invisible). Orden estable por (created_at, id) para que la paginación no salte filas. */
async function paginaProyectos(from: number): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase
    .from(CF_TABLES.proyectos)
    .select('*')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + PROYECTOS_PAGINA - 1);
  if (error) throw new Error(error.message);
  return (data as unknown as Record<string, unknown>[]) || [];
}

/**
 * Variante estricta del listado paginado (lotes de 200, hasta >20 000 filas; RLS — seguridad a nivel de fila — incluye propios y de empresa).
 * Lanza `Error` (`'sin-sesion'` o error de BD/red) para que el consumidor distinga un fallo real de una cuenta con 0 proyectos.
 * Ej: `await fetchProyectosOrThrow()` → `ProyectoRow[]`.
 */
export async function fetchProyectosOrThrow(): Promise<ProyectoRow[]> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('sin-sesion');
  // Sin filtro user_id: RLS devuelve propios + proyectos de la empresa (asiento activo).
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PROYECTOS_PAGINA) {
    const pagina = await paginaProyectos(from);
    out.push(...pagina);
    if (pagina.length < PROYECTOS_PAGINA || from > 20_000) break;
  }
  return out.map(rowToProyecto);
}

/**
 * Trae todos los proyectos visibles del usuario (propios y de empresa según RLS — seguridad a nivel de fila) en páginas de 200.
 * Variante tolerante: devuelve `[]` sin sesión o si falla la página 1, y conserva las páginas ya confirmadas si falla una página tardía.
 * Ej: `await fetchProyectos()` → `ProyectoRow[]`.
 */
export async function fetchProyectos(): Promise<ProyectoRow[]> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return [];

    // Sin filtro user_id: RLS devuelve propios + proyectos de la empresa (asiento activo).
    // Paginado completo (el .limit(200) dejaba fuera el proyecto 201+).
    const out: Record<string, unknown>[] = [];
    /* H-07 (remediación 2026-11-27): si falla una página TARDÍA se conservan las páginas
     * confirmadas (listado incompleto, sin duplicados por el orden estable); solo el fallo
     * de la PRIMERA página devuelve vacío — distingue cuenta vacía de fallo de red. */
    for (let from = 0; ; from += PROYECTOS_PAGINA) {
      try {
        const pagina = await paginaProyectos(from);
        out.push(...pagina);
        if (pagina.length < PROYECTOS_PAGINA || from > 20_000) break;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (from === 0) {
          if (msg.includes('relation') || msg.includes('does not exist')) return [];
          devError('proyectosService fetch:', msg);
          return [];
        }
        devError(
          'proyectosService fetch (listado incompleto desde la página',
          from / PROYECTOS_PAGINA + 1,
          '):',
          msg,
        );
        break;
      }
    }

    return ((out as unknown as Record<string, unknown>[]) || []).map(rowToProyecto);
  } catch (e) {
    devError('proyectosService fetch exception:', e);
    return [];
  }
}

/** Resultado de `createProyecto`: fila creada o fallo con código del RPC (llamada a procedimiento remoto de Supabase), p. ej. `'suscripcion_requerida'`, `'sin_sesion'` o `'error_red'`. */
export type CreateProyectoResult = { ok: true; row: ProyectoRow } | { ok: false; msg: string };

/**
 * Crea un proyecto vía RPC (llamada a procedimiento remoto de Supabase) `save_proyecto` (propiedad y suscripción validadas en servidor).
 * No lanza: devuelve `{ ok: true, row }` o `{ ok: false, msg }` para que el diálogo muestre el motivo exacto.
 * Ej: `createProyecto('P-01', 'Torre Norte', 'CO', 'Residencial')`.
 */
export async function createProyecto(
  codigo: string,
  nombre: string,
  pais: string,
  uso: string,
): Promise<CreateProyectoResult> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return { ok: false, msg: 'sin_sesion' };

    const { data, error } = await supabase.rpc('save_proyecto', {
      p_codigo: codigo,
      p_nombre: nombre,
      p_pais: pais,
      p_uso: uso,
    });

    if (error) {
      devError('proyectosService create rpc:', error.message);
      // '' colisiona con "ok pero vacío": los mensajes se propagan como { ok:false, msg }.
      return { ok: false, msg: error.message };
    }

    return { ok: true, row: rowToProyecto(data as unknown as Record<string, unknown>) };
  } catch (e) {
    devError('proyectosService create exception:', e);
    return { ok: false, msg: 'error_red' };
  }
}

/**
 * Renombra un proyecto vía RPC (llamada a procedimiento remoto de Supabase) `update_proyecto_nombre` (solo dueño).
 * Devuelve `false` sin lanzar ni emitir alerta global; el consumidor muestra feedback en el diálogo. Ej: `updateProyectoNombre('uuid-p1', 'Torre B')` → `true`.
 */
export async function updateProyectoNombre(id: string, nombre: string): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return false;

    const { error } = await supabase.rpc('update_proyecto_nombre', {
      p_id: id,
      p_nombre: nombre,
    });

    if (error) {
      devError('proyectosService updateNombre rpc:', error.message);
      return false;
    }

    return true;
  } catch (e) {
    devError('proyectosService updateNombre exception:', e);
    return false;
  }
}

/**
 * Elimina un proyecto y sus dependencias en cascada vía RPC (llamada a procedimiento remoto de Supabase) `delete_proyecto` (solo dueño).
 * No lanza: ante error del RPC emite `emitErrorGuardado('delete-proyecto', ...)` y devuelve `false`. Ej: `deleteProyecto('uuid-p1')` → `true`.
 */
export async function deleteProyecto(id: string): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return false;

    const { error } = await supabase.rpc('delete_proyecto', { p_id: id });

    if (error) {
      devError('proyectosService delete rpc:', error.message);
      emitErrorGuardado('delete-proyecto', error.message);
      return false;
    }

    return true;
  } catch (e) {
    devError('proyectosService delete exception:', e);
    return false;
  }
}
