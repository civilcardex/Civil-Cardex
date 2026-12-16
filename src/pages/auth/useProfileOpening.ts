import { useState } from 'react';
import { abrirProyectoCf } from './workspaceHandoff.ts';
import { SUSCRIPCIONES_ACTIVAS, type ModuloId } from '../../lib/subscriptions/catalog.ts';
import { leerDetalleAcceso } from '../../lib/subscriptions/accessState.ts';
import type { ProyectoRow } from '../../modules/civilflow/services/projectsService.ts';
import type { CmProyectoRow } from '../../modules/civilmanager/services/cmProjectsService.ts';
import { rutaManager } from '../../lib/workspaceRoutes.ts';
import type { ProfileUser } from './useProfileData.ts';

/** Contextos que el traspaso del workspace CF necesita (mismas formas que ProjectContext/PlansContext). */
interface UseProfileOpeningArgs {
  user: ProfileUser | null;
  projectCtx: { pauseCloudSync(): void; resumeCloudSync(): void; resetToDefaults(): void } | null;
  plansCtx: { pauseCloudSync(): void; resumeCloudSync(): void; resetPlans(): void } | null;
  navigate: (to: string) => void;
}

// Detalle: el server decide con RLS (Row Level Security, seguridad a nivel de fila) vía RPC; sin lectura autorizada, error y no se abre.
/** Apertura desde el perfil en ambos módulos: comprueba el acceso por suscripción vía RPC (llamada a procedimiento remoto) y traspasa con guard contra aperturas concurrentes.
 *  Ej: openProyecto(proy) navega a /civilflowareatrabajo/<id> si el acceso lo permite. */
export function useProfileOpening({ user, projectCtx, plansCtx, navigate }: UseProfileOpeningArgs) {
  const [errorApertura, setErrorApertura] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [cmOpeningId, setCmOpeningId] = useState<string | null>(null);

  async function comprobarApertura(modulo: ModuloId, proyectoId: string): Promise<boolean> {
    setErrorApertura(null);
    if (!SUSCRIPCIONES_ACTIVAS) return true;
    const acceso = await leerDetalleAcceso({ modulo, proyectoId }, user?.id);
    if (!acceso) {
      setErrorApertura('No pudimos comprobar el acceso. Intenta abrir el proyecto de nuevo.');
      return false;
    }
    if (acceso.proyecto?.puede_leer) return true;
    setErrorApertura('El proyecto ya no está disponible para tu cuenta.');
    return false;
  }

  async function openProyecto(proy: ProyectoRow) {
    // Guard de apertura concurrente (CF o CM): dos openProyecto intercalan el hand-off
    // de storage y dejan mezcla de dos proyectos; respaldo del disabled por blocked.
    if (openingId != null || cmOpeningId != null) return;
    setOpeningId(proy.id);
    // La secuencia de traspaso (pausar cloud-sync → cargar → reset → hand-off → navegar)
    // vive en workspaceHandoff.ts; el resume va en su finally.
    try {
      if (!(await comprobarApertura('flow', proy.id))) return;
      await abrirProyectoCf({
        proy,
        projectCtx,
        plansCtx,
        navigate,
        onError: setErrorApertura,
      });
    } finally {
      setOpeningId(null);
    }
  }

  async function openCmProyecto(proy: CmProyectoRow) {
    // Guard de apertura concurrente (CF o CM): respaldo del disabled por blocked.
    if (cmOpeningId != null || openingId != null) return;
    setCmOpeningId(proy.id);
    try {
      if (!(await comprobarApertura('manage', proy.id))) return;
      localStorage.setItem('cm_proyecto_activo_id', proy.id);
      localStorage.setItem('cm_proyecto_activo_nombre', proy.nombre);
      navigate(rutaManager(undefined, undefined));
    } finally {
      setCmOpeningId(null);
    }
  }

  return {
    errorApertura,
    openingId,
    cmOpeningId,
    openProyecto,
    openCmProyecto,
  };
}
