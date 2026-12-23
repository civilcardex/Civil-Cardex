/**
 * Punto de entrada estable de los cálculos económicos de CivilManager: re-exporta los
 * módulos de `calculations/` (formato numérico, moneda, mano de obra, recursos, precios
 * unitarios y presupuesto). Ej: `import { calcAPU, calcResumenPresupuesto } from './calc.ts'`.
 */
export { parseNumInput, parseNum, fmt } from './calculations/numberFormat.ts';
export { fechaCivil, configurarMoneda, fmtMoneda } from './calculations/currency.ts';
export {
  FALLBACK_JORNADA,
  sumFactorPrestacional,
  esHoraPais,
  calcCargos,
  cargoJornal,
} from './calculations/labor.ts';
export {
  calcCuadrillaCost,
  moSubtotal,
  eqSubtotal,
  consumoEfectivo,
  despEfectivoPct,
  insCostoU,
  insSubtotal,
  transSubtotal,
} from './calculations/resources.ts';
export { calcAPU } from './calculations/unitPrices.ts';
export {
  calcItemValue,
  calcResumenPresupuesto,
  esCapituloFinal,
} from './calculations/budgetSummary.ts';
export { calcMapParaPres } from './calculations/budgetApus.ts';
export { getTipoProyecto, flattenPresupuestos } from './calculations/budgetTree.ts';
