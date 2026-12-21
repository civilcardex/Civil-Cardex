/** Curva de Hunter (metodo de probabilidad de uso simultaneo) LEGADA de CivilFlow: la fórmula histórica con quiebre en 240. Se conserva numéricamente idéntica para proyectos existentes; los métodos por país nuevos NO pasan por aquí. Ej: legacyHunter(60) ≈ 1.9411 L/s. */

/** Q (Caudal) probable en L/s por la curva legada. 0 si n <= 0 o no finito. */
export function legacyHunter(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 240 ? 0.1163 * Math.pow(n, 0.6875) : 0.074 * Math.pow(n, 0.7504);
}

/** Q (Caudal) legado redondeado a 3 decimales (L/s) para las tablas de agua. Ej: legacyHunterQ(100) = 2.758. */
export function legacyHunterQ(n: number): number {
  return Math.round(legacyHunter(n) * 1000) / 1000;
}
