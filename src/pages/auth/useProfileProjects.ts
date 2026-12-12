import { useEffect, useRef, useState } from 'react';
import {
  fetchProyectos,
  deleteProyecto,
  type ProyectoRow,
} from '../../modules/civilflow/services/projectsService.ts';
import {
  fetchCmProyectos,
  deleteCmProyecto,
  type CmProyectoRow,
} from '../../modules/civilmanager/services/cmProjectsService.ts';
import {
  getActiveProyectoId,
  setActiveProyectoId,
} from '../../modules/civilflow/services/storageService.ts';
import { devError } from '../../utils/devError.ts';
import type { ProfileUser } from './useProfileData.ts';

interface UseProfileProjectsArgs {
  user: ProfileUser | null;
  /** Cierra el ConfirmModal (modal de confirmación) del borrado CF. */
  cerrarConfirmCf: () => void;
  /** Cierra el ConfirmModal del borrado CM (Civil Manager). */
  cerrarConfirmCm: () => void;
}

/** Listado de proyectos CF (CivilFlow) y CM (Civil Manager): carga inicial en paralelo, paginación «cargar más» CM, filtro por módulo y borrado limpiando el puntero activo.
 *  Ej: reintentar() vuelve a traer las dos listas tras un error de red. */
export function useProfileProjects({
  user,
  cerrarConfirmCf,
  cerrarConfirmCm,
}: UseProfileProjectsArgs) {
  const [proyectos, setProyectos] = useState<ProyectoRow[]>([]);
  const [cmProyectos, setCmProyectos] = useState<CmProyectoRow[]>([]);
  const [cmNext, setCmNext] = useState<CmProyectoRow | null>(null);
  const [cmLoadingMore, setCmLoadingMore] = useState(false);
  const [cmMoreError, setCmMoreError] = useState(false);
  const cmPageScope = useRef<AbortController | null>(null);
  const [cmListError, setCmListError] = useState(false);
  const [proyRetry, setProyRetry] = useState(0);
  const [filtroModulo, setFiltroModulo] = useState<'todos' | 'cf' | 'cm'>('todos');
  const [proyLoading, setProyLoading] = useState(false);

  // Fetch-on-mount from Supabase — loads as soon as the profile page opens, not when the
  // "Proyectos" accordion is expanded, so the list is already there (no loading flash) by the
  // time the user clicks to expand it. Ahora trae CF + CM en paralelo.
  useEffect(() => {
    let ignore = false;
    const scope = new AbortController();
    cmPageScope.current = scope;
    async function loadProyectos() {
      setProyLoading(true);
      setCmLoadingMore(false);
      setCmMoreError(false);
      setCmNext(null);
      setCmProyectos([]);
      try {
        const [cf, cm] = await Promise.allSettled([fetchProyectos(), fetchCmProyectos()]);
        if (!ignore) {
          if (cf.status === 'fulfilled') setProyectos(cf.value);
          if (cm.status === 'fulfilled') {
            setCmProyectos(cm.value.rows);
            setCmNext(cm.value.next);
          } else devError('No se pudieron cargar los proyectos de CivilManager:', cm.reason);
          setCmListError(cm.status === 'rejected');
        }
      } finally {
        if (!ignore) setProyLoading(false);
      }
    }
    loadProyectos();
    return () => {
      ignore = true;
      scope.abort();
    };
  }, [proyRetry, user?.id]);

  /** Trae la página siguiente de Civil Manager desde el cursor `cmNext`, sin duplicar ids ya listados; aborta en silencio si el alcance se invalidó (desmontaje o recarga) mientras cargaba. */
  async function loadMoreCm() {
    const scope = cmPageScope.current;
    if (!cmNext || cmLoadingMore || !scope || scope.signal.aborted) return;
    setCmLoadingMore(true);
    setCmMoreError(false);
    try {
      const page = await fetchCmProyectos(cmNext);
      if (scope.signal.aborted) return;
      setCmProyectos((prev) => {
        const existing = new Set(prev.map((project) => project.id));
        return [...prev, ...page.rows.filter((project) => !existing.has(project.id))];
      });
      setCmNext(page.next);
    } catch {
      if (!scope.signal.aborted) setCmMoreError(true);
    } finally {
      if (!scope.signal.aborted) setCmLoadingMore(false);
    }
  }

  /** Borra un proyecto Civil Flow y, si era el activo, limpia el puntero local: sin esa limpieza el área de trabajo seguiría autoguardando sobre un proyecto inexistente. */
  async function handleDeleteProject(id: string) {
    if (!id) {
      window.alert('No se pudo identificar el proyecto.');
      return;
    }
    const ok = await deleteProyecto(id);
    if (ok) {
      setProyectos((prev) => prev.filter((p) => p.id !== id));
      // Si el proyecto borrado era el ACTIVO, limpiar el puntero: si no, el área de trabajo
      // seguía autoguardando sobre un proyecto inexistente (404/no_autorizado en cada sync).
      if (getActiveProyectoId() === id) setActiveProyectoId(null);
    } else {
      devError('Error eliminando proyecto');
      window.alert('No se pudo eliminar el proyecto (fallo del servidor o de conexión).');
    }
    cerrarConfirmCf();
  }

  async function handleDeleteCmProyecto(id: string) {
    const ok = await deleteCmProyecto(id);
    if (ok) {
      setCmProyectos((prev) => prev.filter((p) => p.id !== id));
    } else {
      devError('Error eliminando proyecto CM');
    }
    cerrarConfirmCm();
  }

  function reintentar() {
    setProyRetry((attempt) => attempt + 1);
  }

  return {
    proyectos,
    cmProyectos,
    cmNext,
    cmLoadingMore,
    cmMoreError,
    cmListError,
    proyLoading,
    filtroModulo,
    setFiltroModulo,
    loadMoreCm,
    handleDeleteProject,
    handleDeleteCmProyecto,
    reintentar,
  };
}
