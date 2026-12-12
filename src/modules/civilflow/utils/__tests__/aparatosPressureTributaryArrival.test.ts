import { describe, it, expect, beforeEach, vi } from 'vitest';

// Matriz de dirección (orig. usuario): el aparato de RAF2 debe llegar SOLO a la continuación
// del split (mergesFrom) — nunca a la pieza upstream (RAF1, flecha entrando a la unión).
// Incluye la topología EXACTA de la imagen: montante bajando a J + contador a la izquierda.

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

import { saveToStorage, loadFromStorage } from '../../services/storageService.ts';
import { propagarAparatosPresion } from '../propagation';

const AF_KEY = 'aparatos_by_tramo_v2';

// Llegada de tributario: el tributario aterrizado en el vértice se pliega una
// sola vez y la doctrina down-trib (tributario vertical hacia abajo = continuación
// receptora) en af, gas y en cascada trib-trib.

describe('tributario aterrizado en vértice: plegado una sola vez, sin arista extra', () => {
  it('cabeza del trib EXACTO en la unión → cuenta una vez (auditoría #14)', () => {
    saveToStorage('trazos_P1', {
      ramales: [
        {
          id: 'RAF1',
          net: 'af',
          pts: [
            [0, 0],
            [100, 0],
          ],
        },
        {
          id: 'RAF3',
          net: 'af',
          pts: [
            [100, 0],
            [200, 0],
          ],
        },
        // Tributario cuya cabeza cae EXACTO en J=[100,0] (aterrizaje en extremo).
        {
          id: 'T1',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAF1',
          // Aparato en el extremo de CONEXIÓN: descarga EN la unión → plegado arriba
          // (doctrina #14; sin aparato allí sería down-trib receptor).
          aparatoFin: 'ducha',
          pts: [
            [100, 60],
            [100, 0],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['af_T1_P1'] = { ducha: 1 };
    saveToStorage(AF_KEY, disk0);
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    // Doctrina down-trib (2026-10-14): el trib vertical hacia abajo es la continuación
    // receptora — conserva su ducha y recibe la unión; el padre queda vacío (sustituye el
    // plegado hacia arriba del #14 original para esta geometría).
    expect(disk['af_T1_P1']).toEqual({ ducha: 1 });
    expect(disk['af_RAF1_P1']).toBeUndefined();
    expect(disk['af_RAF3_P1']).toBeUndefined();
  });
});

// Doctrina down-trib (orig. usuario, imágenes 2026-10-14 RAC4/T1RAC4 y RAC6/T1RAC6): el
// tributario VERTICAL HACIA ABAJO es la continuación receptora de su unión — todo el carga
// baja por él (carga del entrante por clúster; el padre horizontal se vacía) y cada clave
// conserva lo propio (el sync del campo aparatoInicio/Fin mantiene el disco del trib).
describe('down-trib receptor: T1RAC4 recibe RAC2+T1RAC2, RAC4 vacío (imagen 2)', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        {
          id: 'RAC1',
          net: 'af',
          pts: [
            [200, 0],
            [140, 0],
          ],
        },
        {
          id: 'RAC2',
          aparatoFin: 'ducha',
          net: 'af',
          pts: [
            [140, 0],
            [60, 0],
          ],
        },
        {
          id: 'RAC4',
          net: 'af',
          pts: [
            [60, 0],
            [0, 0],
          ],
        },
        // T1RAC2: trib de RAC2 que SUBE (plegado normal al padre).
        {
          id: 'T1RAC2',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC2',
          aparatoFin: 'tina',
          pts: [
            [140, -60],
            [140, 0],
          ],
        },
        // T1RAC4: trib de RAC4 que BAJA (down-trib receptor).
        {
          id: 'T1RAC4',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC4',
          aparatoFin: 'lavamanos',
          pts: [
            [60, 0],
            [60, 60],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    // Estado previo (doctrina vieja): el plegado viejo copió lavamanos/ducha a RAC4.
    disk0['af_RAC2_P1'] = { ducha: 1 };
    disk0['af_T1RAC2_P1'] = { tina: 1 };
    disk0['af_T1RAC4_P1'] = { lavamanos: 1 };
    disk0['af_RAC4_P1'] = { ducha: 1, lavamanos: 1 };
    saveToStorage(AF_KEY, disk0);
    saveToStorage('aparatos_heredados_trib_v1', {
      af_RAC2_P1: { tina: 1 },
      af_RAC4_P1: { lavamanos: 1 },
    });
    saveToStorage('aparatos_heredados_v1', { af_RAC4_P1: { ducha: 1 } });
  });

  it('T1RAC4 = ducha + tina + lavamanos; RAC4 vacío; RAC2 conserva lo propio', () => {
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['af_T1RAC4_P1']).toEqual({ ducha: 1, tina: 1, lavamanos: 1 });
    expect(disk['af_RAC4_P1']).toBeUndefined();
    expect(disk['af_RAC2_P1']).toEqual({ ducha: 1, tina: 1 });
    expect(disk['af_RAC1_P1'] ?? {}).toEqual({});
  });
});

describe('down-trib receptor: T1RAC6 recibe RAC6 + T1RAC7 (imagen 1)', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        // RAC7 entra por la derecha; T1RAC7 sube de él (plegado normal).
        {
          id: 'RAC7',
          aparatoFin: 'lavav',
          net: 'af',
          pts: [
            [180, 0],
            [120, 0],
          ],
        },
        {
          id: 'T1RAC7',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC7',
          aparatoInicio: 'ducha',
          pts: [
            [120, 0],
            [120, -60],
          ],
        },
        // Tronco entre tees.
        {
          id: 'RAC5',
          net: 'af',
          pts: [
            [120, 0],
            [60, 0],
          ],
        },
        // RAC6: continúa a la izquierda; T1RAC6 baja en su cola (down-trib receptor).
        {
          id: 'RAC6',
          aparatoFin: 'tina',
          net: 'af',
          pts: [
            [60, 0],
            [0, 0],
          ],
        },
        {
          id: 'T1RAC6',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC6',
          pts: [
            [60, 0],
            [60, 60],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['af_RAC7_P1'] = { lavav: 1, ducha: 1 };
    disk0['af_T1RAC7_P1'] = { ducha: 1 };
    disk0['af_RAC6_P1'] = { tina: 1 };
    disk0['af_T1RAC6_P1'] = {};
    saveToStorage(AF_KEY, disk0);
    saveToStorage('aparatos_heredados_trib_v1', { af_RAC7_P1: { ducha: 1 } });
  });

  it('T1RAC6 = tina (RAC6) + ducha (T1RAC7) + lavav (carga de RAC7); RAC6 vacío', () => {
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['af_T1RAC6_P1']).toEqual({ tina: 1, lavav: 1, ducha: 1 });
    // RAC6 conserva su propia tina (patrón tributario: consumidas conservan lo propio).
    expect(disk['af_RAC6_P1']).toEqual({ tina: 1 });
    expect(disk['af_RAC7_P1']).toEqual({ lavav: 1, ducha: 1 });
    expect(disk['af_T1RAC7_P1']).toEqual({ ducha: 1 });
  });
});

// Orig. usuario: la doctrina down-trib aplica a TODAS las redes de presión (af/ac/gas).
describe('down-trib receptor en GAS (misma topología, red gas)', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        {
          id: 'RG1',
          net: 'gas',
          pts: [
            [200, 0],
            [140, 0],
          ],
        },
        {
          id: 'RG2',
          aparatoFin: 'hor_g',
          net: 'gas',
          pts: [
            [140, 0],
            [60, 0],
          ],
        },
        {
          id: 'RG4',
          net: 'gas',
          pts: [
            [60, 0],
            [0, 0],
          ],
        },
        {
          id: 'T1RG4',
          net: 'gas',
          tipo: 'tributario',
          padre: 'RG4',
          aparatoInicio: 'est4',
          pts: [
            [60, 0],
            [60, 60],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['gas_RG2_P1'] = { hor_g: 1 };
    disk0['gas_T1RG4_P1'] = { est4: 1 };
    disk0['gas_RG4_P1'] = { hor_g: 1, est4: 1 };
    saveToStorage(AF_KEY, disk0);
    saveToStorage('aparatos_heredados_trib_v1', { gas_RG4_P1: { est4: 1 } });
    saveToStorage('aparatos_heredados_v1', { gas_RG4_P1: { hor_g: 1 } });
  });

  it('T1RG4 = hor_g (RG2) + est4 (propio); RG4 vacío', () => {
    propagarAparatosPresion('gas');
    propagarAparatosPresion('gas');
    propagarAparatosPresion('gas');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['gas_T1RG4_P1']).toEqual({ hor_g: 1, est4: 1 });
    expect(disk['gas_RG4_P1']).toBeUndefined();
    expect(disk['gas_RG2_P1']).toEqual({ hor_g: 1 });
  });
});

// Cascada trib-trib (orig. usuario imagen T1RAC3/T4RAC3/T5RAC3/T3RAC3/T2RAC3): en la cadena
// que baja, cada pieza recibe lo de las piezas que tiene ARRIBA — T4RAC3 recibe T1RAC3 y
// T5RAC3; T2RAC3 recibe T4RAC3 y T3RAC3 (cae en su cuerpo).
describe('cascada trib-trib: la carga baja por la cadena (imagen T4RAC3/T2RAC3)', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        // Raíz RAC3 llega por arriba; T1RAC3 baja de ella (down-trib receptor).
        {
          id: 'RAC3',
          net: 'af',
          pts: [
            [100, -80],
            [100, 0],
          ],
        },
        {
          id: 'T1RAC3',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC3',
          aparatoFin: 'ducha',
          pts: [
            [100, 0],
            [100, 100],
          ],
        },
        // T4RAC3: horizontal al pie de T1RAC3; T5RAC3 entra por la izquierda (más arriba).
        {
          id: 'T4RAC3',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC3',
          aparatoFin: 'lavamanos',
          pts: [
            [100, 100],
            [40, 100],
          ],
        },
        {
          id: 'T5RAC3',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC3',
          aparatoInicio: 'tina',
          pts: [
            [0, 60],
            [100, 60],
          ],
        },
        // T2RAC3 baja del mismo nudo; T3RAC3 horizontal cae en su CUERPO.
        {
          id: 'T2RAC3',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC3',
          aparatoFin: 'inodoro',
          pts: [
            [100, 100],
            [100, 200],
          ],
        },
        {
          id: 'T3RAC3',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAC3',
          aparatoInicio: 'lavav',
          pts: [
            [40, 170],
            [100, 170],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['af_T1RAC3_P1'] = { ducha: 1 };
    disk0['af_T5RAC3_P1'] = { tina: 1 };
    disk0['af_T4RAC3_P1'] = { lavamanos: 1 };
    disk0['af_T3RAC3_P1'] = { lavav: 1 };
    disk0['af_T2RAC3_P1'] = { inodoro: 1 };
    saveToStorage(AF_KEY, disk0);
  });

  it('T4RAC3 = propio + T1RAC3 + T5RAC3; T2RAC3 = propio + T4RAC3 + T3RAC3', () => {
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['af_T4RAC3_P1']).toEqual({ ducha: 1, tina: 1, lavamanos: 1 });
    expect(disk['af_T2RAC3_P1']).toEqual({
      ducha: 1,
      tina: 1,
      lavamanos: 1,
      lavav: 1,
      inodoro: 1,
    });
    // T1RAC3 retiene lo que le entra (tina de T5RAC3) y lo baja con su ducha.
    expect(disk['af_T1RAC3_P1']).toEqual({ ducha: 1, tina: 1 });
    expect(disk['af_T5RAC3_P1']).toEqual({ tina: 1 });
    expect(disk['af_T3RAC3_P1']).toEqual({ lavav: 1 });
  });
});
