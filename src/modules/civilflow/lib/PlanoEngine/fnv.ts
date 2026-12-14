/** Mezcla FNV-1a de un entero en un hash rodante: combina `n` dentro de `h` y devuelve el hash resultante. Ej: mezclar(h, 65) pliega el código 65 en la firma. */
export function mezclar(h: number, n: number): number {
  let x = h ^ (n | 0);
  x = Math.imul(x, 16777619);
  return x >>> 0;
}
