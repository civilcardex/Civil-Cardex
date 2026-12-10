/** Redondea a 2 decimales (centésimas). Única copia compartida por los módulos que la
 *  re-declaraban. Ej: round2(1.2345) → 1.23. */
export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
