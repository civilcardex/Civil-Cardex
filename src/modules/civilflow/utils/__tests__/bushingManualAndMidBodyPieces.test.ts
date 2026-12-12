import { describe, it, expect } from 'vitest';
import { calcularBushing } from '../accessoriesTable/bushing.ts';
import type { TribDibujo } from '../accessoriesTable/collection.ts';
import { registrar, veces, ramal, bajante } from './bushingTestHelpers.ts';

describe('calcularBushing · pieza manual en el empalme con el bajante', () => {
  it('codo manual en el extremo que toca al bajante: no se auto-agrega otro codo 90°', () => {
    const { calls, addAcc } = registrar();
    const r = ramal({
      pts: [
        [0, 0],
        [-50, 0],
      ],
      accesorioInicio: 'codo90rm',
    });
    const { bajanteBushing } = calcularBushing(
      'san',
      [bajante()],
      [r],
      [],
      [],
      [],
      {},
      {},
      [],
      {},
      addAcc,
    );
    expect(veces(calls, '4"', 'codo90rm')).toBe(0);
    expect(veces(calls, '2"×4"', 'yeeSimple')).toBe(1);
    expect(bajanteBushing).toEqual({ '4_2': 1 });
  });
});

describe('calcularBushing · tees y codos a mitad de cuerpo (redes sin yee: af/ac/gas)', () => {
  const CATALOGO_AF = [
    { id: 'codo90rm', nombre: 'Codo 90°' },
    { id: 'teeReduccion', nombre: 'Tee reducción' },
    { id: 'teeLado', nombre: 'Tee lado' },
  ];

  it('af: codo accMed a mitad de ramal se cuenta como "codoMedio90" aunque el glifo no se dibuje', () => {
    const { calls, addAcc } = registrar();
    const r = ramal({
      diametro: '2"',
      pts: [
        [0, 0],
        [50, 0],
        [100, 0],
      ],
      accMed: { accMed1: 'codo90rm' },
    });
    calcularBushing('af', [], [r], [], [], [], {}, {}, CATALOGO_AF, {}, addAcc);
    expect(veces(calls, '2"', 'codoMedio90')).toBe(1);
  });

  it('af: tee accMed con tributario que llega al punto → nomenclatura host×continuación×derivación', () => {
    const { calls, addAcc } = registrar();
    const host = ramal({
      diametro: '2"',
      pts: [
        [0, 0],
        [50, 0],
        [100, 0],
      ],
      accMed: { accMed2: 'teeReduccion' },
    });
    const trib = ramal({
      id: 'T1',
      diametro: '3"',
      pts: [
        [100, 0],
        [100, 50],
      ],
    }) as unknown as TribDibujo;
    calcularBushing('af', [], [host], [trib], [], [], {}, {}, CATALOGO_AF, {}, addAcc);
    // derivación (trib no colineal) 3" → "2"×2"×3""
    expect(veces(calls, '2"×2"×3"', 'teeReduccion')).toBe(1);
  });

  it('af: tee en el EXTREMO del ramal (accesorioFin) sin derivación → una sola medida', () => {
    const { calls, addAcc } = registrar();
    const r = ramal({ diametro: '2"', accesorioFin: 'teeLado' });
    calcularBushing('af', [], [r], [], [], [], {}, {}, CATALOGO_AF, {}, addAcc);
    expect(veces(calls, '2"', 'teeLado')).toBe(1);
  });

  it('tributarios: sus codos accMed y tees de extremo van con una sola medida', () => {
    const { calls, addAcc } = registrar();
    const trib = {
      id: 'T1',
      label: 'T1',
      diametro: '1-1/2"',
      pts: [
        [0, 0],
        [10, 0],
      ],
      accMed: { accMed1: 'codo90rm' },
      accesorioFin: 'teeLado',
      planId: 'p1',
    } as unknown as TribDibujo;
    calcularBushing('af', [], [], [trib], [], [], {}, {}, CATALOGO_AF, {}, addAcc);
    expect(veces(calls, '1-1/2"', 'codoMedio90')).toBe(1);
    expect(veces(calls, '1-1/2"', 'teeLado')).toBe(1);
  });
});
