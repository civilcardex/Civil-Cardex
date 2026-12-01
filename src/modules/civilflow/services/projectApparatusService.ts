/**
 * Copia de las UNIDADES DE APARATOS POR PROYECTO (plan aparatos 2026-11-30): las UC/UD
 * efectivas de cada proyecto viven en cf_aparatos_proyecto — NO en el catálogo de la cuenta
 * (cf_aparatos_usuario). Así las ediciones de un proyecto no se filtraban a los otros de la
 * misma cuenta y al reabrir se carga la copia guardada, no el catálogo vigente.
 * Guardado LWW con control de revisión opcional (dos clientes no se pisan: conflicto
 * explícito; sin revisión = pisa como el resto del sistema).
 * Ej: crear proyecto CO → copia con lavadero 0.75/0.75 procedencia 'norma'.
 */
import { supabase } from '../../../lib/supabase.ts';
import { CF_TABLES } from '../constants/tableNames.ts';
import type { ApsItem } from '../context/ApparatusContext.tsx';
import { devError } from '../../../utils/devError.ts';

/** Una fila de la copia: los campos editables del ApsItem + procedencia del valor. */
export interface ApsProyectoRow extends ApsItem {
  /** 'norma' verificado · 'criterio' base CivilFlow · 'manual' editado · 'legado' resuelto
   *  del catálogo histórico al primer guardado de un proyecto anterior. */
  procedencia?: string;
}

/** Resultado explícito: copia encontrada, AUSENCIA confirmada o FALLO de consulta. Antes
 *  los tres casos llegaban como null y el proveedor podía guardar encima de un fallo. */
export type CargaAparatosProyecto =
  | { estado: 'ok'; aps: ApsProyectoRow[]; revision: string | null }
  | { estado: 'ausente' }
  | { estado: 'error' };

/** Carga la copia del proyecto. La consulta filtra por proyecto_id: jamás trae filas de otro. */
export async function loadAparatosProyecto(proyectoId: string): Promise<CargaAparatosProyecto> {
  try {
    const { data, error } = await supabase
      .from(CF_TABLES.aparatosProyecto)
      .select(
        'client_id, s, n, g, ucaf, ucac, ud, pmin, pmax, qg, ctrl, blk_ud, procedencia, updated_at',
      )
      .eq('proyecto_id', proyectoId)
      .order('client_id')
      .limit(500);
    if (error) throw error;
    if (!data || data.length === 0) return { estado: 'ausente' }; // ausencia CONFIRMADA
    const revision =
      data
        .map((r) => r.updated_at as string | null)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null;
    const aps: ApsProyectoRow[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.client_id),
      s: (r.s as string) ?? '',
      n: (r.n as string) ?? '',
      g: (r.g as string) ?? '',
      ucaf: Number(r.ucaf ?? 0),
      ucac: Number(r.ucac ?? 0),
      ud: Number(r.ud ?? 0),
      pmin: Number(r.pmin ?? 0),
      pmax: Number(r.pmax ?? 0),
      qg: Number(r.qg ?? 0),
      ctrl: (r.ctrl as string) ?? '',
      _blkUd: Boolean(r.blk_ud),
      procedencia: (r.procedencia as string) ?? 'legado',
    }));
    return { estado: 'ok', aps, revision };
  } catch (e) {
    devError('projectApparatusService load:', e);
    return { estado: 'error' }; // fallo: nunca tratar como ausencia
  }
}

/** Guarda la copia COMPLETA del proyecto (borra-e-inserta por RPC dueño/editor). Con
 *  `revision` verifica que nadie guardó después de lo que este cliente editó; con null
 *  pisa (LWW del sistema). Devuelve la revisión nueva para el siguiente guardado. */
export async function saveAparatosProyecto(
  proyectoId: string,
  aps: ApsProyectoRow[],
  revision: string | null,
): Promise<string | null> {
  const { data, error } = await supabase.rpc('save_aparatos_proyecto', {
    p_proyecto_id: proyectoId,
    p_aps: aps.map((a) => ({
      client_id: a.id,
      s: a.s,
      n: a.n,
      g: a.g,
      ucaf: a.ucaf,
      ucac: a.ucac,
      ud: a.ud,
      pmin: a.pmin,
      pmax: a.pmax,
      qg: a.qg,
      ctrl: a.ctrl,
      blk_ud: !!a._blkUd,
      procedencia: a.procedencia ?? 'legado',
    })),
    p_revision: revision,
  });
  if (error) throw new Error(error.message);
  return (data as string) ?? null;
}
