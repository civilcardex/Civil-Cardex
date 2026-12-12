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

// Ramificación de presión: la araña de ramales y la bajada-RAMAL receptora
// (con la bajada dibujada de abajo hacia arriba) sin tributarios de por medio.

describe('araña de ramales (imagen 2026-10-09: RAF4 + tributario → RAF3)', () => {
  it('RAF4 recibe su tributario y RAF3 recibe RAF1 + RAF4 (con tributario)', () => {
    saveToStorage('trazos_P1', {
      ramales: [
        // Línea principal: RAF1 entra a J1=[100,0]; RAF3 = tramo [J1..J2]; RAF3B = [J2..der]
        // (el aterrizaje de RAF2 en J2 partió la línea — junctionAutoSplit).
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
            [150, 0],
          ],
        },
        {
          id: 'RAF3B',
          net: 'af',
          pts: [
            [150, 0],
            [200, 0],
          ],
        },
        // RAF4: diagonal con aparato arriba — sale de J1 hacia su aparato.
        {
          id: 'RAF4',
          net: 'af',
          pts: [
            [100, 0],
            [100, -80],
          ],
        },
        // TIRAF-4: tributario de RAF4 con aparato propio (tina).
        {
          id: 'TIRAF4',
          net: 'af',
          tipo: 'tributario',
          padre: 'RAF4',
          // La asignación real escribe el campo en el extremo de conexión (descarga en
          // RAF4) — lateral #14, pliegue al padre.
          aparatoFin: 'tina',
          pts: [
            [80, -40],
            [100, -40],
          ],
        },
        // RAF2: rama con lavamanos, salida en J2.
        {
          id: 'RAF2',
          net: 'af',
          aparatoFin: 'lavamanos',
          pts: [
            [150, 0],
            [150, 80],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['af_TIRAF4_P1'] = { tina: 1 };
    disk0['af_RAF2_P1'] = { lavamanos: 1 };
    saveToStorage(AF_KEY, disk0);
    propagarAparatosPresion('af');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    // RAF4: su tributario (tina entra a su BASE) + la carga del entrante RAF1 en J1.
    expect(disk['af_RAF4_P1']).toEqual({ tina: 1 });
    // RAF3: entrante RAF1 (inodoro no hay aquí — sin montante) + base co-salida RAF4 (tina).
    expect(disk['af_RAF3_P1']).toEqual({ tina: 1 });
    // RAF3B (continuación final): carga de RAF3 (tina) + base co-salida RAF2 (lavamanos).
    expect(disk['af_RAF3B_P1']).toEqual({ tina: 1, lavamanos: 1 });
    // RAF1 (entrante) no recibe nada de las uniones.
    expect(disk['af_RAF1_P1']?.tina ?? 0).toBe(0);
    expect(disk['af_RAF1_P1']?.lavamanos ?? 0).toBe(0);
  });
});

// Bajada-RAMAL receptora (orig. usuario imagen RAC3/RAC4/RAC2/T1RAC2): la bajada vertical
// sin carga propia recibe TODO el nudo; las horizontales se consumen (RAC4 vacío).
describe('bajada ramal receptora: RAC3 recibe RAC4+RAC2+T1RAC2', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        {
          id: 'RAC1',
          net: 'ac',
          pts: [
            [200, 0],
            [150, 0],
          ],
        },
        // T1RAC2 sube del tronco (trib de RAC2, aparato en su extremo lejano).
        {
          id: 'T1RAC2',
          net: 'ac',
          tipo: 'tributario',
          padre: 'RAC2',
          aparatoInicio: 'tina',
          pts: [
            [150, -60],
            [150, 0],
          ],
        },
        {
          id: 'RAC2',
          aparatoFin: 'lavamanos',
          net: 'ac',
          pts: [
            [150, 0],
            [60, 0],
          ],
        },
        // RAC3: bajada vertical sin carga propia (continuación al piso de abajo).
        {
          id: 'RAC3',
          net: 'ac',
          pts: [
            [60, 0],
            [60, 100],
          ],
        },
        // RAC4: horizontal con aparato propio — se CONSUME en la bajada.
        {
          id: 'RAC4',
          aparatoFin: 'lavav',
          net: 'ac',
          pts: [
            [60, 0],
            [0, 0],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['ac_RAC2_P1'] = { lavamanos: 1 };
    disk0['ac_T1RAC2_P1'] = { tina: 1 };
    disk0['ac_RAC4_P1'] = { lavav: 1 };
    saveToStorage(AF_KEY, disk0);
  });

  it('RAC3 = RAC2 + tina (T1RAC2) + lavav (RAC4); RAC4 vacío; RAC2 conserva lo propio', () => {
    propagarAparatosPresion('ac');
    propagarAparatosPresion('ac');
    propagarAparatosPresion('ac');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['ac_RAC3_P1']).toEqual({ lavamanos: 1, tina: 1, lavav: 1 });
    // RAC4 conserva su propio aparato (patrón tributario: ambos lo muestran).
    expect(disk['ac_RAC4_P1']).toEqual({ lavav: 1 });
    // RAC2 conserva lo propio y la carga de T1RAC2 que pasa por él hacia la bajada.
    expect(disk['ac_RAC2_P1']).toEqual({ lavamanos: 1, tina: 1 });
    expect(disk['ac_T1RAC2_P1']).toEqual({ tina: 1 });
  });
});

// Bajada dibujada DE ABAJO HACIA ARRIBA (orig. usuario: RAC3 quedaba clasificada ENTRANTE
// — su cabeza toca la unión — y la doctrina nunca la veía: RAC4 acumulaba y RAC3 quedaba
// habilitada). La detección ahora es geométrica: manda el extremo lejano por debajo.
describe('bajada dibujada de abajo hacia arriba (geometría, no fin)', () => {
  beforeEach(() => {
    saveToStorage('trazos_P1', {
      ramales: [
        {
          id: 'RAC1',
          net: 'ac',
          pts: [
            [200, 0],
            [150, 0],
          ],
        },
        {
          id: 'RAC2',
          aparatoFin: 'lavamanos',
          net: 'ac',
          pts: [
            [150, 0],
            [60, 0],
          ],
        },
        // RAC3 dibujada DESDE ABAJO: pts[0] abajo, cabeza en la unión.
        {
          id: 'RAC3',
          net: 'ac',
          pts: [
            [60, 100],
            [60, 0],
          ],
        },
        {
          id: 'RAC4',
          aparatoFin: 'lavav',
          net: 'ac',
          pts: [
            [60, 0],
            [0, 0],
          ],
        },
      ],
      bajantes: [],
    });
    const disk0 = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    disk0['ac_RAC2_P1'] = { lavamanos: 1 };
    disk0['ac_RAC4_P1'] = { lavav: 1 };
    saveToStorage(AF_KEY, disk0);
  });

  it('RAC3 (invertida) recibe RAC2 + RAC4; RAC4 vacío', () => {
    propagarAparatosPresion('ac');
    propagarAparatosPresion('ac');
    propagarAparatosPresion('ac');
    const disk = loadFromStorage<Record<string, Record<string, number>>>(AF_KEY, {}) || {};
    expect(disk['ac_RAC3_P1']).toEqual({ lavamanos: 1, lavav: 1 });
    expect(disk['ac_RAC4_P1']).toEqual({ lavav: 1 });
    expect(disk['ac_RAC2_P1']).toEqual({ lavamanos: 1 });
  });
});
