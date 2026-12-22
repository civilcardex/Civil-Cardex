import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * La tabla de accesorios se armaba en una función de 1200 líneas; ahora vive en un módulo por
 * bloque. Estos tests cubren cada bloque por separado (y el orquestador de punta a punta).
 */

const mockStorage: Record<string, string> = {};

beforeEach(() => {
  Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
});

vi.stubGlobal('localStorage', {
  getItem: (key: string) => mockStorage[key] ?? null,
  setItem: (key: string, value: string) => {
    mockStorage[key] = value;
  },
  removeItem: (key: string) => {
    delete mockStorage[key];
  },
  get length() {
    return Object.keys(mockStorage).length;
  },
  key: (i: number) => Object.keys(mockStorage)[i] ?? null,
});

vi.stubGlobal('window', { dispatchEvent: () => {} });

import { saveToStorage } from '../../services/storageService.ts';
import { HYDRO_DATA_STORAGE_KEY } from '../../constants/storage-keys.ts';
import { catalogoDeRed } from '../accessoriesTable/catalog.ts';
import { coleccionarPiezas } from '../accessoriesTable/collection';
import { detectarYees } from '../accessoriesTable/yees';
import { contarAccesorios } from '../accessoriesTable/counting.ts';
import { rciAutoPulgById } from '../accessoriesTable/rciAutoDiameters.ts';
import { calcularBushing } from '../accessoriesTable/bushing';
import { armarTabla } from '../accessoriesTable/rows.ts';
import { computeAccesoriosTable, computeAccesoriosTableLarga } from '../accessoriesTable/index';
import { diamPulgFromLabel } from '../diamInchesFromLabel.ts';
import { docPharmasan } from '../rci/__tests__/rciPharmasanFixture.ts';

const plan = { id: '1', name: 'P1', nivel: 0, npt: 0, status: 'confirmed' } as never;

describe('catalogo · el cat\u00e1logo visible por red', () => {
  it('cada red devuelve su cat\u00e1logo y su t\u00edtulo', () => {
    const san = catalogoDeRed('san');
    expect(san.catalog.length).toBeGreaterThan(0);
    expect(san.title.length).toBeGreaterThan(0);
    const af = catalogoDeRed('af');
    expect(af.catalog.length).toBeGreaterThan(0);
  });
});

describe('coleccion · las piezas dibujadas de los planos', () => {
  it('lee los ramales guardados del plano confirmado', () => {
    saveToStorage('trazos_1', {
      ramales: [
        {
          id: 'RS1',
          net: 'san',
          pts: [
            [0, 0],
            [100, 0],
          ],
          label: 'RS1',
          diametro: '4"',
        },
      ],
      bajantes: [{ id: 'BAN1', net: 'san', tipo: 'bajante', x: 100, y: 0, diametro: '4"' }],
    });
    const piezas = coleccionarPiezas('san', [plan]);
    expect(piezas.drawingRamales.length).toBe(1);
    expect(piezas.drawingRamales[0].id).toBe('RS1');
    expect(piezas.bajanteDrawing.length).toBe(1);
  });

  it('sin planos no hay piezas', () => {
    expect(coleccionarPiezas('san', []).drawingRamales).toEqual([]);
  });
});

describe('yees · detecci\u00f3n por v\u00e9rtice', () => {
  it('sin ramales no hay yees', () => {
    const r = detectarYees('san', [], [], [], []);
    expect(r.yeeJunctions).toEqual([]);
    expect(r.yeeDiams).toEqual({});
  });
});

describe('conteo · el total por di\u00e1metro', () => {
  it('cuenta el codo de un ramal con accesorio de extremo', () => {
    const catalogo = [{ id: 'codo90rm', nombre: 'Codo 90°' }];
    const { totals } = contarAccesorios('san', catalogo, catalogo, [], [], {}, {}, {}, [
      {
        id: 'RS1',
        tipo: 'ramal',
        planId: '1',
        piso: 1,
        fixtures: {},
        diametroOriginal: '4"',
        accesorioFin: 'codo90rm',
      },
    ]);
    expect(totals).toEqual({ '4"': { codo90rm: 1 } });
  });

  it('rci: una intersección en T sin marcador suma 1 tee al diámetro del entrante (ped. usuario)', () => {
    const catalogo = [{ id: 'teeDirecto', nombre: 'Tee' }];
    const host = {
      id: 'RH',
      label: 'RH',
      diametro: '2"',
      pts: [
        [50, 0],
        [50, 100],
      ],
      planId: '1',
    };
    const entrante = {
      id: 'RE',
      label: 'RE',
      diametro: '1/2"',
      pts: [
        [0, 50],
        [50, 50],
      ],
      planId: '1',
    };
    const { totals } = contarAccesorios(
      'rci',
      catalogo,
      catalogo,
      [host, entrante],
      [],
      {},
      {},
      {},
      [],
    );
    expect(totals['1/2"']?.teeDirecto).toBe(1);
    expect(totals['2"']?.teeDirecto ?? 0).toBe(0);
  });

  it('rci: la intersección con marcador tee dibujado no se duplica en el conteo geométrico', () => {
    const catalogo = [{ id: 'teeDirecto', nombre: 'Tee' }];
    const host = {
      id: 'RH',
      label: 'RH',
      diametro: '2"',
      pts: [
        [50, 0],
        [50, 100],
      ],
      planId: '1',
    };
    const entrante = {
      id: 'RE',
      label: 'RE',
      diametro: '1/2"',
      pts: [
        [0, 50],
        [50, 50],
      ],
      accMed: { accMed1: 'teeDirecto' },
      planId: '1',
    };
    const { totals } = contarAccesorios(
      'rci',
      catalogo,
      catalogo,
      [host, entrante],
      [],
      {},
      {},
      {},
      [],
    );
    /* El marcador lo cuenta la ruta de hidroData/marcadores de contarTramo; aquí (sin tramos)
     * la geométrica no suma para no duplicarlo. */
    expect(totals['1/2"']?.teeDirecto ?? 0).toBe(0);
  });

  it('rci: quiebre en vértice interior sin marcador suma 1 codo 90° geométrico', () => {
    const catalogo = [{ id: 'codo90rm', nombre: 'Codo 90°' }];
    const summary = [{ id: 'codoMedio90', nombre: 'Codo medio 90°' }];
    const ramal = {
      id: 'RL',
      label: 'RL',
      diametro: '1/2"',
      pts: [
        [0, 0],
        [50, 0],
        [50, 50],
      ],
      planId: '1',
    };
    const { totals } = contarAccesorios('rci', catalogo, summary, [ramal], [], {}, {}, {}, []);
    expect(totals['1/2"']?.codoMedio90).toBe(1);
  });

  it('rci: esquina punta↔punta perpendicular suma 1 codo; el quiebre con marcador se cuenta una vez por geometría', () => {
    const catalogo = [{ id: 'codo90rm', nombre: 'Codo 90°' }];
    const summary = [{ id: 'codoMedio90', nombre: 'Codo medio 90°' }];
    const a = {
      id: 'RA',
      label: 'RA',
      diametro: '1/2"',
      pts: [
        [0, 50],
        [50, 50],
      ],
      planId: '1',
    };
    const b = {
      id: 'RB',
      label: 'RB',
      diametro: '2"',
      pts: [
        [50, 50],
        [50, 100],
      ],
      planId: '1',
    };
    const esquina = contarAccesorios('rci', catalogo, summary, [a, b], [], {}, {}, {}, []);
    expect(esquina.totals['1/2"']?.codoMedio90).toBe(1);

    const conMarcador = {
      id: 'RL',
      label: 'RL',
      diametro: '1/2"',
      pts: [
        [0, 0],
        [50, 0],
        [50, 50],
      ],
      accMed: { accMed1: 'codo90rm' },
      planId: '1',
    };
    const marcado = contarAccesorios('rci', catalogo, summary, [conMarcador], [], {}, {}, {}, []);
    /* En rci la ruta de marcadores se omite: el quiebre se cuenta una vez por geometría. */
    expect(marcado.totals['1/2"']?.codoMedio90).toBe(1);
  });

  it('rci: tee marcada en vértice perpendicular (3 brazos) no suma además un codo 90° geométrico', () => {
    /* Unión física en (50,50): el ramal en L quiebra ahí (oeste+sur) y el entrante llega del
     * este — 3 brazos con teeDirecto marcada en el vértice (accMed1). La tee la cuenta la ruta
     * de marcadores; la pasada geométrica veía el quiebre 90° y sumaba un codo espurio porque
     * registrarCodo no excluía los puntos con tee marcada (H-06). */
    saveToStorage('trazos_1', {
      ramales: [
        {
          id: 'RH',
          net: 'rci',
          tipo: 'ramal',
          label: 'RH',
          diametro: '2"',
          pts: [
            [0, 50],
            [50, 50],
            [50, 100],
          ],
          accMed: { accMed1: 'teeDirecto' },
        },
        {
          id: 'RE',
          net: 'rci',
          tipo: 'ramal',
          label: 'RE',
          diametro: '1/2"',
          pts: [
            [100, 50],
            [50, 50],
          ],
        },
      ],
      bajantes: [],
    });
    const tabla = computeAccesoriosTableLarga('rci', [], [plan]);
    const busc = (acc: string) => tabla?.rows.find((r) => String(r[1]).includes(acc))?.[2] ?? 0;
    expect(busc('Tee')).toBe(1);
    expect(busc('Codo medio')).toBe(0);
  });

  it('rci PHARMASAN: el resumen completo cuenta tees y codos según el dibujo real', () => {
    /* Los 9 trazos reales del plano (BD): uniones en T en A/B/C/D y quiebres con marcador en
     * RRCI1 (accMed5) y RRCI5 (accMed7). Esperado según dibujo: Tee 4 · Codo medio 90° 2. */
    const doc = docPharmasan();
    saveToStorage('trazos_1', { ramales: doc.ramales, bajantes: doc.bajantes });
    const tabla = computeAccesoriosTableLarga('rci', [], [plan]);
    const busc = (acc: string) => tabla?.rows.find((r) => String(r[1]).includes(acc))?.[2] ?? 0;
    expect(busc('Tee')).toBe(4);
    expect(busc('Codo medio')).toBe(2);
  });

  it('rci en Auto: resuelve el diámetro calculado para codos, tees y soportes sin quedar en «—»', () => {
    saveToStorage('trazos_1', {
      ramales: [
        {
          id: 'RRCI2-P1',
          net: 'rci',
          tipo: 'ramal',
          label: 'RRCI2-P1',
          diametro: '',
          pts: [
            [0, 0],
            [50, 0],
            [50, 50],
          ],
        },
      ],
      bajantes: [],
    });
    saveToStorage(HYDRO_DATA_STORAGE_KEY, {
      'rci_RRCI2-P1_1': { accesorios: { colganteTransversal: 1 } },
    });
    const tabla = computeAccesoriosTableLarga('rci', [], [plan], {
      R: {
        edif: {
          groups: [{ id: 'T1', planta: '1', pisos: [0] }],
          typ: {
            T1: {
              rd: {
                rams: [{ r: { id: '1|RRCI2-P1', dn: 'auto' }, res: { valid: true, dn: '1″' } }],
                tramos: [],
              },
            },
          },
        },
      } as never,
    });
    expect(tabla?.rows).toContainEqual(['1"', 'Codo medio 90°', 1]);
    expect(tabla?.rows).toContainEqual(['1"', 'Soporte sísmico transversal', 1]);
    expect(tabla?.rows.some((r) => r[0] === '—')).toBe(false);
  });
});

describe('bushing · accesorios de bajante', () => {
  it('sin piezas no hay bushing', () => {
    const r = calcularBushing('san', [], [], [], [], [], {}, {}, [], {}, () => {});
    expect(r.bajanteBushing).toEqual({});
  });
});

describe('filas · la tabla final', () => {
  it('arma las filas con el total por di\u00e1metro', () => {
    const tabla = armarTabla(
      'san',
      'Sanitarios',
      [{ id: 'codo90', nombre: 'Codo 90' }],
      { '4"': { codo90: 2 } },
      {},
      {},
      [],
      [],
      [],
    );
    expect(tabla).not.toBeNull();
    expect(tabla?.headers[0]).toBe('Di\u00e1metro');
  });
});

describe('index · el orquestador', () => {
  it('sin datos devuelve null sin romperse', () => {
    expect(computeAccesoriosTable('san', [], [])).toBeNull();
  });
});

describe('tabla larga · memorias finales (Diámetro | Accesorio | Cantidad)', () => {
  it('sin datos: null como la matriz', () => {
    expect(computeAccesoriosTableLarga('san', [], [])).toBeNull();
  });

  it('convierte la matriz a filas largas (una por accesorio presente), ordenadas por diámetro desc', () => {
    saveToStorage('trazos_2', {
      ramales: [
        {
          id: 'RS1',
          net: 'san',
          pts: [
            [0, 0],
            [100, 0],
          ],
          label: 'RS1',
          diametro: '4"',
        },
        {
          id: 'RS2',
          net: 'san',
          pts: [
            [200, 0],
            [300, 0],
          ],
          label: 'RS2',
          diametro: '2"',
        },
      ],
      bajantes: [],
    });
    const larga = computeAccesoriosTableLarga(
      'san',
      [],
      [{ ...(plan as object), id: '2' } as never],
    );
    if (larga) {
      expect(larga.headers).toEqual(['Diámetro', 'Accesorio', 'Cantidad']);
      for (const row of larga.rows) {
        expect(row).toHaveLength(3);
        expect(Number(row[2])).toBeGreaterThan(0);
      }
      // Diámetros en descenso (bushing "×" va al final por su lado mayor).
      const diams = larga.rows.map((r) => diamPulgFromLabel(String(r[0]).split('×')[0].trim()));
      for (let i = 1; i < diams.length; i++) expect(diams[i - 1]).toBeGreaterThanOrEqual(diams[i]);
    }
  });
});

describe('rciAutoDiameters · secciones del mismo trazo (HIP-01)', () => {
  const resSeccion = (id: string, dn: string) =>
    ({
      red: {
        rams: [{ r: { id, dn: 'auto' }, res: { valid: true, dn } }],
        tramos: [],
      },
    }) as never;

  it('con una sola sección, la clave pelada del trazo sí resuelve su diámetro', () => {
    const out = rciAutoPulgById({ R: resSeccion('p1|RRCI2#s1r', '1"') });
    expect(out['RRCI2']).toBe(1);
    expect(out['RRCI2-p1']).toBe(1);
  });

  it('dos secciones con diámetros distintos: la pelada queda ambigua y las exactas conservan el suyo', () => {
    const res = {
      red: {
        rams: [
          { r: { id: 'p1|RRCI2#s1r', dn: 'auto' }, res: { valid: true, dn: '1"' } },
          { r: { id: 'p1|RRCI2#s2r', dn: 'auto' }, res: { valid: true, dn: '1-1/2"' } },
        ],
        tramos: [],
      },
    } as never;
    const out = rciAutoPulgById({ R: res });
    expect(out['RRCI2']).toBeUndefined();
    expect(out['RRCI2-p1']).toBeUndefined();
    expect(out['p1|RRCI2#s1r']).toBe(1);
    expect(out['RRCI2#s1r']).toBe(1);
    expect(out['p1|RRCI2#s2r']).toBe(1.5);
    expect(out['RRCI2#s2r']).toBe(1.5);
  });
});
