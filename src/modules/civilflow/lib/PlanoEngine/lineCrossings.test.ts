import { describe, it, expect } from 'vitest';
import { barrerCrucesUltimoSegmento } from './lineCrossings.ts';
import type { PlanoRamal } from './PlanoState.ts';

// Barrido del último segmento extraído de handleLineDown (A-LINE): la detección devuelve
// contactos ordenados + motivo; las exenciones y el aviso siguen en el controlador y se
// fijan por la entrada real en lineStartStages.test.ts.

function mkRamal(id: string, net: string, pts: number[][], piso = '1'): PlanoRamal {
  return { id, net, tipo: 'ramal', padre: null, pts, totalL: 0, piso } as PlanoRamal;
}

describe('barrerCrucesUltimoSegmento', () => {
  it('contactos en orden de candidatos × tramo (no ordenados a lo largo del segmento)', () => {
    const r2 = mkRamal('RAF2', 'af', [
      [0, 0],
      [100, 0],
      [100, -100],
    ]);
    const r1 = mkRamal('RAF1', 'af', [
      [0, 100],
      [200, 100],
    ]);

    const res = barrerCrucesUltimoSegmento({
      segStart: [50, 150],
      segEnd: [50, -50],
      net: 'af',
      piso: '1',
      ramales: [r2, r1],
    });

    expect(res.motivoRechazo).toBe('cruce');
    expect(res.contactos.map((c) => [c.ramal.id, c.indiceSegmento, c.punto])).toEqual([
      ['RAF2', 0, [50, 0]],
      ['RAF1', 0, [50, 100]],
    ]);
  });

  it('filtra otra red, otro piso, el propio ramal y ramales de menos de 2 puntos', () => {
    const res = barrerCrucesUltimoSegmento({
      segStart: [50, 50],
      segEnd: [50, -50],
      net: 'af',
      piso: '1',
      idRamalActivo: 'RAF9',
      ramales: [
        mkRamal('RSAN', 'san', [
          [0, 0],
          [100, 0],
        ]),
        mkRamal(
          'RAF8',
          'af',
          [
            [0, 0],
            [100, 0],
          ],
          '2',
        ),
        mkRamal('RAF9', 'af', [
          [0, 0],
          [100, 0],
        ]),
        mkRamal('RAF7', 'af', [[50, 0]]),
      ],
    });

    expect(res).toEqual({ contactos: [], motivoRechazo: null });
  });

  it('sin piso en el candidato no filtra; llegar a la punta ajena no es contacto', () => {
    const sinPiso = barrerCrucesUltimoSegmento({
      segStart: [50, 50],
      segEnd: [50, -50],
      net: 'af',
      piso: '1',
      ramales: [
        mkRamal(
          'RAF1',
          'af',
          [
            [0, 0],
            [100, 0],
          ],
          '',
        ),
      ],
    });
    expect(sinPiso.contactos).toHaveLength(1);
    expect(sinPiso.motivoRechazo).toBe('cruce');

    // El detector de intersecciones descarta el toque en una punta (tolerancia 0,5 px):
    // terminar justo sobre el extremo ajeno no produce contacto.
    const aLaPunta = barrerCrucesUltimoSegmento({
      segStart: [100, 50],
      segEnd: [100, 0],
      net: 'af',
      piso: '1',
      ramales: [
        mkRamal('RAF1', 'af', [
          [0, 0],
          [100, 0],
        ]),
      ],
    });
    expect(aLaPunta).toEqual({ contactos: [], motivoRechazo: null });
  });
});
