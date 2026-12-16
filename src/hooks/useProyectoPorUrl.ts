import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchProyectos } from '../modules/civilflow/services/projectsService.ts';
import {
  getActiveProyectoId,
  setActiveProyectoId,
} from '../modules/civilflow/services/storageService.ts';
import { abrirProyectoDesdeUrl } from '../modules/civilflow/services/workspaceReset.ts';
interface CtxsPausables {
  pauseCloudSync?: () => void;
  resetPlans?: () => void;
  resetToDefaults?: () => void;
  resumeCloudSync?: () => void;
}

// Detalle: antes workarea y visor copiaban los 3 efectos; aquí vive la máquina única.
/** Abre el proyecto de la URL (compartido por workarea y visor): reset del ref al asentarse, redirect al activo si la URL no trae id y volcado con pausa/reset/resume.
 *  `rutaConId` arma la ruta de cada página con los constructores de workspaceRoutes. Ej: useProyectoPorUrl(proyectoId, (id) => rutaFlow(id, tab), { projectCtx, plansCtx }). */
export function useProyectoPorUrl(
  proyectoId: string | undefined,
  rutaConId: (id: string) => string,
  ctxs: {
    projectCtx?: CtxsPausables | null;
    plansCtx?: CtxsPausables | null;
    /** Identificador presente pero inválido (enlace legacy): no navega ni resuelve el activo. */
    deshabilitado?: boolean;
  },
): { switching: boolean } {
  const navigate = useNavigate();
  const { projectCtx, plansCtx, deshabilitado = false } = ctxs;
  const wantsId = proyectoId ?? null;
  const switchPendiente = !deshabilitado && wantsId != null && wantsId !== getActiveProyectoId();
  const [switching, setSwitching] = useState(switchPendiente);
  const switchingRef = useRef(false);

  // Un segundo switch en la misma sesión quedaba bloqueado (ref sin reset): al asentarse
  // la URL se permite de nuevo (setState idéntico no re-renderiza, no cascada).
  useEffect(() => {
    if (wantsId == null || wantsId === getActiveProyectoId()) {
      switchingRef.current = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSwitching(false);
    }
  }, [wantsId]);

  // SOLO sin parámetro: redirect al uuid del proyecto activo. Con parámetro presente NO se
  // redirige nunca al activo (uuid → switch; no-uuid → banner legacy del llamador):
  // redirigir abriría el proyecto equivocado sin aviso. navigate SPA y NO replace de
  // window: los botones internos navegan aquí y un replace recargaba TODO el navegador.
  useEffect(() => {
    if (deshabilitado || proyectoId != null) return;
    const activeId = getActiveProyectoId();
    if (!activeId) return;
    let alive = true;
    void (async () => {
      try {
        const rows = await fetchProyectos();
        if (!alive) return;
        const found = rows.find((r) => r.id === activeId);
        if (found) navigate(rutaConId(found.id), { replace: true });
      } catch {
        /* cosmético: sin redirect */
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rutaConId cambia por render
  }, [proyectoId, navigate, deshabilitado]);

  useEffect(() => {
    if (deshabilitado || wantsId == null || switchingRef.current) return;
    if (wantsId === getActiveProyectoId()) return;
    switchingRef.current = true;
    void (async () => {
      // Fuera del cuerpo síncrono del efecto (regla set-state-in-effect).
      await Promise.resolve();
      setSwitching(true);
      await abrirProyectoDesdeUrl({
        wantsId,
        pausar: () => {
          projectCtx?.pauseCloudSync?.();
          plansCtx?.pauseCloudSync?.();
        },
        resetear: () => {
          plansCtx?.resetPlans?.();
          projectCtx?.resetToDefaults?.();
        },
        activar: (id) => setActiveProyectoId(String(id)),
        rutaConId: rutaConId(wantsId),
        // Base de recuperación sin el UUID: rutaConId('') nunca deja barras dobles ni un
        // UUID vacío leído como pestaña (los constructores omiten la parte vacía).
        rutaBase: rutaConId('').replace(/\/+/g, '/').replace(/\/$/, '') || '/',
      });
    })();
    // El volcado corre una sola vez por id entrante; switchingRef evita re-entradas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsId, deshabilitado]);

  return { switching };
}
