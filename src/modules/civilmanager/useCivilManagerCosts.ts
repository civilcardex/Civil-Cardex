/** Cálculos derivados de costos del módulo CM (Civil Manager): factor prestacional, jornal
 *  por hora o por día, cargos y APU (Análisis de Precios Unitarios) básicos y compuestos.
 *  Vive aparte del proveedor para que el ciclo de persistencia no arrastre esta cadena.
 *  Ej: editar el precio de un insumo recalcula todos los APU que lo consumen. */
import { useMemo } from 'react';
import { calcAPU, calcCargos, esHoraPais, sumFactorPrestacional } from './calc.ts';
import type { ApuCalculado, CargoCalculado, CivilManagerState } from './types.ts';

/** Valores derivados que consume la UI de CM (mismos nombres que el contexto público). */
export interface CivilManagerCosts {
  factorPrest: number;
  esHora: boolean;
  cargosCalc: CargoCalculado[];
  apusBasicoCalc: ApuCalculado[];
  apusCalc: ApuCalculado[];
  apuCalcMap: Map<string, ApuCalculado>;
}

/** Encadena los memos en el orden que exige el cálculo: factor y jornada → cargos → APU
 *  básicos → APU compuestos → mapa por id. Recibe el estado completo (solo lee). */
export function useCivilManagerCosts(state: CivilManagerState): CivilManagerCosts {
  const factorPrest = useMemo(
    () => sumFactorPrestacional(state.factoresPrestaciones),
    [state.factoresPrestaciones],
  );
  const esHora = useMemo(
    () => esHoraPais(state.config.pais, state.config_listas.perfiles_pais),
    [state.config.pais, state.config_listas.perfiles_pais],
  );
  const cargosCalc = useMemo(
    () => calcCargos(state.cargos, state.config, factorPrest, state.config_listas.perfiles_pais),
    [state.cargos, state.config, factorPrest, state.config_listas.perfiles_pais],
  );

  const apusBasicoCalc = useMemo(() => {
    const basicos = state.apus.filter((a) => a.es_basico);
    const usarFP = state.config.usar_fp_en_apu;
    return basicos.map((a) =>
      calcAPU(
        a,
        cargosCalc,
        state.equipos,
        state.insumos,
        null,
        state.config.herr_pct,
        factorPrest,
        usarFP,
        esHora,
      ),
    );
  }, [
    state.apus,
    state.equipos,
    state.insumos,
    cargosCalc,
    state.config.herr_pct,
    state.config.usar_fp_en_apu,
    factorPrest,
    esHora,
  ]);

  const apusCalc = useMemo(() => {
    const usarFP = state.config.usar_fp_en_apu;
    return state.apus.map((a) =>
      calcAPU(
        a,
        cargosCalc,
        state.equipos,
        state.insumos,
        apusBasicoCalc,
        state.config.herr_pct,
        factorPrest,
        usarFP,
        esHora,
      ),
    );
  }, [
    state.apus,
    state.equipos,
    state.insumos,
    cargosCalc,
    apusBasicoCalc,
    state.config.herr_pct,
    state.config.usar_fp_en_apu,
    factorPrest,
    esHora,
  ]);

  const apuCalcMap = useMemo(() => new Map(apusCalc.map((a) => [a.id, a])), [apusCalc]);

  return { factorPrest, esHora, cargosCalc, apusBasicoCalc, apusCalc, apuCalcMap };
}
