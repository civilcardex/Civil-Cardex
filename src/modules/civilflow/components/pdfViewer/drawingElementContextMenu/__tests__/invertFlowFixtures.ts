import type { PlanoRamal } from '../../../../lib/PlanoEngine/PlanoState.ts';

/** Ramal mínimo de prueba (R1 af de [0,0] a [100,0]) con los campos extra dados. Ej: mkRamal({ id: 'A', aparatoFin: 'lv' }); */
export function mkRamal(partial: Record<string, unknown>): PlanoRamal {
  return {
    id: 'R1',
    net: 'af',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [100, 0],
    ],
    ...partial,
  } as unknown as PlanoRamal;
}
