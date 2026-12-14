import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals } from './canvasFixture.ts';

import { loadWorkCommand } from '../commands/loadWork.ts';
import { makeRealEngine as makeEngine, rciRamal as ramal } from './engineTestKit.ts';

// Caso REAL del usuario 2026-12-10 (doc civilflow_trazos_1795707113512603): RRCI4
// (22,75 m) termina en RRCI9, un muñón de 0,013 m creado por un split con el corte
// casi encima del vértice. Al cargar el plano el muñón debe reabsorberse en RRCI4.

beforeAll(installCanvasGlobals);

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

  it('conserva los 2,011 m desde la tee y une el codo al horizontal sin mover el nudo', () => {
    const eng = makeEngine();
    const tee = [1309.8531401399564, 1048.3685395318757];
    loadWorkCommand(eng, {
      scaleM: 1,
      ramales: [
        ramal('RRCI8', [[tee[0], 900], tee]),
        ramal('RRCI3', [[900, tee[1]], tee]),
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
          { totalL: 22.755, fin: 'RRCI9', bloqueado: true, accMed: { accMed6: 'rociadorNF#31' } },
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
    expect(eng.ramales.map((r) => r.id)).toEqual(['RRCI8', 'RRCI3', 'RRCI7']);
    expect(rr7.pts).toHaveLength(9);
    expect(rr7.pts.at(-1)).toEqual(tee);
    expect(rr7.accMed).toEqual({ accMed6: 'rociadorNF#31', accMed7: 'codo90rc' });
    expect(rr7.mergesFrom).toEqual(['RRCI8', 'RRCI3']);
    expect(rr7.totalL).toBeCloseTo(24.69, 1);
    expect(eng.ramales.every((r) => r.pts.at(-1)?.[1] === tee[1])).toBe(true);
    eng.loadWork(JSON.stringify(eng.saveWork()));
    expect(eng.ramales).toHaveLength(3);
    expect(eng.ramales.find((r) => r.id === rr7.id)?.accMed).toEqual(rr7.accMed);
  });

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    'un solo codo al abrir la vertical antes que el ramal sembrado (invertidos %s, %s)',
    (invertirVertical, invertirHorizontal) => {
      const eng = makeEngine();
      const vertical = [
        [120, 0],
        [120, 80],
      ];
      const horizontal = [
        [0, 80],
        [90, 80],
        [120, 80],
      ];
      const tramos = [
        ramal('RRCI9', invertirVertical ? vertical.toReversed() : vertical, {
          [invertirVertical ? 'accesorioInicio' : 'accesorioFin']: 'codo90rc',
          [invertirVertical ? 'accesorioFin' : 'accesorioInicio']: 'valvula',
        }),
        ramal('RRCI6', invertirHorizontal ? horizontal.toReversed() : horizontal, {
          accMed: { accMed1: 'rociadorNF#31' },
          [invertirHorizontal ? 'accesorioInicio' : 'accesorioFin']: 'codo90rc',
        }),
      ];
      eng.loadWork({ ramales: tramos, scaleM: 1 });
      expect(eng.ramales).toHaveLength(1);
      const r = eng.ramales[0];
      expect(r.id).toBe('RRCI6');
      expect(r.pts).toEqual(
        invertirHorizontal
          ? [vertical[0], ...horizontal.toReversed()]
          : [...horizontal, vertical[0]],
      );
      expect(r.accMed).toEqual(
        invertirHorizontal
          ? { accMed1: 'codo90rc', accMed2: 'rociadorNF#31' }
          : { accMed1: 'rociadorNF#31', accMed2: 'codo90rc' },
      );
      expect(invertirHorizontal ? r.accesorioInicio : r.accesorioFin).toBe('valvula');
    },
  );

  it.each(['tee', 'cuerpo', 'diámetro', 'piso', 'montante', 'separación', '45°'])(
    'mantiene piezas independientes si hay %s en la unión',
    (caso) => {
      const eng = makeEngine();
      const ramales = [
        ramal('RRCI6', [
          [0, 80],
          [120, 80],
        ]),
        ramal(
          'RRCI9',
          [
            [caso === '45°' ? 200 : 120, 0],
            [120, caso === 'separación' ? 79 : 80],
          ],
          {
            piso: caso === 'piso' ? '3' : '2',
            diametro: caso === 'diámetro' ? '1"' : '1/2"',
          },
        ),
      ];
      if (caso === 'tee')
        ramales.push(
          ramal('RRCI3', [
            [120, 80],
            [120, 160],
          ]),
        );
      if (caso === 'cuerpo')
        ramales.push(
          ramal('RRCI3', [
            [100, 60],
            [140, 100],
          ]),
        );
      const ids = ramales.map((r) => r.id);
      const bajantes =
        caso === 'montante' ? [{ id: 'M1', tipo: 'montante', net: 'rci', x: 120, y: 80 }] : [];
      eng.loadWork({ ramales, bajantes, scaleM: 1 });
      expect(eng.ramales.map((r) => r.id)).toEqual(ids);
    },
  );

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
