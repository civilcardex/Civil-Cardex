/**
 * Fábricas compartidas de los tests del modelo de filas RCI (Red Contra Incendio)
 * (rowsModel.test.ts y hermanos). Sin estado mutable compartido: cada llamada a
 * `ejemploRows` calcula un ejemplo de verificación nuevo, así que ningún archivo
 * contamina a otro a través de este helper.
 */
import { expect } from 'vitest';
import { compute, clasificar } from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import type { RciState } from '../../../lib/rci/types.ts';

/** El ejemplo de verificación ya clasificado y calculado, listo para las filas.
 *  Ej: `const { st, tips, R } = ejemploRows();` */
export function ejemploRows() {
  const st: RciState = ejemploVerificacion();
  const tips = clasificar(st);
  const R = compute(st, tips);
  return { st, tips, R };
}

/** Aserción de cercanía con tolerancia absoluta (0,05 por defecto, en la unidad del
 *  valor comparado: psi, gpm, m...). Ej: `cerca(a.Preq, 19.7)` pasa si Preq ≈ 19,70 psi. */
export const cerca = (x: number | null | undefined, esperado: number, tol = 0.05): void => {
  expect(x).not.toBeUndefined();
  expect(Math.abs((x as number) - esperado)).toBeLessThanOrEqual(tol);
};
