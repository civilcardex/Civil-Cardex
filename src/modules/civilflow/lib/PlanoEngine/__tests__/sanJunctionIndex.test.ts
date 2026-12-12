import { junctionEngine as makeEngine } from './sanJunctionFixtures.ts';
import { describe, it, expect } from 'vitest';
import { crearCtxSanJunction } from '../sanJunctionGeometry.ts';
import { detectarJunctiones } from '../sanJunctionDetect.ts';

/**
 * Índice local de sanJunctionDetect: la detección debe seguir viendo lo mismo que el barrido
 * completo (vértices y CUERPOS que pasan por el punto) aunque ahora consulte por celda.
 * Ej: una T donde el tronco pasa de largo sin vértice en la unión.
 */

const ramal = (o: object) => ({ id: 'RS1', net: 'san', tipo: 'ramal', ...o }) as never;

describe('detectarJunctiones con índice por celda', () => {
  it('tee con tronco que PASA por el punto (sin vértice): el cuerpo entra en la unión', () => {
    const eng = makeEngine([
      // Tronco largo: su cuerpo cruza (5,0), no tiene vértice ahí.
      ramal({
        pts: [
          [-10, 0],
          [20, 0],
        ],
      }),
      ramal({
        id: 'RS2',
        pts: [
          [5, -5],
          [5, 0],
        ],
      }),
      ramal({
        id: 'RS3',
        pts: [
          [5, 0],
          [5, 10],
        ],
      }),
    ]);
    const ctx = crearCtxSanJunction(
      eng,
      eng.ramales.filter((r) => r.net === 'san'),
    );
    const res = detectarJunctiones(eng, ctx);
    // El primer ramal que toca el punto (por cuerpo) es el tronco RS1.
    expect(res.teeRamalIds).toContain('RS1');
    expect(res.junctionPositions.length).toBe(0);
  });

  it('yee doble persistida: el escape de bandera muerta sigue funcionando con el índice', () => {
    // Yee convertida en tee: par persistido en (10,0) y geometría de tee genuina. El punto par
    // ya no es unión viva (ningún ramal lo toca) → la bandera debe limpiarse.
    const conBandera = ramal({
      pts: [
        [0, 0],
        [10, 0],
      ],
      yeeDobleAt: [
        [10, 0],
        [20, 20],
      ],
    });
    const eng = makeEngine([
      conBandera,
      ramal({
        id: 'RS2',
        pts: [
          [10, -5],
          [10, 0],
        ],
      }),
      ramal({
        id: 'RS3',
        pts: [
          [10, 0],
          [10, 10],
        ],
      }),
      ramal({
        id: 'RS4',
        pts: [
          [10, 0],
          [30, 0],
        ],
      }),
    ]);
    const ctx = crearCtxSanJunction(
      eng,
      eng.ramales.filter((r) => r.net === 'san'),
    );
    detectarJunctiones(eng, ctx);
    expect((conBandera as unknown as { yeeDobleAt?: number[][] }).yeeDobleAt).toBeUndefined();
  });
});
