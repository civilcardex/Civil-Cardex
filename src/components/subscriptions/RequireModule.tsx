import { useCallback, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { guardarIntencionNavegacion } from '../../lib/siteOrigins.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useAccesoSuscripcion } from '../../hooks/useSubscriptions.ts';
import type { MotivoAcceso } from '../../lib/subscriptions/accessState.ts';
import { SUSCRIPCIONES_ACTIVAS, type ModuloId } from '../../lib/subscriptions/catalog.ts';
import {
  getWorkspaceSaveStatus,
  setWorkspaceWriteAccess,
  WORKSPACE_SAVE_STATUS_CHANGED,
} from '../../lib/subscriptions/writeAccess.ts';
import WriteGuard from '../shared/WriteGuard.tsx';
import {
  esSplatAreaTrabajoValida,
  esUuid,
  proyectoDesdeRuta,
  rutaPerfil,
} from '../../lib/workspaceRoutes.ts';
import { getActiveProyectoId } from '../../modules/civilflow/services/storage/localStorage.ts';

interface Props {
  modulo: ModuloId;
  children: ReactNode;
}

/** Resuelve el proyecto a verificar: UUID de ruta (UUID: identificador único universal) válido; si no hay parámetro, primero el splat y luego el proyecto activo (solo si es un UUID válido); un UUID de ruta inválido devuelve undefined sin fallback. Sin ninguno, undefined y el acceso se juzga solo por la licencia del módulo. */
function proyectoParaAcceso(modulo: ModuloId, proyectoId?: string, splat?: string) {
  if (proyectoId) return esUuid(proyectoId) ? proyectoId : undefined;
  const desdeRuta = proyectoDesdeRuta(modulo, proyectoId, splat);
  // null = identificador inválido en la URL: nunca juzgar el acceso contra el activo.
  if (desdeRuta === null) return undefined;
  if (desdeRuta) return desdeRuta;
  try {
    const activo =
      modulo === 'flow'
        ? getActiveProyectoId()
        : window.localStorage.getItem('cm_proyecto_activo_id');
    if (activo && esUuid(activo)) return activo;
  } catch {
    // Un navegador sin acceso al almacenamiento puede seguir enlaces con el proyecto explícito.
  }
  return undefined;
}

function SpinnerVerificacion() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-sm text-on-surface-variant">
      <span role="status">Verificando suscripción...</span>
    </div>
  );
}

const AVISOS = {
  comprobando: 'Estamos verificando tu acceso. El guardado en la nube está en pausa.',
  no_disponible: 'No pudimos comprobar tu suscripción. El guardado en la nube está en pausa.',
  vencido: 'Tu acceso a este módulo venció. Renueva para continuar editando.',
  revocado: 'Ya no tienes acceso compartido a este proyecto.',
  excedente: 'Tu puesto quedó fuera del cupo de esta suscripción.',
  solo_lectura:
    'Tienes permiso para consultar este proyecto. El titular puede habilitar la edición.',
  sin_suscripcion: 'Este módulo requiere una suscripción vigente.',
} as const;

const AVISOS_GUARDADO = {
  saved: 'Los últimos cambios se confirmaron en la nube.',
  draft: 'Hay cambios pendientes guardados en este dispositivo.',
  'draft-failed': 'El último borrador no se pudo conservar en este dispositivo.',
} as const;

function suscribirEstadoGuardado(escuchar: () => void) {
  window.addEventListener(WORKSPACE_SAVE_STATUS_CHANGED, escuchar);
  return () => window.removeEventListener(WORKSPACE_SAVE_STATUS_CHANGED, escuchar);
}

function mostrarMotivo(motivo: MotivoAcceso | undefined, conProyecto: boolean) {
  if (!motivo || motivo === 'activo' || motivo === 'sistema_apagado') {
    return conProyecto ? 'revocado' : 'sin_suscripcion';
  }
  return motivo;
}

/** Distingue la licencia del módulo (`acceso`, o sistema apagado) del permiso del proyecto (`puede_leer`/`puede_editar`): con lectura autorizada la vista queda navegable aunque no haya edición (WriteGuard bloquea la edición y la BD es el candado real).
 *  Mientras la verificación no confirma, la escritura queda en pausa (`checking`); al confirmar se fija `allowed`/`denied` por módulo y por proyecto.
 *  Ej: licencia vigente + permiso de solo lectura → se consulta, no se guarda. */
function ConfirmarAcceso({
  modulo,
  children,
  userId,
  proyectoId,
}: Props & { userId: string; proyectoId?: string }) {
  const pausarEscritura = useCallback(() => {
    setWorkspaceWriteAccess({ modulo, userId }, 'checking');
    if (proyectoId) setWorkspaceWriteAccess({ modulo, userId, proyectoId }, 'checking');
  }, [modulo, userId, proyectoId]);
  const { estadoAcceso, detalle, pruebaIndividual, reintentar } = useAccesoSuscripcion({
    userId,
    modulo,
    proyectoId,
    pausarEscritura,
  });
  const fila = detalle?.modulos[modulo];
  const permiso = detalle?.proyecto;
  const sistemaApagado = detalle?.sistema_activo === false && !pruebaIndividual;
  const accesoModulo = sistemaApagado || fila?.acceso === true;
  const puedeLeer = proyectoId ? permiso?.puede_leer === true : accesoModulo;
  const puedeEditar = accesoModulo && (!proyectoId || permiso?.puede_editar === true);

  useLayoutEffect(() => {
    if (estadoAcceso !== 'verificado') {
      pausarEscritura();
      return;
    }
    if (proyectoId) {
      setWorkspaceWriteAccess({ modulo, userId, proyectoId }, puedeEditar ? 'allowed' : 'denied');
    }
    setWorkspaceWriteAccess({ modulo, userId }, accesoModulo ? 'allowed' : 'denied');
  }, [
    detalle,
    estadoAcceso,
    puedeEditar,
    accesoModulo,
    pausarEscritura,
    modulo,
    userId,
    proyectoId,
  ]);

  const guardarEstado = useCallback(
    () => getWorkspaceSaveStatus({ modulo, userId, proyectoId }),
    [modulo, userId, proyectoId],
  );
  const guardado = useSyncExternalStore(suscribirEstadoGuardado, guardarEstado, () => null);

  if (estadoAcceso === 'comprobando' && !detalle) return <SpinnerVerificacion />;
  if (estadoAcceso === 'verificado' && !proyectoId && !puedeLeer) {
    const tipo = fila?.motivo === 'vencido' ? '&tipo=renovacion' : '';
    return <Navigate to={`/pricing?modulo=${modulo}${tipo}`} replace />;
  }

  const aviso =
    estadoAcceso !== 'verificado'
      ? estadoAcceso
      : puedeEditar && puedeLeer
        ? null
        : mostrarMotivo(
            puedeLeer && accesoModulo ? permiso?.motivo : (permiso?.motivo ?? fila?.motivo),
            !!proyectoId,
          );
  const puedeRenovar = aviso === 'vencido' || aviso === 'sin_suscripcion';

  return (
    <>
      {aviso && (
        <div className="space-y-2 border-b border-outline-variant p-3 text-center text-sm">
          <p role={aviso === 'comprobando' ? 'status' : 'alert'}>{AVISOS[aviso]}</p>
          {guardado && <p role="status">{AVISOS_GUARDADO[guardado]}</p>}
          {aviso === 'no_disponible' && (
            <button
              type="button"
              className="rounded border border-outline-variant px-4 py-2 text-primary"
              onClick={reintentar}
            >
              Reintentar
            </button>
          )}
          {puedeRenovar && (
            <Link
              className="mx-2 text-primary underline"
              to={`/pricing?modulo=${modulo}&tipo=renovacion`}
            >
              Renovar suscripción
            </Link>
          )}
          {!puedeLeer && (
            <Link className="mx-2 text-primary underline" to={rutaPerfil()}>
              Volver al perfil
            </Link>
          )}
        </div>
      )}
      {puedeLeer && (
        // H-03: `inert` SOLO mientras la verificación está en vuelo. Con lectura
        // autorizada (aunque no haya edición: lector, vencido) el proyecto queda
        // navegable; WriteGuard bloquea la edición y la BD sigue siendo el candado real.
        // Lectura revocada = puedeLeer false → la vista ni se monta.
        <WriteGuard puedeEditar={puedeEditar}>
          <div className="contents" inert={estadoAcceso !== 'verificado'}>
            {children}
          </div>
        </WriteGuard>
      )}
    </>
  );
}

/** ¿La ruta trae UUID inválido o combo incompatible? Ej: /flow/no-uuid → true (banner, nunca editor). Delega en el validador compartido de siteOrigins (lo mismo que el resolvedor y el parser). */
function enlaceInvalido(modulo: ModuloId, proyectoId?: string, splat?: string): boolean {
  return !esSplatAreaTrabajoValida(modulo, proyectoId, splat);
}

/** Banner estable ante enlace inválido (UUID falso o combo incompatible): sin editor ni redirección silenciosa al activo. Ej: /flow/abc → «El enlace no es válido». */
function EnlaceInvalido() {
  return (
    <div className="grid min-h-[60vh] place-items-center p-6 text-center">
      <div className="space-y-3">
        <p role="alert" className="text-sm text-on-surface">
          El enlace no es válido o está incompleto. No se abrió ningún proyecto.
        </p>
        <Link className="text-primary underline" to={rutaPerfil()}>
          Volver al perfil
        </Link>
      </div>
    </div>
  );
}

/** Comprueba la vigencia al entrar y detiene guardados si el proyecto pierde permiso. Ej: un puesto vencido retira el proyecto compartido. */
export default function RequireModule({ modulo, children }: Props) {
  const { user, loading } = useAuth();
  const { pathname, search, hash } = useLocation();
  const { proyectoId, '*': splat } = useParams<{ proyectoId?: string; '*': string }>();
  if (!SUSCRIPCIONES_ACTIVAS) {
    // Pep-talking de suscripción apagado: la sesión sigue exigiéndose fuera del visor (ProtectedRoute).
    if (!loading && !user && !enlaceInvalido(modulo, proyectoId, splat)) {
      guardarIntencionNavegacion(`${pathname}${search}${hash}`);
      return <Navigate to="/login" replace />;
    }
    if (enlaceInvalido(modulo, proyectoId, splat)) return <EnlaceInvalido />;
    return <>{children}</>;
  }
  if (loading) return <SpinnerVerificacion />;
  if (!user) {
    guardarIntencionNavegacion(`${pathname}${search}${hash}`);
    return <Navigate to="/login" replace />;
  }
  if (enlaceInvalido(modulo, proyectoId, splat)) return <EnlaceInvalido />;
  const proyecto = proyectoParaAcceso(modulo, proyectoId, splat);
  return (
    <ConfirmarAcceso
      key={`${user.id}:${modulo}:${proyecto ?? ''}`}
      userId={user.id}
      modulo={modulo}
      proyectoId={proyecto}
    >
      {children}
    </ConfirmarAcceso>
  );
}
