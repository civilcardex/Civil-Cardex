// Curva de Hunter SIMPLIFICADO — ÚNICA copia de la fórmula en toda la app (decisión de
// producto 2026-11-16): el caudal probable depende SOLO de las unidades (UC en agua, UD en
// desagüe) — sin factor K de simultaneidad ni número de descargas. Si la norma cambia, se
// parchea ESTE archivo y los 4 módulos (agua, sanitaria, bomba, calentador) quedan al día.

/**
 * Q (Caudal) probable en L/s por curva de Hunter (metodo de probabilidad de uso simultaneo)
 * simplificada, sin redondear y con quiebre en 240 unidades (240 entra en la rama alta).
 * Devuelve 0 si `n <= 0`. Ej: hunterCurva(40) ≈ 1.4689 L/s; hunterCurva(60) ≈ 1.9411 L/s.
 * @param n - UC (Unidades de Consumo) o UD (Unidades de Desague) acumuladas.
 * @returns Q (Caudal) probable sin redondear en L/s (0 si `n <= 0`).
 */
export function hunterCurva(n: number): number {
  if (n <= 0) return 0;
  // Quiebre en 240 (240 cae en la rama alta). Coeficientes verificados contra los docs (/docs).
  return n < 240 ? 0.1163 * Math.pow(n, 0.6875) : 0.074 * Math.pow(n, 0.7504);
}

/**
 * Q (Caudal) probable por Hunter (metodo de probabilidad de uso simultaneo) redondeado a 3
 * decimales (L/s) para las tablas de agua. Devuelve 0 si `n <= 0`.
 * Ej: hunterQ(60) → 1.941 L/s; hunterQ(300) → 5.346 L/s.
 * @param n - UC (Unidades de Consumo) acumuladas.
 * @returns Q (Caudal) probable en L/s con 3 decimales.
 */
export function hunterQ(n: number): number {
  return Math.round(hunterCurva(n) * 1000) / 1000;
}
