import { describe, it, expect } from 'vitest';
import type { PlanoRamal } from '../PlanoState.ts';
import { clasificarUnionesRci } from '../intersectionTrim.ts';

function mkRamal(
  id: string,
  net: string,
  pts: number[][],
  extra: Partial<PlanoRamal> = {},
): PlanoRamal {
  return {
    id,
    net,
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini: '',
    fin: '',
    piso: '',
    dz: '',
    uc: 0,
    material: '',
    diametro: '',
    bloqueado: false,
    ...extra,
  } as PlanoRamal;
}

describe('clasificarUnionesRci — agrupación por punto', () => {
  const dentro = () => false;

  it('2 emparejamientos colineales en el MISMO punto = 1 unión clara (unirTodas); en puntos distintos = 2 claras', () => {
    const vert1 = mkRamal('A', 'rci', [
      [100, -50],
      [100, 0],
    ]);
    const vert2 = mkRamal('B', 'rci', [
      [100, 0],
      [100, 50],
    ]);
    const cruz = clasificarUnionesRci(
      mkRamal('N', 'rci', [
        [0, 0],
        [220, 0],
      ]),
      [vert1, vert2],
      dentro,
    );
    expect(cruz).toHaveLength(1);
    expect(cruz[0].clara).toBe(true);
    expect(cruz[0].unirTodas).toBe(true);
    expect(cruz[0].candidatos).toHaveLength(2);

    const r1 = mkRamal('R1', 'rci', [
      [0, -100],
      [150, -100],
    ]);
    const r2 = mkRamal('R2', 'rci', [
      [0, 100],
      [150, 100],
    ]);
    const conector = clasificarUnionesRci(
      mkRamal('C', 'rci', [
        [50, -100],
        [50, 100],
      ]),
      [r1, r2],
      dentro,
    );
    expect(conector).toHaveLength(2);
    expect(conector.every((u) => u.clara)).toBe(true);
  });

  it('cruce sin unión (otra red u otro piso) no produce candidatos', () => {
    const tronco = mkRamal(
      'N',
      'rci',
      [
        [0, 0],
        [220, 0],
      ],
      { piso: '1' },
    );
    const cruz = clasificarUnionesRci(
      tronco,
      [
        mkRamal(
          'X',
          'rci',
          [
            [100, -40],
            [100, 40],
          ],
          { piso: '1' },
        ),
      ],
      dentro,
    );
    expect(cruz).toHaveLength(0); // se atraviesa sin tocar extremos: sin unión
    const otraRed = clasificarUnionesRci(
      tronco,
      [
        mkRamal(
          'Y',
          'af',
          [
            [100, -50],
            [100, 0],
          ],
          { piso: '1' },
        ),
      ],
      dentro,
    );
    expect(otraRed).toHaveLength(0);
    const otroPiso = clasificarUnionesRci(
      tronco,
      [
        mkRamal(
          'Z',
          'rci',
          [
            [100, -50],
            [100, 0],
          ],
          { piso: '2' },
        ),
      ],
      dentro,
    );
    expect(otroPiso).toHaveLength(0);
  });
});
