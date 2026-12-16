/**
 * Geometrías comunes literales para las suites de nudos RCI (Red Contra Incendio):
 * entradas literales compartidas, sin expectativas calculadas por la implementación.
 * Cada llamada construye un documento nuevo, sin estado compartido entre casos.
 */
import { computeRed, type Red } from '../../../lib/rci/index.ts';
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { ejemploRows } from './rowsModelTestHelpers.ts';

/** Ejemplo de verificación compartido (K/Pmin del rociador de referencia). */
export const { R } = ejemploRows();

/** Calcula una red con los criterios del ejemplo (Húmedo, Vmax 6, Pcomp 175, hD 2,5). */
export function calcularRed(redP1: Red) {
  return computeRed(redP1, redP1.raiz || 'A', R.roc, {
    K: R.roc.K,
    Pmin: R.roc.Pmin,
    sistema: 'Húmedo',
    Vmax: 6,
    Pcomp: 175,
    PreqSP: 0,
    claseSP: 'Clase III',
    branches: {},
    hD: 2.5,
  });
}

/** Tronco vertical en x=20 con montante arriba (20, 10); los demás ramales los pone cada caso. */
export function docTroncoVertical20(ramales: RawElement[]): DrawingData {
  return {
    ramales: [
      {
        id: 'tronco',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [20, 0],
          [20, 10],
        ],
        totalL: 10,
      },
      ...ramales,
    ],
    bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20, y: 10 }],
  };
}

/** Tronco colineal t1+t2 (0→3,87→5,79) con montante en (5,79, 0) y el ramal final literal de cada caso. */
export function docTroncoColinealCon(r1: RawElement): DrawingData {
  return {
    ramales: [
      {
        id: 't1',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [3.87, 0],
        ],
        totalL: 3.87,
      },
      {
        id: 't2',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [3.87, 0],
          [5.79, 0],
        ],
        totalL: 1.92,
      },
      r1,
    ],
    bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 5.79, y: 0 }],
  };
}
