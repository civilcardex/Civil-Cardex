import { legacyHunter } from './legacyHunter.ts';

/** Q (Caudal) sanitario en L/s desde UD (Unidades de Desague) — motor SANITARIO independiente: hoy usa la curva legada, pero cambiar el método de suministro (agua) no lo altera. Ej: caudalSanitarioLps(40) ≈ 1.4689 L/s. */
export function caudalSanitarioLps(ud: number): number {
  return legacyHunter(ud);
}

/** Q (Caudal) sanitario redondeado a 3 decimales (L/s) para tablas. Ej: caudalSanitarioQ(100) = 2.758. */
export function caudalSanitarioQ(ud: number): number {
  return Math.round(caudalSanitarioLps(ud) * 1000) / 1000;
}
