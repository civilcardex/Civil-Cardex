import { diamPulgFromLabel } from './diamInchesFromLabel.ts';

/**
 * Valor decimal de una etiqueta de diámetro ("1/2\"" → 0.5, "20 mm" → 20): única fuente
 * compartida por panel y tabla de acometida; lo que no es pulgada vuelve tal cual, sin convertir.
 * Ej: diamFractionValue('2 3/4"') → 2.75.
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
