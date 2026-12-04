/**
 * Copia de aparatos por proyecto en `cf_aparatos_proyecto`: las UC (Unidades de Consumo) y UD (Unidades de Desague)
 * efectivas viven aisladas por proyecto (no en el catálogo de cuenta) para que editar uno no afecte a los demás.
 * Soporta control optimista mediante token textual opaco `revision` o LWW (ultima escritura gana) con `revision = null`.
 * Ej: proyecto CO nuevo → lavadero con `ucaf: 0.75`, `ucac: 0.75`, `ud: 2` y `procedencia: 'norma'`.
 */
import { supabase } from '../../../lib/supabase.ts';
import {
  assertWorkspaceWriteAccess,
  rejectWorkspaceWrite,
} from '../../../lib/subscriptions/writeAccess.ts';
import { CF_TABLES } from '../constants/tableNames.ts';
import type { ApsItem } from '../context/ApparatusContext.tsx';
import { devError } from '../../../utils/devError.ts';

/** Una fila de la copia por proyecto: campos editables de `ApsItem` más el origen del valor. */
export interface ApsProyectoRow extends ApsItem {
  /** `'norma'` verificado · `'criterio'` base CivilFlow · `'manual'` editado · `'legado'` migrado del catálogo histórico. */
  procedencia?: string;
}

/**
 * Resultado de carga en 3 estados (`'ok' | 'ausente' | 'error'`): impide que un fallo de red se confunda
 * con una copia inexistente y provoque un guardado que pise la BD (Base de Datos).
 */
export type CargaAparatosProyecto =
  | { estado: 'ok'; aps: ApsProyectoRow[]; revision: string | null }
  | { estado: 'ausente' }
  | { estado: 'error' };

/**
 * Carga la copia de aparatos del proyecto filtrada por `proyecto_id` y devuelve `revision` como el `updated_at`
 * máximo en texto exacto de PostgreSQL (token opaco con microsegundos: nunca convertir a `Date` ni usar el reloj local,
 * o el RPC versionado dispara falsos `conflicto_concurrencia`). Ej: `loadAparatosProyecto('uuid-p1')` → `{ estado: 'ok', aps, revision }`.
 */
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

/**
 * Reemplaza la copia completa de aparatos del proyecto vía RPC (llamada a procedimiento remoto de Supabase) `save_aparatos_proyecto`.
 * Devuelve el nuevo token de revisión textual tal cual lo emite PostgreSQL (pasar `revision` sin transformarlo a `Date` detecta `conflicto_concurrencia`; `null` aplica LWW — ultima escritura gana).
 * Lanza `Error` ante conflicto, permisos o fallo de red para que el consumidor (`guardaConReintento`) reintente o avise.
 * Ej: `saveAparatosProyecto(pid, aps, '2026-12-01T10:00:00.123456+00')` → `'2026-12-01T10:00:00.123457+00'`.
 */
export async function saveAparatosProyecto(
  proyectoId: string,
  aps: ApsProyectoRow[],
  revision: string | null,
): Promise<string | null> {
  const scope = { modulo: 'flow', proyectoId } as const;
  assertWorkspaceWriteAccess(scope);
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
  if (error) rejectWorkspaceWrite(scope, error);
  return (data as string) ?? null;
}
