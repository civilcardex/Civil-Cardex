import { hayRespaldoLegado, loadFromIdb, saveToIdb } from './storage/idb.ts';
import {
  cmPendientesDe,
  cmPresupuestosPendientesDe,
  fijarBaseCm,
  loadFromSupabase,
  saveToSupabase,
  superponerColecciones,
  superponerPresupuestos,
} from './storage/rpc.ts';
import { captureCmScope, cmScopeKey, type CmStorageScope } from './storage/session.ts';
import type { CivilManagerState } from './types.ts';
import {
  getWorkspaceWriteAccess,
  notifyWorkspaceWriteRejected,
  reportWorkspaceSave,
  type WorkspaceWriteScope,
} from '../../lib/subscriptions/writeAccess.ts';

export { defaultState, migrateState } from './storage/serialize.ts';

const saveQueues = new Map<string, Promise<void>>();
const latestDrafts = new Map<string, CivilManagerState>();

/** Deja el borrador en disco antes del guardado diferido. Registra su ALCANCE (H-01): las
 *  colecciones que difieren de la base confirmada — la recuperación las superpone sobre el
 *  servidor en vez de pisarlo entero. Devuelve false si IndexedDB falló (H-04): el llamador
 *  avisa de verdad que la copia local quedó desactualizada. */
export async function saveCmDraft(
  scope: CmStorageScope,
  state: CivilManagerState,
): Promise<boolean> {
  const key = cmScopeKey(scope);
  latestDrafts.set(key, state);
  const alcance = cmPendientesDe(scope, state);
  return saveToIdb(scope, state, null, true, alcance, cmPresupuestosPendientesDe(scope, state));
}

/** Borrador de SALIDA (H-02): pending solo si quedan colecciones sin confirmar contra la
 *  base — salir tras un guardado aceptado NO vuelve a marcar pendiente lo confirmado.
 *  Registra el alcance igual que saveCmDraft. @throws si IndexedDB falla: el llamador
 *  conserva la señal de error. */
export async function guardarCmSalida(
  scope: CmStorageScope,
  state: CivilManagerState,
): Promise<void> {
  const alcance = cmPendientesDe(scope, state);
  const acceso: WorkspaceWriteScope = { modulo: 'manage', ...scope };
  const ok = await saveToIdb(
    scope,
    state,
    null,
    alcance.length > 0,
    alcance,
    cmPresupuestosPendientesDe(scope, state),
  );
  if (alcance.length > 0) reportWorkspaceSave(acceso, 'manager', ok ? 'draft' : 'draft-failed');
  if (!ok) throw new Error('IndexedDB rechazó la escritura del borrador de salida.');
}

/** ¿Existe el respaldo legado de la era sin proyecto? (aviso one-shot, H-08). */
export const hayRespaldoAnterior = hayRespaldoLegado;

/** Recupera el estado del proyecto: borrador pendiente SUPERPUESTO sobre el servidor (H-01)
 *  cuando trae alcance registrado — colecciones y/o presupuestos por ID se componen sobre el
 *  remoto (lo del alcance viene del borrador, lo que otro cliente guardó sobrevive). Borrador
 *  LEGADO (sin alcance) se recupera entero, como siempre. La base confirmada es SIEMPRE lo
 *  del servidor. */
export async function civilManagerLoad(scope: CmStorageScope): Promise<CivilManagerState | null> {
  const draft = await loadFromIdb(scope);
  let remote: Awaited<ReturnType<typeof loadFromSupabase>>;
  try {
    remote = await loadFromSupabase(scope);
  } catch (error) {
    if (!draft) throw error;
    fijarBaseCm(scope, null); // sin base: el próximo guardado envía el estado completo
    return draft.state;
  }
  if (!remote) throw new Error('Proyecto no encontrado o sin acceso.');
  fijarBaseCm(scope, remote.state);
  if (draft?.pending) {
    // H-01 MIXTO: el borrador de IDB (IndexedDB) puede traer alcance por colecciones Y por ID de
    // presupuestos a la vez; se componen sobre el remoto de CM (Civil Manager) — colecciones
    // primero, presupuestos por ID encima (lo ajeno sobrevive y un borrado local no revive).
    const conPresupuestos =
      !!draft.presupuestos &&
      (draft.presupuestos.editados.length > 0 || draft.presupuestos.eliminados.length > 0);
    if (draft.scope || conPresupuestos) {
      let mezcla = remote.state;
      if (draft.scope) {
        // Con la capa por ID activa, 'presupuestos' NO viaja en el copiado grueso por clave:
        // su lista fina (editados/eliminados por ID) se aplica encima del remoto y es la que manda.
        const claves = conPresupuestos
          ? draft.scope.filter((k) => k !== 'presupuestos')
          : draft.scope;
        mezcla = superponerColecciones(mezcla, draft.state, claves);
      }
      if (draft.presupuestos && conPresupuestos)
        mezcla = superponerPresupuestos(mezcla, draft.state, draft.presupuestos);
      return mezcla;
    }
    return draft.state; // legado: sin alcance registrado, estado entero del borrador
  }
  await saveToIdb(scope, remote.state, null, false);
  return remote.state;
}

/** Devuelve el borrador aún en espera de confirmar. Ej: después de renovar se reanuda el proyecto con sus insumos locales. */
export function cmDraftPendiente(scope: CmStorageScope): CivilManagerState | null {
  const draft = latestDrafts.get(cmScopeKey(scope));
  return draft && cmPendientesDe(scope, draft).length > 0 ? draft : null;
}

/** Encola el guardado con el proyecto capturado al editar, incluso si cambia la ruta.
 *  El delta parcial se calcula contra la base confirmada AL EJECUTAR (H-01, dentro del RPC). */
export async function civilManagerSave(
  state: CivilManagerState,
  capturedScope?: CmStorageScope,
): Promise<void> {
  const scope = capturedScope ?? (await captureCmScope());
  if (!scope) return;
  const acceso: WorkspaceWriteScope = { modulo: 'manage', ...scope };
  const key = cmScopeKey(scope);
  const job = (saveQueues.get(key) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      // LWW (ped. usuario 2026-11-24): sin reloj — el borrador local SIEMPRE pisa la nube.
      const enVuelo = latestDrafts.get(key) ?? state;
      const local = await saveToIdb(
        scope,
        enVuelo,
        null,
        true,
        cmPendientesDe(scope, enVuelo),
        cmPresupuestosPendientesDe(scope, enVuelo),
      );
      if (getWorkspaceWriteAccess(acceso) !== 'allowed') {
        reportWorkspaceSave(acceso, 'manager', local ? 'draft' : 'draft-failed');
        if (!local) {
          throw new Error(
            'El guardado en la nube está pausado y no se pudo conservar el borrador en este dispositivo.',
          );
        }
        return;
      }
      await saveToSupabase(state, scope).catch((error) => {
        reportWorkspaceSave(acceso, 'manager', local ? 'draft' : 'draft-failed');
        notifyWorkspaceWriteRejected(acceso, error);
        if (local === false)
          throw new Error('No se pudo guardar en nube ni en el navegador.', { cause: error });
        throw error;
      });
      const latest = latestDrafts.get(key);
      const final = latest ?? state;
      const pendientes = cmPendientesDe(scope, final);
      const finalLocal = await saveToIdb(
        scope,
        final,
        null,
        pendientes.length > 0,
        pendientes,
        cmPresupuestosPendientesDe(scope, final),
      );
      reportWorkspaceSave(
        acceso,
        'manager',
        pendientes.length === 0 ? 'saved' : finalLocal ? 'draft' : 'draft-failed',
      );
      if (latest === state && latestDrafts.get(key) === state) latestDrafts.delete(key);
    });
  saveQueues.set(key, job);
  try {
    await job;
  } finally {
    if (saveQueues.get(key) === job) saveQueues.delete(key);
  }
}
