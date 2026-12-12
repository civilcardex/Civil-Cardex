import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { APARATOS_BY_TRAMO_KEY, TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { applyBajanteAssociation } from '../bajanteAssociation';
import type { IPlanoEngineCore } from '../../lib/PlanoEngine/PlanoState.ts';

// Asociación iniciada desde el piso INFERIOR cargado (fuente no cargada): la herencia
// llega igual desde el storage del piso superior.

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    g.document = {
      addEventListener: () => {},
      removeEventListener: () => {},
      createElement: () => ({}),
    };
  }
  if (!g.window) {
    g.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    };
  }
});

const PLANS = [
  { id: '1', name: 'P1', nivel: 0, npt: 0, status: 'confirmed' },
  { id: '2', name: 'P2', nivel: 1, npt: 320, status: 'confirmed' },
] as never[];

function seedStorage() {
  // Piso superior (plan 2): BAN1 con ramal RS4 (inodoro = 1 UD san)
  localStorage.setItem(
    'civilflow_' + TRAZOS_PREFIX + '2',
    JSON.stringify({
      ramales: [
        {
          id: 'RS4',
          net: 'san',
          tipo: 'ramal',
          pts: [
            [100, 0],
            [0, 0],
          ],
          aparatoInicio: 'san',
          diametro: '4"',
          label: 'RS4',
        },
      ],
      bajantes: [
        {
          id: 'BAN1',
          net: 'san',
          tipo: 'bajante',
          x: 0,
          y: 0,
          recibeDeIds: ['RS4'],
          dNominal: '4"',
        },
      ],
    }),
  );
  // Piso inferior (plan 1): bajante BAN2 con un ramal RS1 propio
  localStorage.setItem(
    'civilflow_' + TRAZOS_PREFIX + '1',
    JSON.stringify({
      ramales: [
        {
          id: 'RS1',
          net: 'san',
          tipo: 'ramal',
          pts: [
            [50, 50],
            [30, 30],
          ],
          label: 'RS1',
          diametro: '2"',
        },
      ],
      bajantes: [
        {
          id: 'BAN2',
          net: 'san',
          tipo: 'bajante',
          x: 30,
          y: 30,
          recibeDeIds: ['RS1'],
          dNominal: '4"',
        },
      ],
    }),
  );
  localStorage.setItem(
    'civilflow_' + APARATOS_BY_TRAMO_KEY,
    JSON.stringify({ san_RS4_2: { san: 1 }, san_RS1_1: { lav: 1 } }),
  );
}

function makeEngine(loadedPlanId: string): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales: [],
    bajantes: [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    _hiddenNets: new Set(),
    activeNet: 'san',
    tipoTramo: 'ramal',
    _loadedPlanId: loadedPlanId,
    nivelActual: { label: 'P2', n: 1, npt: 320 } as never,
    scaleM: 0.5,
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    updateElementById: () => {},
  };
  // El motor vivo manda sobre el storage: el stub aplica los campos para ejercitar esa vía.
  engine.updateElementById = ((id: string, fields: Record<string, unknown>) => {
    const el = [...(engine.bajantes || []), ...(engine.ramales || [])].find(
      (x) => (x as { id: string }).id === id,
    );
    if (el) Object.assign(el, fields);
  }) as never;
  return engine as IPlanoEngineCore;
}

function apos(): Record<string, Record<string, number>> {
  return JSON.parse(localStorage.getItem('civilflow_' + APARATOS_BY_TRAMO_KEY) || '{}');
}

beforeEach(() => {
  localStorage.clear();
  seedStorage();
});

describe('asociación desde el piso INFERIOR cargado: herencia de UDs', () => {
  it('flujo B — asociar desde el piso INFERIOR cargado (source no cargado)', () => {
    const eng = makeEngine('1');
    eng.bajantes.push({
      id: 'BAN2',
      net: 'san',
      tipo: 'bajante',
      x: 30,
      y: 30,
      recibeDeIds: ['RS1'],
      dNominal: '4"',
      origenId: null,
    } as never);

    applyBajanteAssociation(
      eng,
      {
        planId: '2',
        id: 'BAN1',
        x: 0,
        y: 0,
        net: 'san',
        dNominal: '4"',
        code: 'BAN1',
        nivelN: 1,
        npt: 320,
      },
      {
        planId: '1',
        id: 'BAN2',
        x: 30,
        y: 30,
        net: 'san',
        dNominal: '4"',
        code: 'BAN2',
        nivelN: 0,
        npt: 0,
      },
      PLANS,
    );

    const a = apos();
    expect(a['san_LD_BAN1_1']).toEqual({ san: 1 });
    const t1 = JSON.parse(localStorage.getItem('civilflow_' + TRAZOS_PREFIX + '1') || '{}');
    const b2 = (t1.bajantes || []).find((x: { id: string }) => x.id === 'BAN2');
    expect(b2?.ucAcum).toBe(1);
    expect(a['san_RS4_2']).toEqual({ san: 1 });
  });
});
