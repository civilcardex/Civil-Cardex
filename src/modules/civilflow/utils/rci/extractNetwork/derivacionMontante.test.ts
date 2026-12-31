/**
 * Detección del montante de derivación: manda el par (montante, trazo) a menor distancia
 * global — con dos montantes próximos no gana el primero del listado con cualquier trazo
 * dentro de tolerancia (ped. usuario 2026-12-30: «se está detectando mal el montante»).
 * Ej: MRCI1 a 1 px del extremo y MRCI2 pegado (0 px) → derivación sobre MRCI2.
 */
import { describe, expect, it } from 'vitest';
import { leerEntradaDePiso } from './floorDrawingInput.ts';
import type { DrawingData } from '../../drawingSyncTypes.ts';

describe('derivacionDe: montante más cercano', () => {
  it('elige el montante pegado al extremo aunque otro montante aparezca primero', () => {
    const doc = {
      ramales: [
        {
          id: 'r1',
          net: 'rci',
          tipo: 'ramal',
          label: 'RRCI6',
          pts: [
            [0, 0],
            [100, 0],
          ],
        },
      ],
      bajantes: [
        { id: 'M_LEJANO', code: 'MRCI9', net: 'rci', tipo: 'montante', x: 101, y: 0 },
        { id: 'M_PEGADO', code: 'MRCI1', net: 'rci', tipo: 'montante', x: 100, y: 0 },
      ],
    } as unknown as DrawingData;
    const entrada = leerEntradaDePiso({ planId: 'p1' }, doc);
    expect(entrada?.deriv?.montDer.id).toBe('M_PEGADO');
    expect(entrada?.montDer?.id).toBe('M_PEGADO');
  });
});
