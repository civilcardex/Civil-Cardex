import { supabase } from '../../../lib/supabase';
import { devError } from '../../../utils/devError.ts';
import { CF_TABLES } from '../constants/tableNames.ts';
import { normalizarMatsRci } from '../constants/engineeringDataMaterials.ts';
import type { Proyecto } from '../context/ProjectContext.tsx';
import {
  type GetProyectoDataResult,
  type ProyectoDataRow,
  planoMetaRowToPlanMeta,
  proyectoGeneralRowToProy,
} from './projectRows.ts';

/** LECTURA del dataset core del proyecto (RPC get_proyecto_data). Vive aparte de las
 *  escrituras: la apertura solo necesita esto, y el coordinador de projectOpen lo comparte
 *  entre workarea, planos y redes. projectDataService re-exporta por compatibilidad. */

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
    /* Nombre de cf_proyectos: el rename vive SOLO ahí. Desde la ronda 3 llega dentro de
       get_proyecto_data ('proyecto_nombre'); la consulta de abajo es el RESPALDO para
       backends antiguos y, si también falla, la apertura no se bloquea. */
    let nombreProyecto = String(result.proyecto_nombre ?? '').trim();
    if (!nombreProyecto) {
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
