import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals, makeCanvas } from './canvasFixture.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';

import type PlanoEngine from '../PlanoEngine.ts';

import { loadWorkCommand } from '../commands/loadWork.ts';

beforeAll(installCanvasGlobals);

/** Plantilla de carga en piso '2' (rci, Red Contra Incendio): pts y totalL los pone cada caso vía over. */
function ramal(id: string, pts: number[][], over: Record<string, unknown> = {}) {
  return {
    id,
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 22.75,
    label: id,
    ini: '',
    fin: '',
    piso: '2',
    dz: '',
    uc: 0,
    material: 'Acero SCH 40',
    diametro: '1/2"',
    pendiente: 0,
    bloqueado: false,
    ...over,
  };
}

/** Motor real con canvas fixture, zoom 1 y alertas silenciadas: la entrada ejercitada es loadWorkCommand (carga), no eventos de puntero. */
function makeEngine(): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  (eng as unknown as { _onAlertCb: ((t: string, m: string) => void) | null })._onAlertCb = () => {};
  eng.zoom = 1;
  return eng;
}

describe('tee real con rociador en el muñón: se omite la reparación y nada se pierde', () => {
  it('A-01: tee real con ROCIADOR en la punta lejana: se omite la reparación y nada se pierde', () => {
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [
        ramal(
          'RRCI4',
          [
            [800, 1100],
            [1310, 1123.7333],
          ],
          { fin: 'RRCI9' },
        ),
        ramal(
          'RRCI9',
          [
            [1310.0, 1123.7333],
            [1310.5, 1123.7333],
          ],
          {
            totalL: 0.013,
            fin: 'C90C',
            bloqueado: true,
            accesorioFin: 'rociador#7',
            mergesFrom: ['RRCI4', 'RRCI8'],
          },
        ),
        ramal('RRCI26', [
          [1000, 1200],
          [1310.5, 1123.7333],
        ]),
        ramal('RRCI27', [
          [1200, 1000],
          [1310.5, 1123.7333],
        ]),
      ],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    // El muñón sigue ahí con su rociador: no se reabsorbe una pieza cuya punta perdería datos.
    const mun = eng.ramales.find((r) => r.id === 'RRCI9')!;
    expect(mun).toBeTruthy();
    expect(mun.accesorioFin).toBe('rociador#7');
    expect(eng.ramales.find((r) => r.id === 'RRCI4')!.pts).toEqual([
      [800, 1100],
      [1310, 1123.7333],
    ]);
  });

  it('H-12: tee real con rociador en el extremo destino del entrante: se omite la reparación', () => {
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [
        ramal(
          'RRCI4',
          [
            [800, 1100],
            [1310, 1123.7333],
          ],
          { fin: 'RRCI9', accesorioFin: 'rociador#7' },
        ),
        ramal(
          'RRCI9',
          [
            [1310.0, 1123.7333],
            [1310.5, 1123.7333],
          ],
          {
            totalL: 0.013,
            fin: 'C90C',
            bloqueado: true,
            accesorioFin: 'codo90rc',
            mergesFrom: ['RRCI4', 'RRCI8'],
          },
        ),
        ramal('RRCI26', [
          [1000, 1200],
          [1310.5, 1123.7333],
        ]),
        ramal('RRCI27', [
          [1200, 1000],
          [1310.5, 1123.7333],
        ]),
      ],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    // reparados=0: el muñón sigue y el rociador del entrante no se sobrescribe con ''.
    const ent = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(eng.ramales).toHaveLength(4);
    expect(ent.accesorioFin).toBe('rociador#7');
    expect(ent.pts).toEqual([
      [800, 1100],
      [1310, 1123.7333],
    ]);
    expect(eng.ramales.find((r) => r.id === 'RRCI9')!.accesorioFin).toBe('codo90rc');
  });

  it('H-12: tee real con rociador en accMed del lado unión del muñón: se omite la reparación', () => {
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [
        ramal(
          'RRCI4',
          [
            [800, 1100],
            [1310, 1123.7333],
          ],
          { fin: 'RRCI9' },
        ),
        ramal(
          'RRCI9',
          [
            [1310.0, 1123.7333],
            [1310.5, 1123.7333],
          ],
          {
            totalL: 0.013,
            fin: 'C90C',
            bloqueado: true,
            accesorioFin: 'codo90rc',
            // La unión cae en pts[0] del muñón (el lejano es el fin): idxUnionMun = 0.
            accMed: { accMed0: 'rociador#7' },
            mergesFrom: ['RRCI4', 'RRCI8'],
          },
        ),
        ramal('RRCI26', [
          [1000, 1200],
          [1310.5, 1123.7333],
        ]),
        ramal('RRCI27', [
          [1200, 1000],
          [1310.5, 1123.7333],
        ]),
      ],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    // reparados=0: borrar el muñón perdería su accMed de unión no regenerable.
    const mun = eng.ramales.find((r) => r.id === 'RRCI9')!;
    expect(eng.ramales).toHaveLength(4);
    expect(mun.accMed?.accMed0).toBe('rociador#7');
    expect(mun.accesorioFin).toBe('codo90rc');
    expect(eng.ramales.find((r) => r.id === 'RRCI4')!.pts).toEqual([
      [800, 1100],
      [1310, 1123.7333],
    ]);
  });
});
