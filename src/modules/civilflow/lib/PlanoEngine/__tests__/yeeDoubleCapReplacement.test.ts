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

const taponCount = (eng: IPlanoEngineCore) =>
  eng.ramales.reduce((n, r) => {
    let k = (r.accesorioInicio === 'tapon' ? 1 : 0) + (r.accesorioFin === 'tapon' ? 1 : 0);
    if (r.accMed) k += Object.values(r.accMed).filter((v) => v === 'tapon').length;
    return n + k;
  }, 0);

describe('mantenimiento de yee doble: recolocación del tapón y mantenimiento posterior', () => {
  it('borrar el segmento medio: los sobrevivientes y el trazo conectado toman el diámetro mayor (orig. usuario)', () => {
    localStorage.clear();
    // Yee doble de dos uniones; el segmento medio del brazo principal se borra → tapones en
    // ambos puertos y los sobrevivientes (y el trazo conectado aguas abajo) toman el MAYOR
    // diámetro de los brazos laterales. Antes quedaban con su diámetro o vacíos.
    const rs1 = R({
      id: 'RS1',
      label: 'RS1',
      pts: [
        [0, 0],
        [50, 0],
      ],
      diametro: '',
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
      diametro: '4"',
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
      diametro: '',
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const rs6 = R({
      id: 'RS6',
      label: 'RS6',
      pts: [
        [100, 0],
        [140, 0],
      ],
      diametro: '',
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
      diametro: '2"',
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
      diametro: '2"',
      yeeDobleAt: [
        [50, 0],
        [60, 0],
      ],
    });
    const eng = makeEngine([rs1, medio, rs3, rs6, latA, latB]);
    eng.selId = 'RS5';
    eraseRamalAt(eng, medio, 55, 0);
    expect(taponCount(eng)).toBe(2);
    // Los sobrevivientes toman el mayor de los laterales (2"): RS1 y RS3 estaban vacíos.
    expect(rs1.diametro).toBe('2"');
    expect(rs3.diametro).toBe('2"');
    // Propagación: el trazo conectado a RS3 también toma el diámetro.
    expect(rs6.diametro).toBe('2"');
  });

  it('tapón retirado en esquina L por la validación → el codo 45 lo sustituye', () => {
    localStorage.clear();
    // Estado final del desarme de la yee: esquina L (diagonal + horizontal) con el tapón del
    // caso yee anclado en el punto. La validación retira el tapón (2 direcciones) y el codo
    // de plano debe aparecer — antes el punto quedaba vacío.
    const r1 = R({
      id: 'RS2',
      label: 'RS2',
      pts: [
        [0, 0],
        [50, 0],
      ],
      accesorioInicio: 'tapon',
    });
    const r2 = R({
      id: 'RS3',
      label: 'RS3',
      pts: [
        [-35.4, -35.4],
        [0, 0],
      ],
    });
    const eng = makeEngine([r1, r2]);
    calcSanitaryAccessories(eng);
    expect(taponCount(eng)).toBe(0);
    expect(eng.ramales.find((r) => r.id === 'RS2')!.accesorioInicio).toBe('codo45');
  });
});
