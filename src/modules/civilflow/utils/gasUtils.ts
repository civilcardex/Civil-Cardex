import { APARATOS_DEF } from '../constants';

/** Aparatos de gas (Gas) del catálogo con caudal propio (qgas > 0, grupo 'g'): estufa, calentador, secadora... */
export const GAS_APPARATUS = APARATOS_DEF.filter((a) => a.grupo === 'g' && (a.qgas || 0) > 0);
import { CAT_GAS } from '../constants/engineeringDataGas.ts';

/**
 * Factor de simultaneidad para gas (Gas) por número total de aparatos del tramo según NTC (Norma
 * Tecnica Colombiana) 3728 num. 5.3: ≤2 → 1.0 · 3–5 → 0.8 · 6–10 → 0.7 · 11–20 → 0.6 · >20 → 0.5.
 * Ej: fsGas(7) → 0.7.
 * @param nTotal - Número total de aparatos de gas en el tramo.
 * @returns Factor adimensional en `[0.5, 1.0]`.
 */
export function fsGas(nTotal: number): number {
  if (nTotal <= 2) return 1.0;
  if (nTotal <= 5) return 0.8;
  if (nTotal <= 10) return 0.7;
  if (nTotal <= 20) return 0.6;
  return 0.5;
}

/** Caudal probable del tramo de gas (m³/h): suma de consumos por aparato × factor fs de la
 *  tabla NTC 3728 5.3 según el número TOTAL de aparatos. El consumo por aparato sale del
 *  catálogo según el tipoGas del proyecto: GN (qgas) o GLP (qglp del CAT_GAS).
 *  Ej: {est4: 2} GN → fs(2)=1.0 × 2×1.35 = 2.7 m³/h; {cal11:1} GLP → fs(1)=1.0 × 0.75.
 *  @param counts cuántos aparatos hay de cada id ('estufa': 4).
 *  @param tipoGas tipo de gas del proyecto ('gn' por defecto).
 *  @returns caudal probable en m³/h; 0 si no hay aparatos. */
export function renouardByType(
  counts: Record<string, number>,
  tipoGas: 'gn' | 'glp' = 'gn',
): number {
  let totalN = 0;
  let sumaQ = 0;
  for (const ap of GAS_APPARATUS) {
    const n = counts[ap.id] || 0;
    if (n <= 0) continue;
    totalN += n;
    let q = ap.qgas;
    if (tipoGas === 'glp') {
      /* Plan aparatos 2026-11-30: el consumo GLP sale del catálogo; si el aparato no tiene
       * qglp el tramo queda PENDIENTE (no se mide con el consumo GN). Aquí se excluye del
       * caudal y `hayConsumoGlpFaltante` lo señala para que el diseño marque pendiente. */
      const cat = CAT_GAS.find((c) => c.id === ap.id);
      if (cat?.qglp == null || !(cat.qglp > 0)) continue;
      q = cat.qglp;
    }
    sumaQ += q * n;
  }
  if (totalN === 0) return 0;
  return round2(fsGas(totalN) * sumaQ);
}

/**
 * Indica si algún aparato de gas (Gas) con conteo `> 0` carece de consumo GLP (Gas Licuado de
 * Petróleo, `qglp > 0`) en `CAT_GAS`. El diseño de gas usa esto para dejar el tramo pendiente en
 * lugar de certificar con un Q (Caudal) parcial. Ej: `{ est4: 1 }` → `false` (est4 tiene qglp = 0.54).
 * @param counts - Mapa `idAparato → cantidad`.
 * @returns `true` si algún aparato presente en `GAS_APPARATUS` no tiene `qglp > 0` en `CAT_GAS`.
 */
export function hayConsumoGlpFaltante(counts: Record<string, number>): boolean {
  return GAS_APPARATUS.some((ap) => {
    const n = counts[ap.id] || 0;
    if (n <= 0) return false;
    const cat = CAT_GAS.find((c) => c.id === ap.id);
    return cat == null || cat.qglp == null || !(cat.qglp > 0);
  });
}

// Factores de corrección del Excel "Calculo red de Gas KML" (celdas AB/AC/AD): cada
// factor se REDONDEA a 2 decimales antes de multiplicar — así lo hace la hoja y así
// debe salir en las columnas "Por Altitud / Por Temperatura / Por Densidad Relativa".
const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Presión atmosférica (kPa) estimada a partir de la altitud en msnm (metros sobre el nivel del
 * mar), redondeada a 2 decimales y devuelta como texto. Si `alt` no es numérico usa 0 msnm (101.33).
 * Ej: patmDeAltitud(2640) (Bogotá) → '73.38'.
 * @param alt - Altitud de la ciudad en msnm.
 * @returns Presión atmosférica en kPa formateada como cadena (hasta 2 decimales).
 */
export function patmDeAltitud(alt: string | number): string {
  const m = Number(alt) || 0;
  return String(Math.round(101.325 * Math.pow(1 - m / 44330, 5.256) * 100) / 100);
}

/** Parsea un número escrito con coma o punto decimal. Devuelve `defecto` si no es finito
 *  y positivo (H-09: «74,5» es válido; «74,5kPa», 0 y negativos no). */
export function numeroPositivo(v: string | number | null | undefined, defecto: number): number {
  const n = Number(
    String(v ?? '')
      .trim()
      .replace(',', '.'),
  );
  return Number.isFinite(n) && n > 0 ? n : defecto;
}

/**
 * Factores de corrección del consumo de gas (Gas) por altitud (`fAlt`), temperatura (`fTemp`) y
 * densidad relativa (`fDens`), redondeados a 2 decimales cada uno; entradas inválidas caen a
 * 101.325 kPa, 23 °C y DR = 0.67. Ej: `{ patm: '73.38', temp: '20', densRel: '0.67' }` → `{ fAlt: 1.38, fTemp: 0.99, fDens: 1 }`.
 * @param datos - Presión atmosférica (kPa), temperatura (°C) y densidad relativa como texto.
 * @returns Valores parseados (`pAtm`, `DR`) y factores redondeados a 2 decimales.
 */
export function factoresGas(datos: { patm: string; temp: string; densRel: string }) {
  const pAtm = numeroPositivo(datos.patm, 101.325);
  const T = numeroPositivo(datos.temp, 23);
  const DR = numeroPositivo(datos.densRel, 0.67);
  return {
    pAtm,
    DR,
    fAlt: round2(101.325 / pAtm),
    fTemp: round2(Math.sqrt(288 / (273 + T))),
    fDens: round2(Math.sqrt(0.67 / DR)),
  };
}

/**
 * Q (Caudal) de diseño del tramo de gas (Gas) en m³/h: aplica los 3 factores de sitio, redondea
 * a 2 decimales e impone el piso normativo de 2.7 m³/h.
 * Ej: qDisenoGas(2.7, { fAlt: 1.38, fTemp: 0.99, fDens: 1 }) → 3.69 m³/h; qRenouard = 1.0 con factores 1 → 2.7 m³/h.
 * @param qRenouard - Q (Caudal) probable sin corregir (m³/h).
 * @param f - Factores de corrección devueltos por `factoresGas`.
 * @returns Q (Caudal) de diseño en m³/h (`>= 2.7`).
 */
export function qDisenoGas(qRenouard: number, f: ReturnType<typeof factoresGas>): number {
  return Math.max(round2(qRenouard * f.fAlt * f.fTemp * f.fDens), 2.7);
}
