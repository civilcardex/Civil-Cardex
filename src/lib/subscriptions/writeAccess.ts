/** Decisión de escritura por alcance (módulo+cuenta+proyecto): `allowed` escribe, `checking` pausa sin confirmar y `denied` bloquea; combina la licencia del módulo con el permiso del proyecto. */
export type WorkspaceWriteDecision = 'allowed' | 'checking' | 'denied';
export type WorkspaceSaveStatus = 'saved' | 'draft' | 'draft-failed';

export interface WorkspaceWriteScope {
  modulo: 'flow' | 'manage';
  proyectoId?: string | null;
  userId?: string | null;
}

export type WorkspaceWriteChange = WorkspaceWriteScope & { restaurado: boolean };

export const WORKSPACE_WRITE_REJECTED = 'civilcardex:workspace-write-rejected';
export const WORKSPACE_WRITE_ACCESS_CHANGED = 'civilcardex:workspace-write-access-changed';
export const WORKSPACE_SAVE_STATUS_CHANGED = 'civilcardex:workspace-save-status-changed';

const decisiones = new Map<string, WorkspaceWriteDecision>();
const confirmadas = new Map<string, WorkspaceWriteDecision>();
const guardados = new Map<string, Map<string, WorkspaceSaveStatus>>();
const cuentas = new Map<WorkspaceWriteScope['modulo'], string | null>();

function cuentaDe(scope: WorkspaceWriteScope): string | null {
  return scope.userId ?? cuentas.get(scope.modulo) ?? null;
}

function clave(scope: WorkspaceWriteScope): string {
  return JSON.stringify([scope.modulo, cuentaDe(scope), scope.proyectoId ?? null]);
}

function emitir(
  evento: string,
  scope: WorkspaceWriteScope,
  detalle?: { restaurado: boolean },
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(evento, { detail: { ...scope, userId: cuentaDe(scope), ...detalle } }),
  );
}

/** Fija el permiso de escritura conocido para la cuenta y el proyecto. Ej: un editor revocado pasa a `denied`. */
export function setWorkspaceWriteAccess(
  scope: WorkspaceWriteScope,
  decision: WorkspaceWriteDecision,
): void {
  if (!scope.proyectoId && scope.userId !== undefined) {
    cuentas.set(scope.modulo, scope.userId);
  }
  const id = clave(scope);
  if (decisiones.get(id) === decision) return;
  const restaurado = decision === 'allowed' && confirmadas.get(id) === 'denied';
  if (decision !== 'checking') confirmadas.set(id, decision);
  decisiones.set(id, decision);
  emitir(WORKSPACE_WRITE_ACCESS_CHANGED, scope, { restaurado });
}

/** Consulta el permiso al ejecutar un guardado en cola. Ej: una licencia vencida impide subir trazos pendientes. */
export function getWorkspaceWriteAccess(scope: WorkspaceWriteScope): WorkspaceWriteDecision {
  const actual = cuentas.get(scope.modulo);
  if (actual !== undefined && scope.userId && actual !== scope.userId) return 'denied';
  const modulo = decisiones.get(clave({ ...scope, proyectoId: null }));
  const proyecto = decisiones.get(clave(scope));
  if (modulo === 'denied' || proyecto === 'denied') return 'denied';
  if (modulo === 'checking' || proyecto === 'checking') return 'checking';
  return 'allowed';
}

/** Comprueba que la ruta verificó el proyecto antes de recuperar contenido protegido. */
export function hasConfirmedProjectWriteAccess(scope: WorkspaceWriteScope): boolean {
  return decisiones.get(clave(scope)) === 'allowed' && getWorkspaceWriteAccess(scope) === 'allowed';
}

export class WorkspaceWritePausedError extends Error {
  constructor() {
    super('Guardado en la nube pausado porque el permiso de edición no está disponible.');
  }
}

/** Guard de guardado: si la decisión del alcance no es `allowed`, lanza WorkspaceWritePausedError (pausa de escritura) en vez de subir cambios. Ej: una licencia vencida detiene la cola de guardado. */
export function assertWorkspaceWriteAccess(scope: WorkspaceWriteScope): void {
  if (getWorkspaceWriteAccess(scope) !== 'allowed') throw new WorkspaceWritePausedError();
}

/** Devuelve el resultado más restrictivo de las copias de un proyecto. Ej: un piso pendiente prevalece sobre otro ya confirmado. */
export function getWorkspaceSaveStatus(
  scope: WorkspaceWriteScope,
  origen?: string,
): WorkspaceSaveStatus | null {
  const estados = guardados.get(clave(scope));
  if (origen !== undefined) return estados?.get(origen) ?? null;
  if (!estados?.size) return null;
  const valores = [...estados.values()];
  if (valores.includes('draft-failed')) return 'draft-failed';
  if (valores.includes('draft')) return 'draft';
  return 'saved';
}

/** Registra la salida de un guardado para el aviso abierto en la ruta. Ej: la nube rechazó el piso 501 y quedó una copia local. */
export function reportWorkspaceSave(
  scope: WorkspaceWriteScope,
  origen: string,
  estado: WorkspaceSaveStatus,
): void {
  if (!cuentaDe(scope)) return;
  const id = clave(scope);
  if (!decisiones.has(id) && !decisiones.has(clave({ ...scope, proyectoId: null }))) return;
  const estados = guardados.get(id) ?? new Map<string, WorkspaceSaveStatus>();
  if (estados.get(origen) === estado) return;
  estados.set(origen, estado);
  guardados.set(id, estados);
  emitir(WORKSPACE_SAVE_STATUS_CHANGED, scope);
}

/** Solicita una nueva verificación al recibir un rechazo de permisos de la nube. Ej: `suscripcion_requerida` pausa los intentos siguientes. */
export function notifyWorkspaceWriteRejected(scope: WorkspaceWriteScope, error: unknown): boolean {
  const respuesta = error as {
    code?: unknown;
    message?: unknown;
    status?: unknown;
    statusCode?: unknown;
  } | null;
  const mensaje = typeof error === 'string' ? error : respuesta?.message;
  const rechazo =
    respuesta?.code === '42501' ||
    [respuesta?.status, respuesta?.statusCode].some((valor) => Number(valor) === 403) ||
    (typeof mensaje === 'string' &&
      /\b(?:suscripcion_requerida|no_autorizado|row.level security|permission denied)\b/i.test(
        mensaje,
      ));
  if (!rechazo) return false;
  if (!decisiones.has(clave(scope)) && !decisiones.has(clave({ ...scope, proyectoId: null }))) {
    return false;
  }
  if (getWorkspaceWriteAccess(scope) === 'allowed') {
    setWorkspaceWriteAccess(scope, 'checking');
  }
  emitir(WORKSPACE_WRITE_REJECTED, scope);
  return true;
}

/** Traduce un rechazo de la nube a pausa de escritura: si es de permiso reconocido para este alcance lanza WorkspaceWritePausedError; si no, relanza el error original. Ej: `suscripcion_requerida` pausa los reintentos siguientes. */
export function rejectWorkspaceWrite(
  scope: WorkspaceWriteScope,
  error: { message: string },
): never {
  if (notifyWorkspaceWriteRejected(scope, error)) throw new WorkspaceWritePausedError();
  throw new Error(error.message);
}
