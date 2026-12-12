import { describe, expect, it, beforeEach } from 'vitest';
import { copyDrawingFromPlan } from '../../../utils/copyPlan/index.ts';
import type { IPlanoEngineCore, PlanoBajante, PlanoRamal } from '../PlanoState.ts';

/* ── Helpers motor ── */
function makeEngine(ramales: PlanoRamal[], bajantes: PlanoBajante[] = []): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales,
    bajantes,
    textAnnots: [],
    areas: [],
    guideLines: [],
    dims: [],
    crossFloorGhosts: [],
    selId: null,
    activeNet: 'san',
    zoom: 1,
    _loadedPlanId: 2,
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
    nivelActual: { label: 'P1', n: 1, npt: 0 } as never,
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
    diametro: '',
    pendiente: 2,
    bloqueado: false,
    ...o,
  }) as PlanoRamal;

/* ── Copia entre pisos ── */
function setTrazos(planId: string, data: unknown) {
  // storageService.loadFromStorage lee con el prefijo civilflow_
  localStorage.setItem('civilflow_trazos_' + planId, JSON.stringify(data));
}

describe('copiar elementos entre pisos (ítems 2/3)', () => {
  beforeEach(() => localStorage.clear());

  it('tributarios copian con numeración POR RAÍZ (como recién creados) — no contador global', () => {
    // Dos tributarios de raíces distintas: cada uno arranca en T1 de su raíz, igual que
    // allocTributaryNumber — el contador global viejo acuñaba T2RS7 para el segundo (orig.
    // usuario: etiquetas inconsistentes tras copiar).
    const eng = makeEngine([R({ id: 'RS5', label: 'RS5' }), R({ id: 'RS7', label: 'RS7' })]);
    setTrazos('1', {
      ramales: [
        {
          id: 'T1',
          net: 'san',
          tipo: 'tributario',
          padre: 'RS5',
          pts: [
            [1, 1],
            [2, 2],
          ],
          label: 'T1RS5',
        },
        {
          id: 'T2',
          net: 'san',
          tipo: 'tributario',
          padre: 'RS7',
          pts: [
            [3, 3],
            [4, 4],
          ],
          label: 'T1RS7',
        },
      ],
      bajantes: [],
    });
    const res = copyDrawingFromPlan(eng as never, '2', '1', [
      { netId: 'san', tipos: new Set(['tributario']) },
    ]);
    expect(res.copied).toBe(2);
    const labels = eng.ramales.filter((r) => r.tipo === 'tributario').map((r) => r.label);
    expect(labels).toContain('T1RS5');
    expect(labels).toContain('T1RS7');
    // Los ids de los copiados son uniqRamalId (no colisionan con nada) y quedan bloqueados.
    const copied = eng.ramales.filter((r) => r.copiaPiso);
    expect(copied).toHaveLength(2);
    expect(copied.every((r) => r.bloqueado)).toBe(true);
  });

  it('las copias quedan marcadas copiaPiso + bloqueado y limpian fantasmas que las duplican', () => {
    const eng = makeEngine([]);
    eng.crossFloorGhosts = [
      {
        id: 'BAN1',
        net: 'san',
        code: 'BAN1',
        x: 5,
        y: 5,
        dNominal: '',
        direccion: 'baja',
        piso: 'P1',
        sourcePlanId: '1',
        sourceBajanteId: 'BAN1',
      },
    ] as never;
    setTrazos('1', {
      ramales: [
        {
          id: 'RS1',
          net: 'san',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [10, 0],
          ],
          label: 'RS1',
        },
      ],
      bajantes: [
        {
          id: 'BAN1',
          net: 'san',
          tipo: 'bajante',
          code: 'BAN1',
          x: 10,
          y: 0,
          recibeDeIds: ['RS1'],
        },
      ],
    });
    copyDrawingFromPlan(
      eng as never,
      '2',
      '1',
      [{ netId: 'san', tipos: new Set(['ramal', 'bajante']) }],
      undefined,
      { fantasmas: 'originales' },
    );
    expect(eng.ramales.every((r) => r.copiaPiso && r.bloqueado)).toBe(true);
    expect(eng.bajantes.every((b) => b.copiaPiso)).toBe(true);
    // El fantasma del BAN1 copiado ya no existe — una sola etiqueta BAN1 en el piso.
    expect(eng.crossFloorGhosts).toHaveLength(0);
    expect(eng.bajantes.filter((b) => b.code === 'BAN1')).toHaveLength(1);
  });

  it('modo ambos: el fantasma destino-hosted que duplica la copia se CONSERVA (elección usuario)', () => {
    const eng = makeEngine([]);
    eng.crossFloorGhosts = [
      {
        id: 'BAN1',
        net: 'san',
        code: 'BAN1',
        x: 5,
        y: 5,
        dNominal: '',
        direccion: 'baja',
        piso: 'P1',
        sourcePlanId: '1',
        sourceBajanteId: 'BAN1',
      },
    ] as never;
    setTrazos('1', {
      ramales: [
        {
          id: 'RS1',
          net: 'san',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [10, 0],
          ],
          label: 'RS1',
        },
      ],
      bajantes: [
        {
          id: 'BAN1',
          net: 'san',
          tipo: 'bajante',
          code: 'BAN1',
          x: 10,
          y: 0,
          recibeDeIds: ['RS1'],
        },
      ],
    });
    copyDrawingFromPlan(
      eng as never,
      '2',
      '1',
      [{ netId: 'san', tipos: new Set(['bajante']) }],
      undefined,
      { fantasmas: 'ambos' },
    );
    // 'ambos': la proyección del origen se conserva — el usuario pidió copiar fantasmas.
    expect(eng.crossFloorGhosts).toHaveLength(1);
  });
});
