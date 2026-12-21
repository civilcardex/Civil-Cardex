/** Gasto máximo probable por gasto instalado (Chile RIDAA art. 52): QMP (L/min) = 1.7391 · QI^0.6891, con QI (gasto instalado) en L/min. Lanza Error si QI es negativo o no finito. Ej: QI 100 L/min -> QMP ≈ 41.4 L/min ≈ 0.69 L/s. */
export function gastoMaximoProbableLmin(gastoInstaladoLmin: number): number {
  if (!Number.isFinite(gastoInstaladoLmin) || gastoInstaladoLmin < 0) {
    throw new Error('Gasto instalado inválido: debe ser finito >= 0');
  }
  if (gastoInstaladoLmin === 0) return 0;
  return 1.7391 * Math.pow(gastoInstaladoLmin, 0.6891);
}

/** Gasto máximo probable en L/s (conversión L/min -> L/s). Ej: 60 L/min instalados -> ≈ 0.493 L/s. */
export function gastoMaximoProbableLps(gastoInstaladoLmin: number): number {
  return gastoMaximoProbableLmin(gastoInstaladoLmin) / 60;
}
