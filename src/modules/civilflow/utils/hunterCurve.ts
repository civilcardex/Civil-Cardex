// Curva de Hunter (metodo de probabilidad de uso simultaneo) LEGADA — delega en
// waterDemand/legacyHunter.ts (motor de SUMINISTRO). La sanitaria, la ventilación y la bomba
// de residuales ya NO pasan por aquí: tienen sus motores independientes en waterDemand/
// (sanitaryFlow / ventilationFlow / wastewaterPump). Cambiar el suministro no altera esos
// motores. Estos exports se conservan por compatibilidad (agua, acometida, calentador).

/**
 * Q (Caudal) probable en L/s por curva de Hunter (metodo de probabilidad de uso simultaneo)
 * simplificada, sin redondear y con quiebre en 240 unidades (240 entra en la rama alta).
 * Devuelve 0 si `n <= 0`. Ej: hunterCurva(40) ≈ 1.4689 L/s; hunterCurva(60) ≈ 1.9411 L/s.
 * @param n - UC (Unidades de Consumo) o UD (Unidades de Desague) acumuladas.
 * @returns Q (Caudal) probable sin redondear en L/s (0 si `n <= 0`).
 */
import { legacyHunter, legacyHunterQ } from './waterDemand/legacyHunter.ts';

export function hunterCurva(n: number): number {
  return legacyHunter(n);
}

/**
 * Q (Caudal) probable por Hunter (metodo de probabilidad de uso simultaneo) redondeado a 3
 * decimales (L/s) para las tablas de agua. Devuelve 0 si `n <= 0`.
 * Ej: hunterQ(60) → 1.941 L/s; hunterQ(300) → 5.346 L/s.
 * @param n - UC (Unidades de Consumo) acumuladas.
 * @returns Q (Caudal) probable en L/s con 3 decimales.
 */
export function hunterQ(n: number): number {
  return legacyHunterQ(n);
}
