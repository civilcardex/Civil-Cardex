import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { devError } from '../../utils/devError.ts';
import { emitErrorGuardado } from '../../utils/saveToCloud.ts';
import {
  getWorkspaceWriteAccess,
  getWorkspaceSaveStatus,
  WORKSPACE_WRITE_ACCESS_CHANGED,
  type WorkspaceWriteChange,
} from '../../lib/subscriptions/writeAccess.ts';
import { configurarMoneda } from './calc.ts';
import { useCivilManagerCosts } from './useCivilManagerCosts.ts';
import {
  civilManagerLoad,
  civilManagerSave,
  cmDraftPendiente,
  defaultState,
  guardarCmSalida,
  saveCmDraft,
} from './storage.ts';
import { hayRespaldoLegado } from './storage/idb.ts';
import { liberarBaseCm } from './storage/rpc.ts';
import { captureCmScope, type CmStorageScope } from './storage/session.ts';
import type { ApuCalculado, CargoCalculado, CivilManagerState } from './types.ts';

type Action =
  { type: 'LOAD'; state: CivilManagerState } | { type: 'PATCH'; patch: Partial<CivilManagerState> };

function reducer(state: CivilManagerState, action: Action): CivilManagerState {
  switch (action.type) {
    case 'LOAD':
      return action.state;
    case 'PATCH':
      return { ...state, ...action.patch };
    default:
      return state;
  }
}

interface CivilManagerContextValue {
  state: CivilManagerState;
  patch: (patch: Partial<CivilManagerState>) => void;
  loaded: boolean;
  loadError: string | null;
  /** Respaldo legado detectado (aviso one-shot, dismissable). */
  avisoLegado: boolean;
  descartarAvisoLegado: () => void;
  cargosCalc: CargoCalculado[];
  factorPrest: number;
  esHora: boolean;
  apusBasicoCalc: ApuCalculado[];
  apusCalc: ApuCalculado[];
  apuCalcMap: Map<string, ApuCalculado>;
}

const CivilManagerContext = createContext<CivilManagerContextValue | null>(null);

/**
 * Estado global del módulo CM (Civil Manager): carga de IDB/Supabase al montar, autoguardado
 * con debounce de 300 ms tras cada patch, y los cálculos derivados (cargos, FP (Factor
 * Prestacional), APU (Análisis de Precios Unitarios)) memoizados. Ej: editar un insumo
 * recalcula el costo_unitario de todos los APU que lo usan.
 */
export function CivilManagerProvider({ children }: { children?: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, defaultState);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Respaldo legado detectado (H-08): aviso one-shot, sin migración automática. */
  const [avisoLegado, setAvisoLegado] = useState(false);
  const loadedRef = useRef(false);
  const scopeRef = useRef<CmStorageScope | null>(null);
  const hydratedState = useRef<CivilManagerState | null>(null);
  const hadDataRef = useRef(false);
  /* Último estado visto (flush al salir y guarda de conciliación): se actualiza en el
   * efecto de guardado (fuera del render). */
  const ultimoEstado = useRef(state);

  /** Adopta el estado conciliado contra el servidor SOLO si el estado activo sigue siendo
   *  el que disparó el guardado: una edición posterior ya creó otro objeto y no se pisa.
   *  Ej: el remoto trajo `equipos` que el estado viejo no tenía — sin esto, editar desde
   *  el estado viejo enviaría `equipos: []` y borraría lo recuperado. */
  const sincronizarConciliado = useCallback(
    (devuelto: CivilManagerState | null, desde: CivilManagerState, scope: CmStorageScope) => {
      if (!devuelto || devuelto === desde || ultimoEstado.current !== desde) return;
      if (scopeRef.current !== scope) return;
      hydratedState.current = devuelto;
      ultimoEstado.current = devuelto;
      dispatch({ type: 'LOAD', state: devuelto });
    },
    [],
  );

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

  // Un solo símbolo de moneda para todo el módulo (fmtMoneda): se actualiza
  // al cargar y ante cualquier cambio de config.moneda.
  useEffect(() => {
    configurarMoneda(state.config.moneda);
  }, [state.config.moneda]);

  useEffect(() => {
    let cancelled = false;
    captureCmScope()
      .then(async (scope) => {
        if (!scope) throw new Error('Selecciona un proyecto desde tu perfil.');
        if (cancelled) return;
        const loadedState = await civilManagerLoad(scope);
        if (cancelled) return;
        scopeRef.current = scope;
        loadedRef.current = true;
        if (loadedState) {
          const hasAny =
            loadedState.apus.length ||
            loadedState.equipos.length ||
            loadedState.insumos.length ||
            loadedState.cuadrillas.length;
          if (hasAny) hadDataRef.current = true;
          hydratedState.current = loadedState;
          dispatch({ type: 'LOAD', state: loadedState });
        }
        const legado = await hayRespaldoLegado();
        if (!cancelled) {
          setAvisoLegado(legado);
        }
      })
      .catch((e) => {
        if (!cancelled)
          setLoadError(e instanceof Error ? e.message : 'No se pudo cargar el proyecto.');
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* FLUSH al salir (H-02): desmontar y pagehide comparten UNA escritura idempotente por
   * estado; el borrador solo se marca pendiente si quedan colecciones sin confirmar contra
   * la base. Si IndexedDB falla, se conserva la señal de error (no se afirma que quedó). */
  const flushHechoDe = useRef<CivilManagerState | null>(null);
  /** H-04: el fallo de IndexedDB avisa UNA vez por sesión (no por pulsación). */
  const idbAvisado = useRef(false);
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
      const scope = scopeRef.current;
      if (scope) liberarBaseCm(scope);
    };
  }, []);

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
  }, [reanudarBorrador]);

  useEffect(() => {
    ultimoEstado.current = state;
    const scope = scopeRef.current;
    if (!loadedRef.current || !scope || state === hydratedState.current) return;
    // Borrador a IDB con debounce corto (H-11): escribir TODO el estado en cada tecla
    // clonaba el objeto completo por pulsación; el autosave a BD sigue a los 300 ms.
    const t = setTimeout(() => {
      void saveCmDraft(scope, state).then((ok) => {
        // H-04: fallo de IndexedDB con aviso VERAZ y UNA vez por sesión de proyecto —
        // la nube sigue siendo la verdad; lo mentiroso sería callarlo o culpar a la red.
        if (!ok && !idbAvisado.current) {
          idbAvisado.current = true;
          emitErrorGuardado(
            'civilmanager-idb',
            'No se pudo escribir la copia local (IndexedDB): el respaldo de este dispositivo quedó desactualizado. Los guardados en la nube siguen funcionando.',
          );
        }
      });
      const nowEmpty =
        !state.apus.length &&
        !state.equipos.length &&
        !state.insumos.length &&
        !state.cuadrillas.length;
      if (nowEmpty && hadDataRef.current) {
        // Safeguard de hidratación: el borrador local YA quedó escrito arriba (el usuario no
        // pierde nada), pero a la nube no se envía — aviso VISIBLE (auditoría 2026-11-27).
        devError('CivilManagerContext: guardado de estado vacío bloqueado (safeguard)');
        emitErrorGuardado(
          'civilmanager',
          'Estado vacío: no se envió a la nube. El borrador quedó en este dispositivo.',
        );
        return;
      }
      // El aviso global queda visible aunque se cierre esta sección mientras guarda.
      civilManagerSave(state, scope)
        .then((devuelto) => sincronizarConciliado(devuelto, state, scope))
        .catch((e) => {
          devError('CivilManagerContext save:', e);
          emitErrorGuardado('civilmanager', e instanceof Error ? e.message : String(e));
        });
    }, 300);
    return () => clearTimeout(t);
  }, [state, sincronizarConciliado]);

  /** Cierra el aviso del respaldo legado (el registro IDB NO se toca). */
  const descartarAvisoLegado = useCallback((): void => setAvisoLegado(false), []);

  const patch = (p: Partial<CivilManagerState>) => dispatch({ type: 'PATCH', patch: p });

  const { factorPrest, esHora, cargosCalc, apusBasicoCalc, apusCalc, apuCalcMap } =
    useCivilManagerCosts(state);

  const value = useMemo<CivilManagerContextValue>(
    () => ({
      state,
      patch,
      loaded,
      loadError,
      avisoLegado,
      descartarAvisoLegado,
      cargosCalc,
      factorPrest,
      esHora,
      apusBasicoCalc,
      apusCalc,
      apuCalcMap,
    }),
    [
      state,
      loaded,
      loadError,
      avisoLegado,
      descartarAvisoLegado,
      cargosCalc,
      factorPrest,
      esHora,
      apusBasicoCalc,
      apusCalc,
      apuCalcMap,
    ],
  );

  return <CivilManagerContext.Provider value={value}>{children}</CivilManagerContext.Provider>;
}

/** Accede al estado y cálculos del módulo CM (ej: `patch({config: {...}})` para cambiar el salario base). Lanza error fuera del provider — el dato nunca llega undefined en silencio. */
export function useCivilManager(): CivilManagerContextValue {
  const ctx = useContext(CivilManagerContext);
  if (!ctx) throw new Error('useCivilManager must be used within CivilManagerProvider');
  return ctx;
}
