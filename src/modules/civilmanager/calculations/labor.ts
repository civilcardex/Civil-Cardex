/**
 * Mano de obra de CivilManager: Factores Prestacionales (FP), jornal por cargo y jornada de
 * respaldo para días/horas. Ej: 2 salarios base con FP 60 % sobre $1.400.000 dan un costo
 * total de $4.480.000/mes y $149.333/día con 30 días.
 */
import { getPaisData } from '../seedData.ts';
import type {
  Cargo,
  CargoCalculado,
  CivilManagerConfig,
  ConfigListas,
  FactorPrestacional,
} from '../types.ts';
import { round2 } from '../../../utils/round.ts';
import { parseNum } from './numberFormat.ts';

/** Jornada por defecto SOLO para el guard de ÷0 (días/horas borrados en la config): 30 días × 240 h es el estándar de los perfiles país (Colombia usa 25/182 con descanso dominical — ese valor vive en config/perfil, no aquí). */
export const FALLBACK_JORNADA = { dias: 30, horas: 240 } as const;

/** Suma los FP (Factores Prestacionales: % del salario que costea el empleador además del básico). Ej: prestaciones 37.06 % + seguridad social 27.46 % -> 64.52 %. */
export function sumFactorPrestacional(factores: FactorPrestacional[]): number {
  return round2(factores.reduce((s, f) => s + parseNum(f.factor), 0));
}

/** ¿El país cotiza la mano de obra por HORA (ej: US) y no por mes (Colombia)? Decide si el jornal de los APU (Análisis de Precios Unitarios) sale de costo_*_hora o de costo_*_dia. */
export function esHoraPais(pais: string, perfilesPais: ConfigListas['perfiles_pais']): boolean {
  return getPaisData(pais, perfilesPais).unidad === 'hora';
}

/** Deriva de cada cargo su costo básico y total por día y hora, desde el salario base y el FP (Factor Prestacional) total. Ej: 2 sb × $1.400.000 con FP 60 % -> básico $2.800.000/mes, total $4.480.000/mes, $149.333/día (30 días). País por hora: no divide (los valores ya son por hora). */
export function calcCargos(
  cargos: Cargo[],
  config: CivilManagerConfig,
  factorPrest: number,
  perfilesPais: ConfigListas['perfiles_pais'],
): CargoCalculado[] {
  const sb = config.salario_base || 0;
  const dias = config.dias_mes || FALLBACK_JORNADA.dias;
  const horas = config.horas_mes || FALLBACK_JORNADA.horas;
  const esHora = esHoraPais(config.pais, perfilesPais);
  return cargos.map((c) => {
    const nsb = parseNum(c.num_salarios_base);
    const valorBasico = round2(nsb * sb);
    const vrPrest = round2(valorBasico * (factorPrest / 100));
    const total = round2(valorBasico + vrPrest);
    const costo_base_dia = round2(valorBasico / dias);
    const costo_base_hora = esHora ? valorBasico : round2(valorBasico / horas);
    const costo_total_dia = esHora ? total : round2(total / dias);
    const costo_total_hora = esHora ? total : round2(total / horas);
    return {
      ...c,
      valorBasico,
      costo_base_dia,
      costo_base_hora,
      costo_total_dia,
      costo_total_hora,
    };
  });
}

/** Jornal con el que un cargo entra a la mano de obra del APU. usarFP=true toma el costo BASE (el FP se suma aparte como vrPrest); usarFP=false toma el TOTAL (FP ya incluido). esHora cambia día<->hora. */
export function cargoJornal(
  cargo: CargoCalculado | undefined,
  usarFP: boolean,
  esHora: boolean,
): number {
  if (!cargo) return 0;
  if (esHora) return usarFP ? cargo.costo_base_hora || 0 : cargo.costo_total_hora || 0;
  return usarFP ? cargo.costo_base_dia || cargo.costo_total_dia || 0 : cargo.costo_total_dia || 0;
}
