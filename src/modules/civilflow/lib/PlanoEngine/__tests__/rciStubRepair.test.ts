import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals, makeCanvas } from './canvasFixture.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';

import type PlanoEngine from '../PlanoEngine.ts';

import { loadWorkCommand } from '../commands/loadWork.ts';

// Caso REAL del usuario 2026-12-10 (doc civilflow_trazos_1795707113512603): RRCI4
// (22,75 m) termina en RRCI9, un muñón de 0,013 m creado por un split con el corte
// casi encima del vértice. Al cargar el plano el muñón debe reabsorberse en RRCI4.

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

describe('reabsorción de muñones rci al cargar', () => {
  it('RRCI4 + RRCI9 (0,013 m) quedan como UN ramal con el extremo del muñón', () => {
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [
        ramal(
          'RRCI4',
          [
            [800, 1100],
            [900, 1120],
            [1310, 1123.7333],
          ],
          { fin: 'RRCI9', ini: 'ROCIADORNF#20' },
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
            ini: 'RRCI4',
            bloqueado: true,
            accesorioFin: 'codo90rc',
            mergesFrom: ['RRCI4', 'RRCI8'],
          },
        ),
      ],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    const rr4 = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(rr4).toBeTruthy();
    expect(eng.ramales).toHaveLength(1); // RRCI9 desapareció
    expect(rr4.pts.at(-1)).toEqual([1310.5, 1123.7333]);
    expect(rr4.accesorioFin).toBe('codo90rc'); // 2 brazos: conserva el codo
    expect(rr4.mergesFrom).toEqual(['RRCI4', 'RRCI8']);
  });

  it('con UNA sola continuación en el extremo del muñón: son 2 brazos (codo) y conserva el accesorio', () => {
    // H-01 (auditoría 2026-12-11): un único ramal vecino NO es una tee. El corte admite
    // guardar el accesorio en el extremo del muñón y antes se perdía al abrir.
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
            mergesFrom: ['RRCI4', 'RRCI8'],
          },
        ),
        ramal('RRCI26', [
          [1000, 1200],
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
    const rr4 = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(eng.ramales).toHaveLength(2); // el muñón desapareció; quedan RRCI4 + RRCI26
    expect(rr4.accesorioFin).toBe('codo90rc');
    expect(rr4.pts.at(-1)).toEqual([1310.5, 1123.7333]);
  });

  it('tee REAL (dos continuaciones en el punto): no conserva el símbolo de unión, pero sí el resto de datos', () => {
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
            aparatoFin: 'AP-FIN',
            diametroFin: '1/2"',
            extremosEtiquetas: { fin: [7, 8] },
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
    const rr4 = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(rr4.accesorioFin || '').toBe(''); // el símbolo lo dibuja la unión de 3 brazos
    expect(rr4.aparatoFin).toBe('AP-FIN');
    expect(rr4.diametroFin).toBe('1/2"');
    expect(rr4.extremosEtiquetas?.fin).toEqual([7, 8]);
  });

  it('caso REAL: RRCI9 (2,011 m) es pieza legítima de split — NO se reabsorbe al recargar', () => {
    // Contraste con el muñón de 0,013 m: RRCI9 mide 2,011 m con mergesFrom propio y RRCI7 llega con 8 vértices; reabsorber desharía un split legítimo.
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [
        ramal(
          'RRCI7',
          [
            [452.6883367752735, 1124.137992307578],
            [588.3449073018714, 1124.137992307578],
            [724.0014778284693, 1124.137992307578],
            [859.6580483550672, 1124.137992307578],
            [995.3146188816652, 1124.137992307578],
            [1130.971189408263, 1124.137992307578],
            [1266.627759934861, 1124.137992307578],
            [1310.1683031238415, 1124.137992307578],
          ],
          { totalL: 22.755, fin: 'RRCI9', bloqueado: true },
        ),
        ramal(
          'RRCI9',
          [
            [1309.8531401399564, 1048.3685395318757],
            [1310.1683031238415, 1124.1379923075783],
          ],
          {
            totalL: 2.011,
            fin: 'RRCI7',
            ini: 'D',
            bloqueado: true,
            mergesFrom: ['RRCI8', 'RRCI3'],
            diametro: '1/2"',
          },
        ),
      ],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    const rr7 = eng.ramales.find((r) => r.id === 'RRCI7')!;
    const rr9 = eng.ramales.find((r) => r.id === 'RRCI9')!;
    // Ambos intactos: reabsorber piezas legítimas desharía todos los splits al recargar.
    expect(eng.ramales).toHaveLength(2);
    expect(rr7.pts).toHaveLength(8);
    expect(rr7.totalL).toBe(22.755);
    expect(rr9.pts).toHaveLength(2);
    expect(rr9.totalL).toBe(2.011);
  });

  it('un ramal dibujado a mano NO se toca', () => {
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [
        ramal('RRCI4', [
          [800, 1100],
          [1310, 1123.7333],
        ]),
        ramal(
          'RRCI9',
          [
            [1310.0, 1123.7333],
            [1310.5, 1123.7333],
          ],
          { totalL: 0.013 },
        ),
      ],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    expect(eng.ramales).toHaveLength(2);
  });
});
