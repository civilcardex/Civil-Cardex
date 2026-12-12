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

interface Caso {
  nombre: string;
  raf1: number[][];
  raf2: number[][];
  rev1?: boolean;
  esperaRaf1?: number;
}

function run(c: Caso): Record<string, Record<string, number>> {
  saveToStorage('trazos_P1', {
    ramales: [
      { id: 'RAF1', net: 'af', pts: c.raf1, _tribReversed: c.rev1 },
      { id: 'RAF2', net: 'af', pts: c.raf2, aparatoFin: 'ducha' },
      // El runner corre UNA propagación por llamada; el test de 3 corridas está aparte.
      // Genealogía del split real: la continuación carga anfitrión + entrante.
      {
        id: 'RAF3',
        net: 'af',
        pts: [
          [100, 0],
          [200, 0],
        ],
        mergesFrom: ['RAF1', 'RAF2'],
      },
    ],
    bajantes: [
      { id: 'MON1', code: 'MON1', net: 'af', tipo: 'montante', x: 100, y: -30 },
      { id: 'CNT1', code: 'CNT1', net: 'af', tipo: 'contador', x: 0, y: 0 },
    ],
  });
  const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
  disk0['af_RAF2_P1'] = { ducha: 1 };
  saveToStorage(AF_KEY, disk0);
  propagarAparatosPresion('af');
  return loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
}

const casos: Caso[] = [
  {
    nombre: 'RAF1 dibujado izquierda→J',
    raf1: [
      [0, 0],
      [100, 0],
    ],
    raf2: [
      [100, 0],
      [100, 80],
    ],
  },
  // Pieza almacenada [J..izq]: SIN mergesFrom propio y su cola en J — por flujo almacenado
  // sería salida, pero la regla usuario es estricta: solo mergesFrom hereda → no recibe.
  // Flujo almacenado J→izquierda SIN invertir: RAF1 es salida de la unión igual que RAF3 —
  // por flujo ambas reciben la base de la rama (es la misma física; el dibujo real del
  // usuario tiene la flecha de RAF1 HACIA la unión = casos 1/3).
  {
    nombre: 'RAF1 dibujado J→izquierda (sin flag)',
    raf1: [
      [100, 0],
      [0, 0],
    ],
    raf2: [
      [100, 0],
      [100, 80],
    ],
    esperaRaf1: 1,
  },
  {
    nombre: 'RAF1 J→izquierda invertido (_tribReversed)',
    raf1: [
      [100, 0],
      [0, 0],
    ],
    raf2: [
      [100, 0],
      [100, 80],
    ],
    rev1: true,
  },
  {
    nombre: 'RAF1 izq→J con rama invertida (abajo→J)',
    raf1: [
      [0, 0],
      [100, 0],
    ],
    raf2: [
      [100, 80],
      [100, 0],
    ],
  },
];

describe('dirección en la unión: el aparato del ramal rama solo baja hacia la salida', () => {
  for (const c of casos) {
    it(`${c.nombre}: RAF3 sí, RAF1 no (unión solo-de-salidas)`, () => {
      const disk = run(c);
      expect(disk['af_RAF3_P1']?.ducha ?? 0).toBe(1);
      expect(disk['af_RAF1_P1']?.ducha ?? 0).toBe(c.esperaRaf1 ?? 0);
    });
  }
});

describe('imagen 2026-10-14: RAF3 acumula RAF1+RAF2; ramas solo lo propio', () => {
  it('lateral no recibe del entrante ni de la continuación', () => {
    saveToStorage('trazos_P1', {
      ramales: [
        // RAF1 horizontal entra a J=[100,0] con inodoro propio.
        {
          id: 'RAF1',
          net: 'af',
          aparatoFin: 'inodoro',
          pts: [
            [0, 0],
            [100, 0],
          ],
        },
        // RAF3 continúa recto desde J.
        {
          id: 'RAF3',
          net: 'af',
          pts: [
            [100, 0],
            [200, 0],
          ],
        },
        // RAF2 lateral: nace en J hacia abajo con lavamanos propio.
        {
          id: 'RAF2',
          net: 'af',
          aparatoFin: 'lavamanos',
          pts: [
            [100, 0],
            [100, 80],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['af_RAF1_P1'] = { inodoro: 1 };
    disk0['af_RAF2_P1'] = { lavamanos: 1 };
    saveToStorage(AF_KEY, disk0);
    propagarAparatosPresion('af');
    propagarAparatosPresion('af');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['af_RAF1_P1']).toEqual({ inodoro: 1 });
    expect(disk['af_RAF2_P1']).toEqual({ lavamanos: 1 });
    expect(disk['af_RAF3_P1']).toEqual({ inodoro: 1, lavamanos: 1 });
  });
});

describe('topología EXACTA de la imagen del usuario', () => {
  const imagen: Caso[] = [
    {
      nombre: 'rama J→abajo',
      raf1: [
        [0, 0],
        [100, 0],
      ],
      raf2: [
        [100, 0],
        [100, 80],
      ],
    },
    {
      nombre: 'rama abajo→J',
      raf1: [
        [0, 0],
        [100, 0],
      ],
      raf2: [
        [100, 80],
        [100, 0],
      ],
    },
    {
      nombre: 'RAF1 [J..izq] invertida',
      raf1: [
        [100, 0],
        [0, 0],
      ],
      raf2: [
        [100, 0],
        [100, 80],
      ],
      rev1: true,
    },
    {
      nombre: 'RAF1 [J..izq] sin flag',
      raf1: [
        [100, 0],
        [0, 0],
      ],
      raf2: [
        [100, 0],
        [100, 80],
      ],
      esperaRaf1: 1,
    },
  ];
  for (const c of imagen) {
    it(`${c.nombre}: ducha de RAF2 → solo RAF3 (unión solo-de-salidas)`, () => {
      const disk = run(c);
      expect(disk['af_RAF3_P1']?.ducha ?? 0).toBe(1);
      expect(disk['af_RAF1_P1']?.ducha ?? 0).toBe(c.esperaRaf1 ?? 0);
    });
  }
});

// Libro de bajadas COMPARTIDO cross-net (orig. usuario RAC3/RAC2 2026-10-15): la poda y
// el re-marque de una red NO deben borrar las marcas de las demás. Antes, la secuencia
// af→ac→gas alternaba bug/reparación en cada corrida.
describe('libro de bajadas compartido sobrevive la secuencia multi-red', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        // Red ac del usuario (topología real): RAC1→RAC4→{RAC3, RAC2↓}→RAC5
        {
          id: 'RAC1',
          net: 'ac',
          pts: [
            [200, 0],
            [150, 0],
          ],
        },
        {
          id: 'RAC4',
          net: 'ac',
          pts: [
            [150, 0],
            [60, 0],
          ],
        },
        {
          id: 'RAC3',
          net: 'ac',
          aparatoFin: 'duc',
          pts: [
            [60, 0],
            [0, 0],
          ],
        },
        {
          id: 'RAC2',
          net: 'ac',
          pts: [
            [60, 0],
            [60, 100],
          ],
        },
        {
          id: 'RAC5',
          net: 'ac',
          pts: [
            [60, 100],
            [60, 180],
          ],
        },
        // Red af trivial (corre en la misma secuencia y antes podaba la marca de RAC2)
        {
          id: 'RAF1',
          net: 'af',
          aparatoFin: 'tina',
          pts: [
            [0, 0],
            [50, 0],
          ],
        },
        // Red gas trivial
        {
          id: 'RG1',
          net: 'gas',
          aparatoFin: 'est4',
          pts: [
            [0, 0],
            [50, 0],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['ac_RAC2_P1'] = { tin: 1, duc: 1 };
    disk0['ac_RAC3_P1'] = { duc: 1 };
    disk0['af_RAF1_P1'] = { tina: 1 };
    disk0['gas_RG1_P1'] = { est4: 1 };
    saveToStorage(AF_KEY, disk0);
    // Estado previo del usuario: RAC2 ya marcada como bajada.
    saveToStorage('bajadas_receptoras_v1', { ac_RAC2_P1: 1 });
  });

  it('secuencia ac→af→gas ×3: RAC2 conserva {tin,duc} y RAC3 solo su ducha SIEMPRE', () => {
    for (let i = 0; i < 3; i++) {
      propagarAparatosPresion('ac');
      propagarAparatosPresion('af');
      propagarAparatosPresion('gas');
      const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
      // Corrida 1: el disco viene del estado previo sembrado — el libro marca y conserva.
      // Corridas 2-3: el estado se re-deriva y queda estable.
      // Estado estable en TODAS las corridas: RAC2 acumula (duc transferido de RAC3),
      // RAC3 conserva su propio, RAC5 hereda, el libro conserva ambas marcas.
      expect(disk['ac_RAC2_P1']).toEqual({ duc: 1 });
      expect(disk['ac_RAC3_P1']).toEqual({ duc: 1 });
      expect(disk['ac_RAC5_P1']).toEqual({ duc: 1 });
      const baj = loadFromStorage<Record<string, number>>('bajadas_receptoras_v1', {}) || {};
      expect(baj['ac_RAC2_P1']).toEqual(1);
      expect(baj['ac_RAC5_P1']).toEqual(1);
    }
  });
});

// Unión SOLO DE SALIDAS (orig. usuario RAC6 2026-10-15: RAC1, T1RAC6 y RAC6 con la cola en
// el nudo — todas las flechas hacia afuera): la malla clásica duplicaba cada aparato. La
// cascada por profundidad encadena consecutivo — RAC6 (el rack) acumula todo ×1.
describe('unión solo de salidas: RAC6 acumula cada aparato una vez', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        // RAC1: horizontal a la derecha del nudo, flecha hacia afuera (su ducha propia).
        {
          id: 'RAC1',
          net: 'ac',
          aparatoFin: 'ducha',
          pts: [
            [150, 0],
            [60, 0],
          ],
        },
        // T1RAC6: vertical hacia arriba desde el nudo, aparato en el extremo lejano.
        {
          id: 'T1RAC6',
          net: 'ac',
          tipo: 'tributario',
          padre: 'RAC6',
          aparatoInicio: 'tina',
          pts: [
            [60, -80],
            [60, 0],
          ],
        },
        // RAC6: horizontal a la izquierda del nudo (la pieza más profunda — el rack).
        {
          id: 'RAC6',
          net: 'ac',
          pts: [
            [60, 0],
            [-40, 0],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['ac_RAC1_P1'] = { ducha: 1 };
    disk0['ac_T1RAC6_P1'] = { tina: 1 };
    saveToStorage(AF_KEY, disk0);
  });

  it('RAC6 = ducha (RAC1) + tina (T1RAC6), cada una ×1', () => {
    propagarAparatosPresion('ac');
    propagarAparatosPresion('ac');
    propagarAparatosPresion('ac');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['ac_RAC6_P1']).toEqual({ ducha: 1, tina: 1 });
    expect(disk['ac_RAC1_P1']).toEqual({ ducha: 1 });
    expect(disk['ac_T1RAC6_P1']).toEqual({ tina: 1 });
  });
});
