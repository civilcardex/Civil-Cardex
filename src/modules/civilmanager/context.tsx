import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useCivilManagerCosts } from './useCivilManagerCosts.ts';
import { useProjectPersistence } from './useProjectPersistence.ts';
import { useProjectRecovery } from './useProjectRecovery.ts';
import type { ApuCalculado, CargoCalculado, CivilManagerState } from './types.ts';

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
  const {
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
  } = useProjectPersistence();

  useProjectRecovery({ scopeRef, hydratedState, ultimoEstado, sincronizarConciliado });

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
