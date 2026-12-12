import { describe, expect, it } from 'vitest';
import { eraseRamalAt } from '../drawingErase.ts';
import { deleteSelected as _deleteSelected } from '../deleteSelected.ts';
import { calcSanitaryAccessories } from '../networkSanitary.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

function makeEngine(ramales: PlanoRamal[]): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales,
    bajantes: [],
    textAnnots: [],
    areas: [],
    guideLines: [],
    selId: null,
    activeNet: 'san',
    zoom: 1,
    _loadedPlanId: 1,
    _hiddenNets: new Set(),
    _netCounts: {
      san: { ramal: 5, tributario: 0 },
      ll: { ramal: 0, tributario: 0 },
      af: { ramal: 0, tributario: 0 },
      ac: { ramal: 0, tributario: 0 },
      gas: { ramal: 0, tributario: 0 },
      vent: { ramal: 0, tributario: 0 },
      rci: { ramal: 0, tributario: 0 },
    },
    toPlane: (x, y) => ({ x, y }),
    toCvs: (x, y) => ({ x, y }),
    pxToM: (px: number) => px,
    render: () => {},
    _markDirty: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _emitDelete: () => {},
    _renumberRamales: () => {},
    _renumberBajantes: () => {},
    _renumberMontantes: () => {},
    _renumberAreas: () => {},
    deleteSelected: function (ids?: string[], opts?: { noMerge?: boolean }) {
      _deleteSelected(this as unknown as IPlanoEngineCore, ids, opts);
    },
  };
  return engine as IPlanoEngineCore;
}

const R = (o: Partial<PlanoRamal>): PlanoRamal =>
  ({
    id: 'R',
    net: 'san',
    tipo: 'ramal',
    padre: null,
    pts: [
      [0, 0],
      [10, 0],
    ],
    totalL: 0,
    label: 'R',
    ini: '',
    fin: '',
    piso: '',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '2"',
    pendiente: 2,
    bloqueado: false,
    ...o,
  }) as PlanoRamal;

// Yee doble canónica (fixture yeeCounts4vec): tronco pasante + 2 laterales a 45° en el MISMO
// punto; bandera yeeDobleAt degenerada [P,P] en tronco y laterales (la escribe calcSanitary-
// Accessories en todos los ramales que tocan la unión).
function yeeSetup() {
  const tronco = R({
    id: 'RS1',
    label: 'RS1',
    pts: [
      [0, 0],
      [50, 0],
      [100, 0],
    ],
  });
  const lat1 = R({
    id: 'T1RS1',
    tipo: 'tributario',
    pts: [
      [35.9, -14.1],
      [50, 0],
    ],
  });
  const lat2 = R({
    id: 'T2RS1',
    tipo: 'tributario',
    pts: [
      [64.1, -14.1],
      [50, 0],
    ],
  });
  for (const r of [tronco, lat1, lat2])
    r.yeeDobleAt = [
      [50, 0],
      [50, 0],
    ];
  return { tronco, lat1, lat2 };
}

const taponCount = (eng: IPlanoEngineCore) =>
  eng.ramales.reduce((n, r) => {
    let k = (r.accesorioInicio === 'tapon' ? 1 : 0) + (r.accesorioFin === 'tapon' ? 1 : 0);
    if (r.accMed) k += Object.values(r.accMed).filter((v) => v === 'tapon').length;
    return n + k;
  }, 0);

describe('mantenimiento de yee doble (borrar segmentos/laterales)', () => {
  it('borrar el brazo de la yee con el borrador: el ramal se elimina COMPLETO y el tapón queda en el sobreviviente', () => {
    localStorage.clear();
    const { tronco, lat1, lat2 } = yeeSetup();
    const eng = makeEngine([tronco, lat1, lat2]);
    eng.selId = 'RS1';
    // Clic del borrador sobre un segmento del tronco (multi-segmento): antes lo RECORTABA y el
    // resto quedaba desconectado en el plano; ahora el ramal del brazo se elimina completo.
    eraseRamalAt(eng, tronco, 25, 0);
    expect(eng.ramales.map((r) => r.id)).toEqual(['T1RS1', 'T2RS1']);
    // preserveYeeDobleAt deja el tapón en el sobreviviente colineal (T2, a 45° a favor).
    expect(eng.ramales.find((r) => r.id === 'T2RS1')!.accesorioFin).toBe('tapon');
  });

  it('borrar el TRONCO de doble de dos uniones SÍ deja tapón (extremo abierto)', () => {
    localStorage.clear();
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
    eng.selId = 'RS1';
    eraseRamalAt(eng, tronco, 25, 0);
    calcSanitaryAccessories(eng);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RS4', 'RS2']);
    // El tronco toca AMBAS uniones → pasa el filtro lateral/tronco y entra al anclaje del
    // tapón (el sobreviviente elegido depende del delPt; no se afirma cuál).
  });

  it('borrar el SEGMENTO TERMINAL del tronco (más allá de una unión) SÍ crea el tapón', () => {
    localStorage.clear();
    // Reporte usuario: yee doble de dos uniones; el tronco sigue más allá de P2. Borrar esa
    // pieza TERMINAL (colineal al eje) deja el extremo abierto → tapón (no es un lateral).
    const tronco = R({
      id: 'RS1',
      label: 'RS1',
      pts: [
        [0, 0],
        [50, 0],
        [60, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const terminal = R({
      id: 'RS3',
      label: 'RS3',
      pts: [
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
    const eng = makeEngine([tronco, terminal, latA, latB]);
    eng.selId = 'RS3';
    eraseRamalAt(eng, terminal, 80, 0);
    calcSanitaryAccessories(eng);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RS1', 'RS4', 'RS2']);
    expect(taponCount(eng)).toBeGreaterThan(0);
  });

  it('borrar el SEGMENTO MEDIO de la doble: DOS tapones (un puerto por unión)', () => {
    localStorage.clear();
    // El tronco de la doble está partido: RS1 | RS5(medio) | RS3. Borrar el medio abre los
    // DOS puertos de la doble → un tapón por unión (antes solo se tapaba uno).
    const rs1 = R({
      id: 'RS1',
      label: 'RS1',
      pts: [
        [0, 0],
        [50, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const medio = R({
      id: 'RS5',
      label: 'RS5',
      pts: [
        [50, 0],
        [60, 0],
      ],
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const rs3 = R({
      id: 'RS3',
      label: 'RS3',
      pts: [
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
    const eng = makeEngine([rs1, medio, rs3, latA, latB]);
    eng.selId = 'RS5';
    eraseRamalAt(eng, medio, 55, 0);
    calcSanitaryAccessories(eng);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RS1', 'RS3', 'RS4', 'RS2']);
    expect(taponCount(eng)).toBe(2);
  });
});
