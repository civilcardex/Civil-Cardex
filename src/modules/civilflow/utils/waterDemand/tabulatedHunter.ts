import type { FilaTablaHunter } from './types.ts';

/** Valida una tabla Hunter (metodo de probabilidad de uso simultaneo tabulado): mínimo 2 filas, UC (Unidades de Consumo) estrictamente crecientes, Q (Caudal) finito >= 0. Lanza Error si no cumple. Ej: [{uc:0,qLps:0},{uc:10,qLps:1}] pasa; UC repetidas no. */
export function validarTablaHunter(tabla: FilaTablaHunter[]): void {
  if (!Array.isArray(tabla) || tabla.length < 2) {
    throw new Error('Tabla Hunter inválida: se necesitan al menos 2 filas');
  }
  for (let i = 0; i < tabla.length; i++) {
    const f = tabla[i];
    if (!Number.isFinite(f.uc) || f.uc < 0 || !Number.isFinite(f.qLps) || f.qLps < 0) {
      throw new Error(`Tabla Hunter inválida en fila ${i}: UC y Q deben ser finitos >= 0`);
    }
    if (i > 0 && f.uc <= tabla[i - 1].uc) {
      throw new Error('Tabla Hunter inválida: UC debe ser estrictamente creciente');
    }
  }
}

/** Q (Caudal) probable por interpolación lineal sobre una tabla Hunter verificada. n <= 0 -> 0. n por encima del máximo tabulado -> null (sin extrapolación inventada). n por debajo del primer UC -> primer Q (la tabla debe empezar en 0 para dominar desde el origen; si no, también devuelve el primer Q y el llamador debe validar su dominio). Ej: tabla 0->0, 100->2.7: interpolado(50) = 1.35. */
export function tabulatedHunter(tabla: FilaTablaHunter[], n: number): number | null {
  validarTablaHunter(tabla);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const primero = tabla[0];
  if (n <= primero.uc) return primero.qLps;
  const ultimo = tabla[tabla.length - 1];
  if (n > ultimo.uc) return null;
  for (let i = 1; i < tabla.length; i++) {
    const b = tabla[i];
    if (n <= b.uc) {
      const a = tabla[i - 1];
      const t = (n - a.uc) / (b.uc - a.uc);
      return a.qLps + t * (b.qLps - a.qLps);
    }
  }
  return ultimo.qLps;
}
