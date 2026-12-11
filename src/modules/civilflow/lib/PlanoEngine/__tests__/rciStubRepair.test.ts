import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals, makeCanvas } from './canvasFixture.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';
import type PlanoEngine from '../PlanoEngine.ts';
import { loadWorkCommand } from '../commands/loadWork.ts';

// Caso REAL del usuario 2026-12-10 (doc civilflow_trazos_1795707113512603): RRCI4
// (22,75 m) termina en RRCI9, un muñón de 0,013 m creado por un split con el corte
// casi encima del vértice. Al cargar el plano el muñón debe reabsorberse en RRCI4.

beforeAll(installCanvasGlobals);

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

  it('caso REAL: RRCI9 (2,011 m) es pieza legítima de split — NO se reabsorbe al recargar', () => {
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

  /* Las cuatro orientaciones (entrante recibe por fin/inicio × muñón entrega por
   * inicio/fin): los datos del extremo lejano deben llegar al lado correcto del
   * entrante. Antes solo fin→fin transfería y las demás perdían el accesorio. */
  const DATOS_FIN = {
    accesorio: 'codo90rc',
    diametro: '1"',
    aparato: 'APARATO-FIN',
    sifon: [11, 12],
    conn: 'EXT-FIN',
    etiqueta: [21, 22],
  };
  const DATOS_INI = {
    accesorio: 'teeIni',
    diametro: '3/4"',
    aparato: 'APARATO-INI',
    sifon: [31, 32],
    conn: 'EXT-INI',
    etiqueta: [41, 42],
  };
  const munOver = (ladoFar: 'fin' | 'ini', extra: Record<string, unknown> = {}) => ({
    totalL: 0.013,
    bloqueado: true,
    mergesFrom: ['ENT', 'OTRO'],
    ...(ladoFar === 'fin'
      ? {
          accesorioFin: DATOS_FIN.accesorio,
          diametroFin: DATOS_FIN.diametro,
          aparatoFin: DATOS_FIN.aparato,
          sifonLabelFin: DATOS_FIN.sifon,
          fin: DATOS_FIN.conn,
          extremosEtiquetas: { fin: DATOS_FIN.etiqueta },
          diametroInicio: '9"',
          ini: 'LADO-UNION',
        }
      : {
          accesorioInicio: DATOS_INI.accesorio,
          diametroInicio: DATOS_INI.diametro,
          aparatoInicio: DATOS_INI.aparato,
          sifonLabelIni: DATOS_INI.sifon,
          ini: DATOS_INI.conn,
          extremosEtiquetas: { ini: DATOS_INI.etiqueta },
          diametroFin: '9"',
          fin: 'LADO-UNION',
        }),
    ...extra,
  });
  const cargarCaso = (
    entPts: number[][],
    munPts: number[][],
    entOver: Record<string, unknown>,
    munO: Record<string, unknown>,
  ) => {
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [ramal('ENT', entPts, entOver), ramal('MUN1', munPts, munO)],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    return { eng, ent: eng.ramales.find((r) => r.id === 'ENT')! };
  };
  const esperarDatos = (ent: unknown, lado: 'fin' | 'ini', d: typeof DATOS_FIN) => {
    const e = ent as Record<string, unknown>;
    const suf = lado === 'fin' ? 'Fin' : 'Inicio';
    expect(e[`accesorio${suf}`]).toBe(d.accesorio);
    expect(e[`diametro${suf}`]).toBe(d.diametro);
    expect(e[`aparato${suf}`]).toBe(d.aparato);
    expect(e[lado === 'fin' ? 'sifonLabelFin' : 'sifonLabelIni']).toEqual(d.sifon);
    expect(e[lado]).toBe(d.conn);
    expect((e.extremosEtiquetas as Record<string, unknown>)?.[lado]).toEqual(d.etiqueta);
  };

  it('orientación fin→fin: el accesorio lejano del muñón pasa al fin del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1', accesorioInicio: 'propioIni' },
      munOver('fin'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [0, 0],
      [100.5, 0],
    ]);
    esperarDatos(ent, 'fin', DATOS_FIN);
    expect(ent.accesorioInicio).toBe('propioIni'); // el otro extremo no se toca
  });

  it('orientación fin→inicio del muñón: datos del inicio del muñón al fin del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100.5, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1', accesorioInicio: 'propioIni' },
      munOver('ini'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
    esperarDatos(ent, 'fin', DATOS_INI);
    expect(ent.accesorioInicio).toBe('propioIni');
  });

  it('orientación inicio→fin del muñón: datos del fin del muñón al inicio del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [100, 0],
        [200, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { ini: 'MUN1', accesorioFin: 'propioFin' },
      munOver('fin'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [100.5, 0],
      [200, 0],
    ]);
    esperarDatos(ent, 'ini', DATOS_FIN);
    expect(ent.accesorioFin).toBe('propioFin');
  });

  it('orientación inicio→inicio: datos del inicio del muñón al inicio del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [100.5, 0],
        [200, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { ini: 'MUN1', accesorioFin: 'propioFin' },
      munOver('ini'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [100, 0],
      [200, 0],
    ]);
    esperarDatos(ent, 'ini', DATOS_INI);
    expect(ent.accesorioFin).toBe('propioFin');
  });

  it('accesorio lejano guardado en accMed del muñón viaja al extremo del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1' },
      munOver('fin', { accesorioFin: '', accMed: { accMed1: 'rociador' } }),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.accesorioFin).toBe('rociador');
  });

  it('conflicto: el extremo de unión ya trae accesorio y el lejano también → se omite la reparación', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1', accesorioFin: 'choque' },
      munOver('fin'),
    );
    // Nada se pierde: ambos ramales quedan como estaban.
    expect(eng.ramales).toHaveLength(2);
    expect(ent.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
    expect(ent.accesorioFin).toBe('choque');
  });
});
