import { filasPendientesDe } from './storage/budgetChanges.ts';
import { loadFromIdb, saveToIdb } from './storage/idb.ts';
import {
  CLAVES_CM,
  cmPatchDePresupuestos,
  cmPendientesDe,
  cmPresupuestosPendientesDe,
  fijarBaseCm,
  loadFromSupabase,
  saveToSupabase,
  superponerColecciones,
  superponerPresupuestos,
  alcanceRecuperadoDe,
  limpiarAlcanceRecuperado,
  marcarBorradorSinBase,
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

const saveQueues = new Map<string, Promise<CivilManagerState | null>>();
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
  return saveToIdb(
    scope,
    state,
    null,
    true,
    alcance,
    cmPresupuestosPendientesDe(scope, state),
    filasPendientesDe(scope, state, alcance),
  );
}

/** Borrador de SALIDA (H-02): pending solo si quedan colecciones/presupuestos sin confirmar
 *  contra la base — salir tras un guardado aceptado NO vuelve a marcar pendiente lo confirmado.
 *  Registra el draft ANTES del snapshot (salir antes de los 300 ms del timer no esconde esa
 *  edición): una confirmación tardía del guardado anterior ya no pisa el snapshot con el
 *  estado viejo, porque el reciente quedó en `latestDrafts`. Registra el alcance igual que
 *  saveCmDraft. @throws si IndexedDB falla: el llamador conserva la señal de error. */
export async function guardarCmSalida(
  scope: CmStorageScope,
  state: CivilManagerState,
): Promise<void> {
  latestDrafts.set(cmScopeKey(scope), state);
  const alcance = cmPendientesDe(scope, state);
  const presupuestos = cmPresupuestosPendientesDe(scope, state);
  const pendiente =
    alcance.length > 0 || presupuestos.editados.length > 0 || presupuestos.eliminados.length > 0;
  const acceso: WorkspaceWriteScope = { modulo: 'manage', ...scope };
  const ok = await saveToIdb(
    scope,
    state,
    null,
    pendiente,
    alcance,
    presupuestos,
    filasPendientesDe(scope, state, alcance),
  );
  if (pendiente) reportWorkspaceSave(acceso, 'manager', ok ? 'draft' : 'draft-failed');
  if (!ok) throw new Error('IndexedDB rechazó la escritura del borrador de salida.');
}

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
    // Sin lectura remota se descarta la base obsoleta y se conserva
    // el alcance del borrador para reconciliarlo cuando la red vuelva.
    const conPresupuestos =
      !!draft.presupuestos &&
      (draft.presupuestos.editados.length > 0 || draft.presupuestos.eliminados.length > 0);
    const claves = draft.scope
      ? conPresupuestos
        ? draft.scope.filter((k) => k !== 'presupuestos')
        : draft.scope
      : conPresupuestos
        ? []
        : null;
    fijarBaseCm(scope, null);
    marcarBorradorSinBase(
      scope,
      draft.state,
      claves,
      conPresupuestos ? draft.presupuestos : null,
      draft.filas,
    );
    return draft.state;
  }
  if (!remote) throw new Error('Proyecto no encontrado o sin acceso.');
  fijarBaseCm(scope, remote.state);
  // Una carga exitosa sin borrador pendiente deja el alcance recuperado sin sentido.
  limpiarAlcanceRecuperado(scope);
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
        mezcla = superponerColecciones(mezcla, draft.state, claves, draft.filas);
      }
      if (draft.presupuestos && conPresupuestos)
        mezcla = superponerPresupuestos(mezcla, draft.state, draft.presupuestos);
      limpiarAlcanceRecuperado(scope); // ya conciliado contra el servidor
      return mezcla;
    }
    return draft.state; // Legado sin alcance: conservar el contrato de captura completa.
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
 *  El delta parcial se calcula contra la base confirmada AL EJECUTAR (H-01, dentro del RPC).
 *  Devuelve el estado conciliado contra el servidor (con lo remoto recuperado) para que el
 *  llamador lo adopte; `null` si no hubo conciliación o llegó una edición posterior. */
export async function civilManagerSave(
  state: CivilManagerState,
  capturedScope?: CmStorageScope,
): Promise<CivilManagerState | null> {
  const scope = capturedScope ?? (await captureCmScope());
  if (!scope) return null;
  const acceso: WorkspaceWriteScope = { modulo: 'manage', ...scope };
  const key = cmScopeKey(scope);
  const job = (saveQueues.get(key) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      // LWW (ped. usuario 2026-11-24): sin reloj — el borrador local SIEMPRE pisa la nube.
      let enVuelo = latestDrafts.get(key) ?? state;
      let aGuardar = state;
      let conciliado: CivilManagerState | null = null;
      const alcance = alcanceRecuperadoDe(scope);
      if (alcance) {
        // Borrador recuperado sin remoto: releer la base y superponer lo editado. El alcance
        // registrado es una foto; se le SUMAN las colecciones/IDs que cambiaron desde ella
        // (ediciones hechas después de recuperar) para que el primer guardado no las pierda.
        let remoto: Awaited<ReturnType<typeof loadFromSupabase>> = null;
        try {
          remoto = await loadFromSupabase(scope);
        } catch {
          remoto = null;
        }
        // saveCmDraft pudo llegar durante la espera: se concilia contra el ÚLTIMO borrador,
        // también si la relectura falló (si no, A pisa B en memoria y, al conciliar, en IDB).
        enVuelo = latestDrafts.get(key) ?? enVuelo;
        const claves = new Set(alcance.claves);
        for (const k of CLAVES_CM) {
          if (k === 'presupuestos') continue;
          if (
            JSON.stringify((enVuelo as unknown as Record<string, unknown>)[k]) !==
            JSON.stringify((alcance.base as unknown as Record<string, unknown>)[k])
          )
            claves.add(k);
        }
        let presupuestos = alcance.presupuestos;
        if (JSON.stringify(enVuelo.presupuestos) !== JSON.stringify(alcance.base.presupuestos)) {
          const patch = cmPatchDePresupuestos(
            enVuelo.presupuestos as unknown as Record<string, unknown>[],
            alcance.base.presupuestos as unknown as Record<string, unknown>[],
          );
          presupuestos = {
            editados: [
              ...new Set([
                ...(presupuestos?.editados ?? []),
                ...patch.upserts.map((p) => String(p.id)),
              ]),
            ],
            eliminados: [...new Set([...(presupuestos?.eliminados ?? []), ...patch.deleteIds])],
          };
        }
        const hayPresupuestos =
          !!presupuestos &&
          (presupuestos.editados.length > 0 || presupuestos.eliminados.length > 0);
        if (!remoto || (claves.size === 0 && !hayPresupuestos)) {
          latestDrafts.set(key, enVuelo); // sigue visible como pendiente
          reportWorkspaceSave(acceso, 'manager', 'draft');
          return null;
        }
        if (hayPresupuestos) claves.delete('presupuestos'); // manda la capa por ID
        fijarBaseCm(scope, remoto.state);
        conciliado = superponerColecciones(
          remoto.state,
          enVuelo,
          [...claves],
          filasPendientesDe(scope, enVuelo, [...claves]),
        );
        if (hayPresupuestos)
          conciliado = superponerPresupuestos(conciliado, enVuelo, presupuestos!);
        enVuelo = conciliado;
        aGuardar = conciliado;
        latestDrafts.set(key, enVuelo);
        limpiarAlcanceRecuperado(scope);
      }
      const pendientesLocales = cmPendientesDe(scope, enVuelo);
      const local = await saveToIdb(
        scope,
        enVuelo,
        null,
        true,
        pendientesLocales,
        cmPresupuestosPendientesDe(scope, enVuelo),
        filasPendientesDe(scope, enVuelo, pendientesLocales),
      );
      if (getWorkspaceWriteAccess(acceso) !== 'allowed') {
        reportWorkspaceSave(acceso, 'manager', local ? 'draft' : 'draft-failed');
        if (!local) {
          throw new Error(
            'El guardado en la nube está pausado y no se pudo conservar el borrador en este dispositivo.',
          );
        }
        return conciliado && latestDrafts.get(key) === conciliado ? conciliado : null;
      }
      await saveToSupabase(aGuardar, scope).catch((error) => {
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
        filasPendientesDe(scope, final, pendientes),
      );
      reportWorkspaceSave(
        acceso,
        'manager',
        pendientes.length === 0 ? 'saved' : finalLocal ? 'draft' : 'draft-failed',
      );
      if (latest === state && latestDrafts.get(key) === state) latestDrafts.delete(key);
      // Solo se devuelve el conciliado si sigue siendo el borrador vigente: si llegó una
      // edición posterior (latestDrafts ya es otro estado), el llamador NO debe pisarla.
      return conciliado && latestDrafts.get(key) === conciliado ? conciliado : null;
    });
  saveQueues.set(key, job);
  try {
    return await job;
  } finally {
    if (saveQueues.get(key) === job) saveQueues.delete(key);
  }
}
