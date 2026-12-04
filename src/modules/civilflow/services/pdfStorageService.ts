import { supabase } from '../../../lib/supabase';
import {
  assertWorkspaceWriteAccess,
  rejectWorkspaceWrite,
  WorkspaceWritePausedError,
} from '../../../lib/subscriptions/writeAccess.ts';
import { devError } from '../../../utils/devError.ts';
import { CF_TABLES } from '../constants/tableNames.ts';

const BUCKET = 'plan_pdfs';

/** Dueño resuelto por proyecto: el user_id del dueño no cambia en la sesión — cada
 *  upload/download/delete ahorraba un SELECT a cf_proyectos antes de tocar storage. */
const ownerCache = new Map<string, string>();

/**
 * Resuelve el `user_id` dueño del proyecto para prefijar la carpeta del bucket `plan_pdfs` (las políticas RLS — seguridad a nivel de fila — empresariales exigen la carpeta del dueño).
 * Ante fallo o bloqueo cae a `fallback` sin cachearlo, permitiendo reintentar si el asiento se activa después.
 */
async function ownerDe(proyectoId: string, fallback: string): Promise<string> {
  const hit = ownerCache.get(proyectoId);
  if (hit) return hit;
  try {
    const { data, error } = await supabase
      .from(CF_TABLES.proyectos)
      .select('user_id')
      .eq('id', proyectoId)
      .maybeSingle();
    if (error) {
      devError('pdfStorageService owner lookup:', error.message);
      return fallback;
    }
    const owner = (data as { user_id: string } | null)?.user_id;
    if (!owner) return fallback;
    ownerCache.set(proyectoId, owner);
    return owner;
  } catch {
    return fallback;
  }
}

/** Ruta del objeto: userId/proyectoId(uuid)/planId.pdf. */
function objectPath(userId: string, proyectoId: string, planId: number): string {
  return `${userId}/${proyectoId}/${planId}.pdf`;
}

/**
 * Sube el PDF del plano al bucket `plan_pdfs` bajo la carpeta del dueño del proyecto.
 * Lanza `Error` (`'sin-sesion'` o error de Storage) para que el consumidor (`guardaConReintento`) reintente y avise en vez de dejar `cf_planos` sin archivo.
 * Ej: `uploadPlanPDF('uuid-p1', 501, archivoPdf)`.
 */
export async function uploadPlanPDF(proyectoId: string, planId: number, file: File): Promise<void> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw new Error('sin-sesion');
    const scope = { modulo: 'flow', proyectoId, userId: session.user.id } as const;
    const ruta = objectPath(await ownerDe(proyectoId, session.user.id), proyectoId, planId);
    assertWorkspaceWriteAccess(scope);

    const { error } = await supabase.storage.from(BUCKET).upload(ruta, file, {
      upsert: true,
      contentType: 'application/pdf',
    });
    if (error) rejectWorkspaceWrite(scope, error);
  } catch (e) {
    devError('pdfStorageService upload exception:', e);
    throw e instanceof Error ? e : new Error(String(e));
  }
}

/**
 * Descarga el PDF del plano desde `plan_pdfs` bajo la carpeta del dueño; devuelve `null` si no hay sesión, no existe o falla Storage (no lanza).
 * Ej: `downloadPlanPDF('uuid-p1', 501, 'Piso 1.pdf')` → `File | null`.
 */
export async function downloadPlanPDF(
  proyectoId: string,
  planId: number,
  name: string,
): Promise<File | null> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return null;

    const { data, error } = await supabase.storage
      .from(BUCKET)
      .download(objectPath(await ownerDe(proyectoId, session.user.id), proyectoId, planId));
    if (error || !data) {
      if (error) devError('pdfStorageService download:', error.message);
      return null;
    }
    return new File([data], name, { type: 'application/pdf' });
  } catch (e) {
    devError('pdfStorageService download exception:', e);
    return null;
  }
}

/** Ejecuta un borrado hasta 3 veces con espera creciente (`250 ms`, `500 ms`), contando tanto errores devueltos como excepciones de red; devuelve `false` al agotar intentos. */
async function conReintentos(op: () => Promise<string | null>): Promise<boolean> {
  for (let intento = 1; intento <= 3; intento++) {
    /* H-06 (remediación 2026-11-27): un RECHAZO transitorio de red también cuenta como
     * intento fallido y consume su reintento — antes un throw cortaba el bucle entero. */
    let err: string | null;
    try {
      err = await op();
    } catch (e) {
      if (e instanceof WorkspaceWritePausedError) return false;
      err = e instanceof Error ? e.message : String(e);
    }
    if (!err) return true;
    devError(`pdfStorageService delete (intento ${intento}/3):`, err);
    if (intento < 3) await new Promise((r) => setTimeout(r, 250 * intento));
  }
  return false;
}

/**
 * Borra la fila de metadatos del plano en `cf_planos` vía RPC (llamada a procedimiento remoto de Supabase) `delete_plano_meta` con 3 reintentos internos.
 * No lanza: devuelve `false` al agotar intentos (el consumidor debe avisar; el autosave con lista vacía nunca borra metadatos). Ej: `await deletePlanMeta(501)` → `true`.
 */
export async function deletePlanMeta(planId: number, proyectoId?: string | null): Promise<boolean> {
  try {
    const scope = { modulo: 'flow', proyectoId } as const;
    return await conReintentos(async () => {
      assertWorkspaceWriteAccess(scope);
      const { error } = await supabase.rpc('delete_plano_meta', { p_plano_id: planId });
      if (error) rejectWorkspaceWrite(scope, error);
      return null;
    });
  } catch (e) {
    devError('pdfStorageService deletePlanMeta exception:', e);
    return false;
  }
}

/**
 * Borra el binario PDF en `plan_pdfs` (pareja de `deletePlanMeta`) con 3 reintentos internos.
 * No lanza: devuelve `false` sin sesión o al agotar intentos para que la UI avise al usuario. Ej: `await deletePlanPDF('uuid-p1', 501)` → `true`.
 */
export async function deletePlanPDF(proyectoId: string, planId: number): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return false;
    const scope = { modulo: 'flow', proyectoId, userId: session.user.id } as const;
    const ruta = objectPath(await ownerDe(proyectoId, session.user.id), proyectoId, planId);
    return await conReintentos(async () => {
      assertWorkspaceWriteAccess(scope);
      const { error } = await supabase.storage.from(BUCKET).remove([ruta]);
      if (error) rejectWorkspaceWrite(scope, error);
      return null;
    });
  } catch (e) {
    devError('pdfStorageService delete exception:', e);
    return false;
  }
}
