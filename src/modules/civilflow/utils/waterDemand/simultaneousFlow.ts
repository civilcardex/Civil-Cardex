/** Caudal probable por simultaneidad (Ecuador/Argentina): Q = k · Σqᵢ con k (coeficiente de simultaneidad) y caudales individuales qᵢ (L/s) dados por la jurisdicción/proyecto. NO inventa k: el llamador debe pasarlo validado. Lanza Error si k no está en (0, 1] o algún qᵢ es negativo/no finito. Ej: k 0.5, q [1, 2] -> 1.5 L/s. */
/** Coeficiente de simultaneidad de la Guía ERAS/AySA (Argentina): K = Kc·a con
 *  Kc = 1/√(n−2) tal como está IMPRESO (cap. 3, pág. 9/30) y a = 1 oficinas privadas/vivienda
 *  individual · 2 multifamiliar/oficinas públicas/educativo · 3 edificios públicos/aeropuertos/
 *  salud · 4 detención/deportivo/comercial/terminales. OJO: lo impreso da Kc = 1 con n = 3 y
 *  sería infinito con n = 2, contradiciendo «Kc < 1» y «n ≥ 2» del propio texto: se conserva
 *  como referencia hasta que AySA lo aclare. Devuelve null si n < 3 (no calculable).
 *  Ej: n = 4, a = 1 -> 1/√2 ≈ 0.7071. */
export function coeficienteSimultaneidadEras(nArtefactos: number, a: 1 | 2 | 3 | 4): number | null {
  if (!Number.isFinite(nArtefactos) || nArtefactos < 3) return null;
  return (1 / Math.sqrt(nArtefactos - 2)) * a;
}

export function caudalSimultaneidadLps(caudalesLps: number[], k: number): number {
  if (!Number.isFinite(k) || k <= 0 || k > 1) {
    throw new Error('Coeficiente de simultaneidad inválido: debe estar en (0, 1]');
  }
  let suma = 0;
  for (const q of caudalesLps) {
    if (!Number.isFinite(q) || q < 0) {
      throw new Error('Caudal individual inválido: debe ser finito >= 0');
    }
    suma += q;
  }
  return k * suma;
}
