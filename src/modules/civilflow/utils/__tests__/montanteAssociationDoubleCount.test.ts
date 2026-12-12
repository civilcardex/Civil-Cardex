import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import {
  APARATOS_BY_TRAMO_KEY,
  APARATOS_HEREDADOS_KEY,
  TRAZOS_PREFIX,
} from '../../constants/storage-keys.ts';
import { applyBajanteAssociation } from '../bajanteAssociation';
import type { IPlanoEngineCore } from '../../lib/PlanoEngine/PlanoState.ts';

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
    activeNet: 'af',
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

function doc(planId: string): {
  bajantes?: Array<Record<string, unknown>>;
  ramales?: Array<Record<string, unknown>>;
  crossFloorGhosts?: Array<Record<string, unknown>>;
} {
  return JSON.parse(localStorage.getItem('civilflow_' + TRAZOS_PREFIX + planId) || '{}');
}

const SRC = {
  planId: '2',
  id: 'MAF1',
  x: 0,
  y: 0,
  net: 'af',
  dNominal: '3/4"',
  code: 'MAF1',
  nivelN: 1,
  npt: 320,
  tipo: 'montante',
};
const TGT = {
  planId: '1',
  id: 'MAF2',
  x: 30,
  y: 30,
  net: 'af',
  dNominal: '3/4"',
  code: 'MAF2',
  nivelN: 0,
  npt: 0,
  tipo: 'montante',
};

// REPRO del usuario: el montante tiene 3 aparatos y el ramal que le sirve YA LLEVA esa carga
// (upMonte se la entregó: quedó en su disco y en el libro de heredados). Al sumar el cierre de
// `recibeDeIds` con la clave COMPLETA del ramal, la carga se contaba DOS veces (3 → 6) y el
// grupo que bajaba al piso de abajo salía triplicado.
describe('REPRO: el ramal que el montante alimenta NO se cuenta dos veces', () => {
  const SRC1 = { ...SRC, id: 'MAC1', code: 'MAC1' };
  const TGT1 = { ...TGT, id: 'MAC2', code: 'MAC2' };

  /** Piso SUPERIOR: MAC1 con 3 UC propios y RAF1 (su cola a 8 px — fuera de la tolerancia de 2). */
  function seedAsoc(disk: Record<string, Record<string, number>>): void {
    localStorage.setItem(
      'civilflow_' + TRAZOS_PREFIX + '2',
      JSON.stringify({
        ramales: [
          {
            id: 'RAF1',
            net: 'af',
            tipo: 'ramal',
            pts: [
              [8, 0],
              [100, 0],
            ],
            label: 'RAF1',
          },
        ],
        bajantes: [
          {
            id: 'MAC1',
            net: 'af',
            tipo: 'montante',
            x: 0,
            y: 0,
            recibeDeIds: ['RAF1'],
            asocManual: ['RAF1'],
          },
        ],
      }),
    );
    localStorage.setItem(
      'civilflow_' + TRAZOS_PREFIX + '1',
      JSON.stringify({
        ramales: [],
        bajantes: [{ id: 'MAC2', net: 'af', tipo: 'montante', x: 30, y: 30 }],
      }),
    );
    localStorage.setItem('civilflow_' + APARATOS_BY_TRAMO_KEY, JSON.stringify(disk));
    // El libro de heredados: lo que upMonte entregó al ramal.
    localStorage.setItem(
      'civilflow_' + APARATOS_HEREDADOS_KEY,
      JSON.stringify({ af_RAF1_2: { lvm: 3 } }),
    );
  }

  function asociar(): IPlanoEngineCore {
    const eng = makeEngine('2');
    eng.bajantes.push({
      id: 'MAC1',
      net: 'af',
      tipo: 'montante',
      x: 0,
      y: 0,
      recibeDeIds: ['RAF1'],
      asocManual: ['RAF1'],
    } as never);
    applyBajanteAssociation(eng, SRC1 as never, TGT1 as never, PLANS);
    return eng;
  }

  beforeEach(() => {
    localStorage.clear();
  });

  it('el grupo que baja es el del montante (3 UC), no el doble', () => {
    seedAsoc({ af_MAC1_2: { lvm: 3 }, af_RAF1_2: { lvm: 3 } });
    asociar();
    expect(apos()['af_LD_MAC1_1']).toEqual({ lvm: 3 });
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAC2') as Record<string, unknown>;
    expect(b2.ucAcum).toBe(3);
  });

  it('lo PROPIO del ramal suma una vez (lo que le entregó el montante no)', () => {
    // El ramal tiene además un aparato suyo (duch): grupo = 3 (montante) + 1 (propio) = 4.
    seedAsoc({ af_MAC1_2: { lvm: 3 }, af_RAF1_2: { lvm: 3, duch: 1 } });
    asociar();
    expect(apos()['af_LD_MAC1_1']).toEqual({ lvm: 3, duch: 1 });
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAC2') as Record<string, unknown>;
    expect(b2.ucAcum).toBe(4);
  });

  it('es idempotente: repetir la asociación no vuelve a multiplicar', () => {
    seedAsoc({ af_MAC1_2: { lvm: 3 }, af_RAF1_2: { lvm: 3 } });
    asociar();
    asociar();
    expect(apos()['af_LD_MAC1_1']).toEqual({ lvm: 3 });
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAC2') as Record<string, unknown>;
    expect(b2.ucAcum).toBe(3);
  });

  it('un ramal de aguas arriba conserva su heredado (unión) en el grupo', () => {
    // El ramal ENTRA al montante (cabeza sobre él) y trae la carga de una unión (her) más un
    // aparato suyo: el grupo debe llevar las dos — solo se resta lo entregado por el montante.
    localStorage.setItem(
      'civilflow_' + TRAZOS_PREFIX + '2',
      JSON.stringify({
        ramales: [
          {
            id: 'RAF1',
            net: 'af',
            tipo: 'ramal',
            pts: [
              [100, 0],
              [0, 0],
            ],
            label: 'RAF1',
          },
        ],
        bajantes: [{ id: 'MAC1', net: 'af', tipo: 'montante', x: 0, y: 0, recibeDeIds: ['RAF1'] }],
      }),
    );
    localStorage.setItem(
      'civilflow_' + TRAZOS_PREFIX + '1',
      JSON.stringify({
        ramales: [],
        bajantes: [{ id: 'MAC2', net: 'af', tipo: 'montante', x: 30, y: 30 }],
      }),
    );
    localStorage.setItem(
      'civilflow_' + APARATOS_BY_TRAMO_KEY,
      JSON.stringify({ af_RAF1_2: { lvm: 3, duch: 1 } }),
    );
    localStorage.setItem(
      'civilflow_' + APARATOS_HEREDADOS_KEY,
      JSON.stringify({ af_RAF1_2: { lvm: 3 } }),
    );
    const eng = makeEngine('2');
    eng.bajantes.push({
      id: 'MAC1',
      net: 'af',
      tipo: 'montante',
      x: 0,
      y: 0,
      recibeDeIds: ['RAF1'],
    } as never);
    applyBajanteAssociation(eng, SRC1 as never, TGT1 as never, PLANS);
    expect(apos()['af_LD_MAC1_1']).toEqual({ lvm: 3, duch: 1 });
  });
});
