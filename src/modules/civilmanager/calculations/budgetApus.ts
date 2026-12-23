/**
 * Mapa de APU (Análisis de Precios Unitarios) calculados para un presupuesto: un presupuesto
 * cerrado usa sus fotos congeladas y uno en borrador usa el catálogo vivo. Ej: un insumo
 * congelado en $10 sigue valiendo $10 aunque el catálogo vivo suba a $50.
 */
import type { ApuCalculado, CivilManagerConfig, CivilManagerState, Presupuesto } from '../types.ts';
import { calcCargos, esHoraPais, sumFactorPrestacional } from './labor.ts';
import { calcAPU } from './unitPrices.ts';

/** Mapa de APU (Análisis de Precios Unitarios) calculados para UN presupuesto: si está
 * 'cerrado' y tiene snaps, recalcula con las fotos congeladas (cargos/equipos/insumos/APUs
 * del momento del cierre) — editar el catálogo global NO mueve un presupuesto cerrado ya
 * entregado; en otro estado devuelve el mapa vivo. Los presupuestos anteriores a los snaps
 * (apus_snap vacío) caen al mapa vivo para no quedar en cero. */
export function calcMapParaPres(
  pres: Presupuesto,
  state: CivilManagerState,
  vivo: Map<string, ApuCalculado>,
): Map<string, ApuCalculado> {
  if (pres.estado !== 'cerrado' || !pres.apus_snap?.length) return vivo;
  // Config congelada: salario/jornada del perfil snap (si existe) sobre la config viva;
  // herr_pct/usar_fp_en_apu no se snapan — son parámetros globales de doctrina.
  const pf = pres.perfil_pais_snap;
  const configSnap: CivilManagerConfig = {
    ...state.config,
    salario_base: pf?.smmlv ?? state.config.salario_base,
    dias_mes: pf?.dias_mes ?? state.config.dias_mes,
    horas_mes: pf?.horas_mes ?? state.config.horas_mes,
    unidad: pf?.unidad ?? state.config.unidad,
  };
  const fpSnap = pres.factores_snap?.length ? pres.factores_snap : state.factoresPrestaciones;
  const factorPrestSnap = sumFactorPrestacional(fpSnap);
  const esHoraSnap = pf
    ? pf.unidad === 'hora'
    : esHoraPais(state.config.pais, state.config_listas.perfiles_pais);
  const cargosSnap = calcCargos(pres.cargos_snap ?? [], configSnap, factorPrestSnap, []);
  const apusSnap = pres.apus_snap ?? [];
  const basicosSnap = apusSnap
    .filter((a) => a.es_basico)
    .map((a) =>
      calcAPU(
        a,
        cargosSnap,
        pres.equipos_snap ?? [],
        pres.insumos_snap ?? [],
        null,
        pres.herr_pct_snap ?? state.config.herr_pct,
        factorPrestSnap,
        pres.usar_fp_en_apu_snap ?? state.config.usar_fp_en_apu,
        esHoraSnap,
      ),
    );
  const calc = apusSnap.map((a) =>
    calcAPU(
      a,
      cargosSnap,
      pres.equipos_snap ?? [],
      pres.insumos_snap ?? [],
      basicosSnap,
      pres.herr_pct_snap ?? state.config.herr_pct,
      factorPrestSnap,
      pres.usar_fp_en_apu_snap ?? state.config.usar_fp_en_apu,
      esHoraSnap,
    ),
  );
  return new Map(calc.map((c) => [c.id, c]));
}
