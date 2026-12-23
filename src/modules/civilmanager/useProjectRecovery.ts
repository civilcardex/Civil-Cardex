/**
 * Recuperación de borradores CM (CivilManager): reanuda el guardado cuando vuelve el permiso
 * de escritura y conserva la última edición en IDB al salir o desmontar el proyecto.
 * Ej: cerrar la pestaña dispara `guardarCmSalida` antes de liberar la base confirmada.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { devError } from '../../utils/devError.ts';
import { emitErrorGuardado } from '../../utils/saveToCloud.ts';
import {
  getWorkspaceSaveStatus,
  getWorkspaceWriteAccess,
  WORKSPACE_WRITE_ACCESS_CHANGED,
  type WorkspaceWriteChange,
} from '../../lib/subscriptions/writeAccess.ts';
import { civilManagerSave, cmDraftPendiente, guardarCmSalida } from './storage.ts';
import { liberarBaseCm } from './storage/rpc.ts';
import type { CmStorageScope } from './storage/session.ts';
import type { CivilManagerState } from './types.ts';

/** Datos del estado de proyecto que `useProjectRecovery` necesita para reanudar y hacer flush. */
export interface ProjectRecoveryOptions {
  scopeRef: RefObject<CmStorageScope | null>;
  hydratedState: RefObject<CivilManagerState | null>;
  ultimoEstado: RefObject<CivilManagerState>;
  sincronizarConciliado: (
    devuelto: CivilManagerState | null,
    desde: CivilManagerState,
    scope: CmStorageScope,
  ) => void;
}

/**
 * Cuando vuelve el permiso de escritura reanuda el borrador pendiente y, al salir, guarda la
 * última edición en IDB con `guardarCmSalida` y libera la base confirmada en memoria.
 * Ej: cierre de pestaña con cambios sin confirmar → `guardarCmSalida(scope, state)`.
 */
export function useProjectRecovery({
  scopeRef,
  hydratedState,
  ultimoEstado,
  sincronizarConciliado,
}: ProjectRecoveryOptions): void {
  /**
   * Reintenta el guardado de un borrador pendiente si el permiso volvió; adopta el estado
   * conciliado solo si no hubo ediciones posteriores.
   * Ej: tras renovar la suscripción sube `cmDraftPendiente(scope)`.
   */
  const reanudarBorrador = useCallback(
    (scope: CmStorageScope) => {
      const permiso = { modulo: 'manage', ...scope } as const;
      if (getWorkspaceWriteAccess(permiso) !== 'allowed') return;
      const estado = getWorkspaceSaveStatus(permiso);
      if (estado !== 'draft') return;
      const borrador = cmDraftPendiente(scope);
      if (!borrador) return;
      civilManagerSave(borrador, scope)
        .then((devuelto) => sincronizarConciliado(devuelto, borrador, scope))
        .catch((e) => {
          devError('CivilManagerContext reanudar borrador:', e);
          emitErrorGuardado('civilmanager', e instanceof Error ? e.message : String(e));
        });
    },
    [sincronizarConciliado],
  );

  /** Libera la base confirmada del scope abierto al desmontar el proyecto. */
  const liberarBaseActual = useCallback((): void => {
    const scope = scopeRef.current;
    if (scope) liberarBaseCm(scope);
  }, [scopeRef]);

  /* FLUSH al salir (H-02): desmontar y pagehide comparten UNA escritura idempotente por
   * estado; el borrador solo se marca pendiente si quedan colecciones sin confirmar contra
   * la base. Si IndexedDB falla, se conserva la señal de error (no se afirma que quedó). */
  const flushHechoDe = useRef<CivilManagerState | null>(null);
  useEffect(() => {
    const flush = () => {
      const scope = scopeRef.current;
      const st = ultimoEstado.current;
      if (!scope || st === hydratedState.current || flushHechoDe.current === st) return;
      flushHechoDe.current = st;
      guardarCmSalida(scope, st).catch((e) => {
        devError('CivilManagerContext flush al salir:', e);
        emitErrorGuardado(
          'civilmanager',
          'No se pudo conservar el borrador local al salir: la última edición puede no quedar en este dispositivo.',
        );
      });
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
      // Al cerrar el proyecto se libera la copia confirmada en memoria (al reabrir se
      // recarga del servidor); el borrador pendiente y el alcance recuperado quedan intactos.
      liberarBaseActual();
    };
  }, [scopeRef, hydratedState, ultimoEstado, liberarBaseActual]);

  useEffect(() => {
    function revalidado(evento: Event) {
      const alcance = (evento as CustomEvent<WorkspaceWriteChange>).detail;
      const scope = scopeRef.current;
      if (
        !scope ||
        alcance?.modulo !== 'manage' ||
        !alcance.restaurado ||
        (alcance.userId && alcance.userId !== scope.userId) ||
        (alcance.proyectoId && alcance.proyectoId !== scope.proyectoId)
      ) {
        return;
      }
      reanudarBorrador(scope);
    }
    window.addEventListener(WORKSPACE_WRITE_ACCESS_CHANGED, revalidado);
    return () => window.removeEventListener(WORKSPACE_WRITE_ACCESS_CHANGED, revalidado);
  }, [reanudarBorrador, scopeRef]);
}
