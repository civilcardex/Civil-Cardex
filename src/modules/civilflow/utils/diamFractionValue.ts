import { diamPulgFromLabel } from './diamInchesFromLabel.ts';

/**
 * Valor decimal de una etiqueta de diámetro ("1/2\"" -> 0.5, "2 3/4\"" -> 2.75, "20 mm" -> 20).
 * ÚNICA fuente: panel de acometida y tabla de acometida la compartían copiada (dos verdades).
 * Las fracciones de pulgada (ASCII, mixtas o Unicode) las resuelve `diamPulgFromLabel`; los
 * valores con unidad propia (mm) o crudos se devuelven tal cual, sin convertir.
 * @param valStr etiqueta del diámetro.
 * @returns el valor decimal; 0 si no hay número legible.
 */
export function diamFractionValue(valStr: string): number {
  if (!valStr) return 0;
  const s = String(valStr).trim();
  // Solo se delega lo que de verdad es una etiqueta en pulgadas: con "mm" o un número
  // desnudo el valor es de otra unidad y convertirlo a pulgadas cambiaría el número.
  if (!/mm/i.test(s) && /\d\s*\/\s*\d|["″”]|[½⅓⅔¼¾⅛⅜⅝⅞]/.test(s)) {
    const pulg = diamPulgFromLabel(s);
    if (pulg) return pulg;
  }
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  return isNaN(num) ? 0 : num;
}
