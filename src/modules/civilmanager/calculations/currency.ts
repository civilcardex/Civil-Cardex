/**
 * Fecha civil local y moneda activa de CivilManager: decide qué símbolo antepone fmtMoneda
 * según la moneda del país configurado. Ej: con EUR activo, fmtMoneda(1234.5) es '€1,234.50'.
 */
import { fmt } from './numberFormat.ts';

/** Fecha civil LOCAL (H-12, plan 2026-11-27): año-mes-día en la zona del usuario, no el
 *  corte UTC de toISOString() — cerca de medianoche UTC el corte daba el día de ayer o de
 *  mañana según el país. Ej: 1 ene 23:30 en Colombia (UTC-5) -> '2026-01-01' (toISOString
 *  daba '2026-01-02'). */
export function fechaCivil(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dia}`;
}

// Símbolo de la moneda activa (config.moneda, fijado por configurarMoneda al
// cargar/cambiar config). '$' por defecto cubre COP/USD antes de hidratar.
let simboloMoneda = '$';

// Monedas del selector de países (los 6 perfiles semilla). PEN 'S/' y BOB 'Bs' llevan
// espacio: son prefijos compuestos, no símbolos pegados al número.
const SIMBOLO_POR_MONEDA: Record<string, string> = {
  COP: '$',
  USD: '$',
  EUR: '€',
  PEN: 'S/',
  CLP: '$',
  ARS: '$',
  BOB: 'Bs',
};

/** Fija el símbolo que fmtMoneda antepone (llamada única desde el provider). */
export function configurarMoneda(moneda: string): void {
  simboloMoneda = SIMBOLO_POR_MONEDA[moneda] ?? '$';
}

/** Dinero: símbolo de la moneda del país activo + fmt (miles con coma, decimales con punto). Solo columnas de valor. Ej: con PEN activo, fmtMoneda(1230) -> 'S/1,230.00'. */
export function fmtMoneda(v: number, d = 2): string {
  return simboloMoneda + fmt(v, d);
}
