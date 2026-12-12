import { makeEngine, yeeSetup, taponCount } from './yeeFixtures.ts';
import { ramalConPendiente as R } from './ramalFixtures.ts';
import { describe, expect, it } from 'vitest';
import { eraseRamalAt } from '../drawingErase.ts';

import { calcSanitaryAccessories } from '../networkSanitary.ts';
import { loadFromStorage } from '../../../services/storageService.ts';

describe('mantenimiento de yee doble: borrado de laterales', () => {
  it('borrar un LATERAL TRIBUTARIO de la doble: SÍ tapón (T1RS1/T1RS2, orig. usuario)', () => {
    localStorage.clear();
    // Regla consolidada: el lateral TRIBUTARIO borrado deja la pierna abierta → tapón en el
    // sobreviviente (a diferencia de los laterales RAMAL, que no tapan). Vertical o diagonal
    // da igual: el tributario siempre tapa.
    const { tronco, lat1, lat2 } = yeeSetup();
    const eng = makeEngine([tronco, lat1, lat2]);
    eng.selId = 'T1RS1';
    eraseRamalAt(eng, lat1, 35.9, -14.1);
    calcSanitaryAccessories(eng);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RS1', 'T2RS1']);
    expect(taponCount(eng)).toBe(1);
    for (const r of eng.ramales)
      expect(r.yeeDobleAt).toEqual([
        [50, 0],
        [50, 0],
      ]);
  });

  it('borrar un LATERAL RAMAL de doble de dos uniones: SIN tapón ni conteo (RS2/RS4, orig. usuario)', () => {
    localStorage.clear();
    // Yee doble de dos uniones [P1,P2] con laterales RAMAL (no tributarios): tronco pasante
    // RS1, lateral RS4 arriba en P1, lateral RS2 abajo en P2. Borrar RS4 → sin tapón.
    const tronco = R({
      id: 'RS1',
      label: 'RS1',
      pts: [
        [0, 0],
        [50, 0],
        [60, 0],
        [100, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const latA = R({
      id: 'RS4',
      label: 'RS4',
      pts: [
        [42.9, -7.1],
        [50, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const latB = R({
      id: 'RS2',
      label: 'RS2',
      pts: [
        [67.1, -7.1],
        [60, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const eng = makeEngine([tronco, latA, latB]);
    eng.selId = 'RS4';
    eraseRamalAt(eng, latA, 42.9, -7.1);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RS1', 'RS2']);
    expect(taponCount(eng)).toBe(0);
    calcSanitaryAccessories(eng);
    // Sin tapón no hay conteo de tapones en hidro.
    const hidro = loadFromStorage<Record<string, { accesorios?: Record<string, number> }>>(
      'tramo_hidro_data_v3',
      {},
    );
    for (const k of Object.keys(hidro)) {
      expect(hidro[k]?.accesorios?.['tapon']).toBeUndefined();
    }
  });

  it('borrar un LATERAL RAMAL cura el tapón TRABADO de un estado anterior (pre-fix)', () => {
    localStorage.clear();
    // Estado del usuario: un tapón persistido de un borrado anterior (código viejo) quedó
    // anclado en la unión. Al borrar el lateral, removeTaponAtPt lo retira — verificado
    // ANTES del recálculo para atribuirlo a la limpieza, no a la validación de 2 direcciones.
    const tronco = R({
      id: 'RS1',
      label: 'RS1',
      pts: [
        [0, 0],
        [50, 0],
        [60, 0],
        [100, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
      accMed: { accMed1: 'tapon' }, // tapón trabado en P1=[50,0]
    });
    const latA = R({
      id: 'RS4',
      label: 'RS4',
      pts: [
        [42.9, -7.1],
        [50, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const latB = R({
      id: 'RS2',
      label: 'RS2',
      pts: [
        [67.1, -7.1],
        [60, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const eng = makeEngine([tronco, latA, latB]);
    eng.selId = 'RS4';
    eraseRamalAt(eng, latA, 42.9, -7.1);
    expect(taponCount(eng)).toBe(0);
    expect(tronco.accMed?.['accMed1']).toBeUndefined();
  });

  it('borrar un LATERAL RAMAL de doble en un punto [P,P]: SIN tapón (el tronco pasante la delata)', () => {
    localStorage.clear();
    const tronco = R({
      id: 'RS1',
      label: 'RS1',
      pts: [
        [0, 0],
        [50, 0],
        [100, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [50, 0],
      ],
    });
    const latA = R({
      id: 'RS4',
      label: 'RS4',
      pts: [
        [42.9, -7.1],
        [50, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [50, 0],
      ],
    });
    const latB = R({
      id: 'RS2',
      label: 'RS2',
      pts: [
        [57.1, 7.1],
        [50, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [50, 0],
      ],
      accesorioFin: 'tapon', // tapón trabado en la unión [50,0] (3 dirs: la validación NO lo quita)
    });
    const eng = makeEngine([tronco, latA, latB]);
    eng.selId = 'RS4';
    eraseRamalAt(eng, latA, 42.9, -7.1);
    // removeTaponAtPt retiró el tapón trabado ANTES de cualquier recálculo.
    expect(taponCount(eng)).toBe(0);
    calcSanitaryAccessories(eng);
    expect(taponCount(eng)).toBe(0);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RS1', 'RS2']);
  });
});
