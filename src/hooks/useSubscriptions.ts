import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  demoraHastaCambio,
  leerDetalleAcceso,
  MODULOS_CON_SUSCRIPCION,
  type DetalleAcceso,
} from '../lib/subscriptions/accessState.ts';
import { SUSCRIPCIONES_ACTIVAS, type ModuloId } from '../lib/subscriptions/catalog.ts';
import {
  EV_SUSCRIPCIONES,
  leerSuscripciones,
  type SuscripcionRow,
} from '../lib/subscriptions/subscriptionsService.ts';
import { WORKSPACE_WRITE_REJECTED } from '../lib/subscriptions/writeAccess.ts';

type EstadoConsulta = 'comprobando' | 'verificado' | 'no_disponible';

interface ConsultaAcceso {
  clave: string;
  estado: EstadoConsulta;
  detalle: DetalleAcceso | null;
}

interface AlcanceAcceso {
  userId: string | null;
  modulo?: ModuloId;
  proyectoId?: string;
  pausarEscritura?: () => void;
}

/** Última verificación permitida y confirmada por alcance (usuario+módulo+proyecto) en esta pestaña: al reentrar al mismo alcance la vista abre sin el spinner de «Verificando suscripción…» y revalida en silencio.
 *  La verificación a pantalla completa ocurre solo en la primera apertura de cada alcance; el vencimiento se sigue detectando en segundo plano.
 *  Ej: salir del dibujo a la raíz y volver no re-verifica a pantalla completa. */
const cacheAcceso = new Map<string, ConsultaAcceso>();

/** Vacía la caché de accesos (tests). */
export function resetCacheAccesoParaTest(): void {
  cacheAcceso.clear();
}

/** Solicita revalidar los accesos y planes cargados en esta pestaña. Ej: al pulsar «Reintentar» después de un fallo de red. */
function reintentar(): void {
  window.dispatchEvent(new Event(EV_SUSCRIPCIONES));
}

/** Conserva el último acceso confirmado al verificar de nuevo sin confundir una caída de red con un vencimiento. Ej: revalida Civil Flow cuando vence uno de sus puestos. */
export function useAccesoSuscripcion({
  userId,
  modulo,
  proyectoId,
  pausarEscritura,
}: AlcanceAcceso) {
  const clave = JSON.stringify([userId, modulo, proyectoId]);
  const [consulta, setConsulta] = useState<ConsultaAcceso | null>(() => {
    const exacta = cacheAcceso.get(clave);
    if (exacta) return exacta;
    // Salir del dibujo a la RAÍZ del módulo (sin proyecto en la clave): el acceso del
    // módulo ya se confirmó al abrir el proyecto — se siembra desde esa clave y se
    // revalida en silencio, sin spinner.
    if (!proyectoId && userId && modulo) {
      for (const [k, v] of cacheAcceso) {
        const [u, m] = JSON.parse(k) as [string, ModuloId];
        if (u === userId && m === modulo) return { ...v, clave };
      }
    }
    return null;
  });
  const vigente = consulta?.clave === clave ? consulta : null;

  useEffect(() => {
    if (!userId || !SUSCRIPCIONES_ACTIVAS) return;
    let activo = true;
    let secuencia = 0;
    let temporizador: number | undefined;

    /** Revalida el alcance: con `suspender` pausa la escritura ANTES de consultar; una respuesta vieja (turno/secuencia) se descarta y un detalle `null` (fallo de lectura) conserva el detalle previo pero pausa igual, sin confundirlo con vencimiento. */
    async function verificar(uid: string, suspender: boolean, motivo?: Event): Promise<void> {
      const turno = ++secuencia;
      if (suspender) {
        pausarEscritura?.();
        setConsulta((previa) => ({
          clave,
          estado: 'comprobando',
          detalle: previa?.clave === clave ? previa.detalle : null,
        }));
      }

      const detalle = await leerDetalleAcceso({ modulo, proyectoId }, uid, motivo);
      if (!activo || turno !== secuencia) return;
      // Pausar en el mismo turno que recibe un rechazo o error, antes de retirar el área.
      if (
        !detalle ||
        (proyectoId
          ? !detalle.proyecto?.puede_editar
          : detalle.sistema_activo && modulo && !detalle.modulos[modulo]?.acceso)
      )
        pausarEscritura?.();
      setConsulta((previa) => {
        const next: ConsultaAcceso = {
          clave,
          estado: detalle ? 'verificado' : 'no_disponible',
          detalle: detalle ?? (previa?.clave === clave ? previa.detalle : null),
        };
        /* R-05 (revisión 2026-12-11): solo se cachea un acceso PERMITIDO. Una denegación
         * restaurada en otro montaje podía redirigir a precios aunque la licencia se hubiera
         * renovado mientras tanto; sin caché, la nueva entrada revalida antes de decidir. */
        const permitido =
          !!detalle &&
          (detalle.sistema_activo === false ||
            (proyectoId
              ? detalle.proyecto?.puede_leer === true && detalle.proyecto?.puede_editar === true
              : modulo
                ? detalle.modulos[modulo]?.acceso === true
                : true));
        if (permitido) cacheAcceso.set(clave, next);
        else cacheAcceso.delete(clave);
        return next;
      });
      window.clearTimeout(temporizador);
      const demora = detalle ? demoraHastaCambio(detalle) : null;
      if (demora !== null) {
        temporizador = window.setTimeout(
          () => void verificar(uid, true, new Event('vencimiento')),
          demora,
        );
      }
    }

    const onFocus = () => void verificar(userId, false);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onFocus();
    };
    const onCambio = (evento: Event) => void verificar(userId, false, evento);
    const onRechazo = (evento: Event) => {
      const scope = (
        evento as CustomEvent<{ userId?: string; modulo?: ModuloId; proyectoId?: string }>
      ).detail;
      if (
        (scope?.userId && scope.userId !== userId) ||
        (modulo && scope?.modulo && scope.modulo !== modulo) ||
        (proyectoId && scope?.proyectoId && scope.proyectoId !== proyectoId)
      )
        return;
      void verificar(userId, true, evento);
    };

    void verificar(userId, false);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(EV_SUSCRIPCIONES, onCambio);
    window.addEventListener(WORKSPACE_WRITE_REJECTED, onRechazo);
    return () => {
      activo = false;
      window.clearTimeout(temporizador);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(EV_SUSCRIPCIONES, onCambio);
      window.removeEventListener(WORKSPACE_WRITE_REJECTED, onRechazo);
    };
  }, [clave, modulo, proyectoId, userId, pausarEscritura]);

  const pruebaIndividual =
    import.meta.env.DEV &&
    import.meta.env.VITE_PADDLE_ENVIRONMENT === 'sandbox' &&
    userId !== null &&
    userId === import.meta.env.VITE_PADDLE_SANDBOX_USER_ID;

  return {
    estadoAcceso: vigente?.estado ?? 'comprobando',
    detalle: vigente?.detalle ?? null,
    pruebaIndividual,
    reintentar,
  };
}

interface FilasSuscripciones {
  userId: string;
  rows: SuscripcionRow[];
  error: boolean;
}

const filasEnCurso = new Map<string, Promise<SuscripcionRow[] | null>>();
let cacheFilas: FilasSuscripciones | null = null;

/** Comparte la lectura de filas en vuelo por cuenta: un solo `leerSuscripciones()` por usuario a la vez; al resolverse se libera para la siguiente recarga. */
function consultarFilas(userId: string): Promise<SuscripcionRow[] | null> {
  const previa = filasEnCurso.get(userId);
  if (previa) return previa;
  const consulta = leerSuscripciones().finally(() => filasEnCurso.delete(userId));
  filasEnCurso.set(userId, consulta);
  return consulta;
}

/** Separa las filas que se muestran al usuario del acceso efectivo. Ej: una factura puede figurar aunque el puesto esté vencido. */
export function useSuscripciones() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { detalle, estadoAcceso, pruebaIndividual } = useAccesoSuscripcion({ userId });
  const [filas, setFilas] = useState(() => (cacheFilas?.userId === userId ? cacheFilas : null));
  const propias = filas?.userId === userId ? filas : null;

  useEffect(() => {
    if (!SUSCRIPCIONES_ACTIVAS || !userId) return;
    let activo = true;

    /** Recarga las filas visibles: éxito reemplaza la caché de la cuenta; `null` (fallo de consulta) conserva las filas previas de esa cuenta y marca error para reintentar. */
    async function cargar(uid: string) {
      const rows = await consultarFilas(uid);
      if (!activo) return;
      if (rows !== null) {
        const resultado = { userId: uid, rows, error: false };
        cacheFilas = resultado;
        setFilas(resultado);
        return;
      }
      setFilas((previas) => ({
        userId: uid,
        rows: previas?.userId === uid ? previas.rows : [],
        error: true,
      }));
    }

    const recargar = () => void cargar(userId);
    recargar();
    window.addEventListener(EV_SUSCRIPCIONES, recargar);
    window.addEventListener('focus', recargar);
    return () => {
      activo = false;
      window.removeEventListener(EV_SUSCRIPCIONES, recargar);
      window.removeEventListener('focus', recargar);
    };
  }, [userId]);

  const requiereConsulta = SUSCRIPCIONES_ACTIVAS && userId !== null;
  const bloqueando =
    requiereConsulta &&
    (detalle?.sistema_activo !== false || pruebaIndividual || estadoAcceso !== 'verificado');
  const activos = new Set<ModuloId>(
    estadoAcceso === 'verificado'
      ? MODULOS_CON_SUSCRIPCION.filter((modulo) => detalle?.modulos[modulo]?.acceso)
      : [],
  );

  return {
    rows: propias?.rows ?? [],
    activos,
    loading: requiereConsulta && propias === null,
    errorFilas: propias?.error ?? false,
    bloqueando,
    decidido: !requiereConsulta || estadoAcceso !== 'comprobando',
    estadoAcceso: requiereConsulta ? estadoAcceso : 'verificado',
    reintentar,
  };
}
