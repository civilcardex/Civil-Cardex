/**
 * M-02b (revisión 2026-12-11): cálculo puro de piezas del tronco del extractor RCI
 * (Red Contra Incendio). Base: dos trazos de 10 m (t1: 0→10, t2: 10→20, ambos
 * remotoEsA) con un nudo en la unión (pos 10, letra A) y la derivación en pos 20 (letra B).
 */
import { describe, expect, it } from 'vitest';
import { calcularPiezasTronco } from './trunkPieces.ts';
import type { TrazoDib } from './types.ts';

/** Trazo sintético de 10 m; `escenario` lo especializa a t1/t2 con sus accesorios. */
const trazo = (over: Partial<TrazoDib>): TrazoDib =>
  ({
    id: 'p1|t1',
    el: {
      id: 't1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [10, 0],
      ],
    },
    a: { x: 0, y: 0 },
    b: { x: 10, y: 0 },
    L: 10,
    roci: 0,
    rociTot: 0,
    acc: [],
    mat: '',
    dn: '',
    orden: 1,
    ...over,
  }) as unknown as TrazoDib;

/** Escenario base de la cabecera con los accesorios de cada trazo ya puestos por el caso. */
const escenario = (acc1: TrazoDib['acc'], acc2: TrazoDib['acc']) => {
  const t1 = trazo({ id: 'p1|t1', orden: 1, acc: acc1 });
  const t2 = trazo({
    id: 'p1|t2',
    orden: 2,
    el: {
      id: 't2',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [10, 0],
        [20, 0],
      ],
    },
    a: { x: 10, y: 0 },
    b: { x: 20, y: 0 },
    acc: acc2,
  });
  return {
    troncoPos: [
      { t: t1, o: 0, fin: 10, remotoEsA: true },
      { t: t2, o: 10, fin: 20, remotoEsA: true },
    ],
    nudos: [{ pos: 10, letra: 'A', ramales: [] }],
    letrasDePos: new Map([
      ['10.0000', 'A'],
      ['20.0000', 'B'],
    ]),
    letraDeriv: 'B',
    totalTronco: 20,
  };
};

describe('calcularPiezasTronco', () => {
  it('corta en el nudo, reparte accesorios por pieza y fusiona la primera sin nudo', () => {
    const { piezas, piezasUtiles } = calcularPiezasTronco(
      escenario(
        [{ tipo: 'codo90', idx: 0 }],
        [
          { tipo: 'codo45', idx: 0 },
          { tipo: 'tee', idx: 1 },
        ],
      ),
    );
    // OJO: la fusión muta piezasUtiles[0], que es el MISMO objeto que piezas[1] (filter
    // comparte referencias): tras fusionar, piezas[1].posIni ya vale 0 y suma el c90 de la 1ª.
    expect(piezas.map((p) => [p.id, p.posIni, p.posFin, p.de, p.a])).toEqual([
      ['p1|t1', 0, 10, null, 'A'],
      ['p1|t2', 0, 20, 'A', 'B'],
    ]);
    // Accesorios por posición: codo90 en pos 0 (pieza 1), codo45 en pos 10 (pieza 2);
    // la tee en pos 20 no entra en ninguna (el reparto corta en < posFin).
    // La 2ª pieza ya lleva la fusión aplicada (c90 1 = el suyo 0 + el de la primera).
    expect(piezas.map((p) => [p.c90, p.c45, p.teeDib])).toEqual([
      [1, 0, 0],
      [1, 1, 0],
    ]);
    // Útiles: solo la segunda (tiene nudo de inicio), y absorbe la primera (posIni 0, +su c90).
    expect(piezasUtiles).toHaveLength(1);
    expect(piezasUtiles[0]).toMatchObject({
      id: 'p1|t2',
      posIni: 0,
      posFin: 20,
      de: 'A',
      a: 'B',
      c90: 1,
      c45: 1,
      teeDib: 0,
    });
  });

  it('dedupe: la misma unión estampada en ambos trazos del quiebre cuenta una sola vez', () => {
    const { piezas } = calcularPiezasTronco(
      escenario([{ tipo: 'codo90', idx: 1 }], [{ tipo: 'tee', idx: 0 }]),
    );
    // Ambas en pos 10: gana la primera tras ordenar (codo90 de t1); la tee duplicada se descarta.
    expect(piezas[1]).toMatchObject({ c90: 1, teeDib: 0 });
  });

  it('sin ningún nudo: todas las piezas salen como útiles (no se pierde el tronco)', () => {
    const args = escenario([], []);
    const { piezas, piezasUtiles } = calcularPiezasTronco({
      ...args,
      nudos: [],
      letrasDePos: new Map([['20.0000', 'B']]),
    });
    expect(piezas).toHaveLength(1);
    expect(piezasUtiles).toHaveLength(1);
    expect(piezasUtiles[0]).toMatchObject({ id: 'p1|t1', posIni: 0, posFin: 20, de: null, a: 'B' });
  });
});
