/**
 * Caso RRCI4×RRCI9 (pedido del usuario 2026-12-09, extractor RCI — Red Contra Incendio):
 * el ramal horizontal se pasa de largo a la derecha del tronco vertical — su punta cruza
 * el cuerpo y queda a 0,40 m del cruce, fuera de la tolerancia de contacto del tronco
 * (0,30 m). Debe conectar EN el cruce; con muñón de 0,80 m ya es demasiado.
 */
import { describe, it, expect } from 'vitest';
import { mejorConexion } from '../extractNetwork/puras.ts';
import type { TrazoDib } from '../extractNetwork/types.ts';

/** Trazo mínimo en px con su largo ya en metros (escala de los casos: 100 px = 1 m). */
function trazo(id: string, pts: number[][], lMetros: number, orden: number): TrazoDib {
  return {
    el: { id, net: 'rci', tipo: 'ramal', pts, totalL: lMetros },
    id: `p2|${id}`,
    a: { x: pts[0][0], y: pts[0][1] },
    b: { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] },
    L: lMetros,
    roci: 1,
    rociTot: 1,
    acc: [],
    mat: '',
    dn: '',
    orden,
  } as unknown as TrazoDib;
}

describe('mejorConexion — cruce del tronco con muñón corto', () => {
  // Tronco vertical de 800 px = 8 m (100 px/m); el ramal llega horizontal a y=400 (mitad).
  const tronco = trazo(
    'RRCI9',
    [
      [500, 0],
      [500, 800],
    ],
    8,
    0,
  );
  const troncoPos = [{ t: tronco, o: 0, fin: 8, remotoEsA: true }];
  const posMont = { x: 9999, y: 9999 };

  it.each([40, 50])('muñón de %i cm tras cruzar: conecta en el punto de cruce', (munonPx) => {
    const ramal = trazo(
      'RRCI4',
      [
        [100, 400],
        [500 + munonPx, 400],
      ],
      (400 + munonPx) / 100,
      1,
    );
    const mejor = mejorConexion(ramal, troncoPos, posMont, 8, [tronco, ramal], new Map(), 0.01);
    expect(mejor).not.toBeNull();
    expect(mejor!.punto).toEqual({ x: 500, y: 400 });
    expect(mejor!.pos).toBeCloseTo(4, 6);
  });

  it('muñón de 0,80 m tras cruzar: NO conecta (se pasó demasiado)', () => {
    const ramal = trazo(
      'RRCI4',
      [
        [100, 400],
        [580, 400],
      ],
      4.8,
      1,
    );
    const mejor = mejorConexion(ramal, troncoPos, posMont, 8, [tronco, ramal], new Map(), 0.01);
    expect(mejor).toBeNull();
  });

  it('sin cruce (se detiene antes, a 0,40 m del cuerpo): tampoco conecta por esta vía', () => {
    const ramal = trazo(
      'RRCI4',
      [
        [100, 400],
        [460, 400],
      ],
      3.6,
      1,
    );
    const mejor = mejorConexion(ramal, troncoPos, posMont, 8, [tronco, ramal], new Map(), 0.01);
    expect(mejor).toBeNull();
  });
});
