/**
 * Persistencia del proyecto CM (CivilManager): carga inicial desde IDB/Supabase, autoguardado
 * con debounce de 300 ms tras cada cambio y conciliación del estado devuelto por el servidor.
 * Ej: `patch({ config })` escribe el borrador local y programa el guardado remoto.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { devError } from '../../utils/devError.ts';
import { emitErrorGuardado } from '../../utils/saveToCloud.ts';
import { configurarMoneda } from './calc.ts';
import { reducer } from './reducer.ts';
import { civilManagerLoad, civilManagerSave, defaultState, saveCmDraft } from './storage.ts';
import { hayRespaldoLegado } from './storage/idb.ts';
import { captureCmScope, type CmStorageScope } from './storage/session.ts';
import type { CivilManagerState } from './types.ts';

/** Estado y refs que `useProjectPersistence` expone al provider y a `useProjectRecovery`. */
export interface ProjectPersistence {
  state: CivilManagerState;
  patch: (patch: Partial<CivilManagerState>) => void;
  loaded: boolean;
  loadError: string | null;
  /** Respaldo legado detectado (aviso one-shot, dismissable). */
  avisoLegado: boolean;
  descartarAvisoLegado: () => void;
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
 * Carga el proyecto al montar y guarda con debounce de 300 ms cada cambio de estado.
 * Devuelve el estado, el patch y las refs que la recuperación de borradores necesita.
 * Ej: editar un insumo actualiza `state` y dispara el guardado de su alcance.
 */
export function useProjectPersistence(): ProjectPersistence {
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

  /** H-04: el fallo de IndexedDB avisa UNA vez por sesión (no por pulsación). */
  const idbAvisado = useRef(false);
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

  const patch = useCallback(
    (p: Partial<CivilManagerState>) => dispatch({ type: 'PATCH', patch: p }),
    [],
  );

  return {
    state,
    patch,
    loaded,
    loadError,
    avisoLegado,
    descartarAvisoLegado,
    scopeRef,
    hydratedState,
    ultimoEstado,
    sincronizarConciliado,
  };
}
