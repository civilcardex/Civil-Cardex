import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { APARATOS_BY_TRAMO_KEY, TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { applyBajanteAssociation, clearBajanteAssociation } from '../bajanteAssociation';
import { propagarAparatosPresion } from '../propagation';
import { buildTramos } from '../buildTramos.ts';
import type { IPlanoEngineCore } from '../../lib/PlanoEngine/PlanoState.ts';

// MONTANTES asociados entre pisos: deben ir TOMANDO los mismos aparatos. Si el montante del
// piso 2 tiene 3 UC y se asocia a uno del piso 1, el de abajo queda con 3 UC — y lo mismo el
// Ldesvio y el bajante fantasma que se crean al associar.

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
  // Piso SUPERIOR (plan 2): montante MAF1 con el ramal RAF1 que trae 3 UC (2 inodoros + 1 lav).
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
          diametro: '1/2"',
        },
      ],
      bajantes: [
        {
          id: 'MAF1',
          net: 'af',
          tipo: 'montante',
          x: 0,
          y: 0,
          recibeDeIds: ['RAF1'],
          dNominal: '3/4"',
        },
      ],
    }),
  );
  // Piso INFERIOR (plan 1): montante MAF2 con su propio ramal RAF2.
  localStorage.setItem(
    'civilflow_' + TRAZOS_PREFIX + '1',
    JSON.stringify({
      ramales: [
        {
          id: 'RAF2',
          net: 'af',
          tipo: 'ramal',
          pts: [
            [50, 50],
            [30, 30],
          ],
          label: 'RAF2',
          diametro: '1/2"',
        },
      ],
      bajantes: [
        {
          id: 'MAF2',
          net: 'af',
          tipo: 'montante',
          x: 30,
          y: 30,
          recibeDeIds: ['RAF2'],
          alimentaIds: ['RAF2'],
          dNominal: '3/4"',
        },
      ],
    }),
  );
  // 3 UC del piso superior en el ramal que alimenta al montante + aparatos PROPIOS del
  // montante destino (los que él sirve en su piso — no son herencia).
  localStorage.setItem(
    'civilflow_' + APARATOS_BY_TRAMO_KEY,
    JSON.stringify({ af_RAF1_2: { ino: 2, lvm: 1 }, af_MAF2_1: { lvp: 2 } }),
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

/** Asocia desde el piso SUPERIOR cargado (flujo A de la UI). */
function asociar(): IPlanoEngineCore {
  const eng = makeEngine('2');
  eng.bajantes.push({
    id: 'MAF1',
    net: 'af',
    tipo: 'montante',
    x: 0,
    y: 0,
    recibeDeIds: ['RAF1'],
    dNominal: '3/4"',
  } as never);
  applyBajanteAssociation(eng, SRC as never, TGT as never, PLANS);
  return eng;
}

beforeEach(() => {
  localStorage.clear();
  seedStorage();
});

describe('asociación entre pisos de MONTANTES: los mismos aparatos', () => {
  it('el Ldesvio creado queda con los 3 UC', () => {
    asociar();
    expect(apos()['af_LD_MAF1_1']).toEqual({ ino: 2, lvm: 1 });
  });

  it('el bajante fantasma queda con los 3 UC (los que bajan por el enlace)', () => {
    asociar();
    const ghosts = doc('2').crossFloorGhosts || [];
    expect(ghosts.length).toBeGreaterThan(0);
    expect(ghosts[0].aparatos).toEqual({ ino: 2, lvm: 1 });
    expect(ghosts[0].ucAcum).toBe(3);
  });

  it('la fila del montante destino en Cálculo UC muestra los 3 UC', () => {
    asociar();
    const d1 = doc('1');
    const b2 = (d1.bajantes || []).find((b) => b.id === 'MAF2') as Record<string, unknown>;
    const tramos = buildTramos(
      'af',
      {
        af_0: {
          planoId: '1',
          ramales: (d1.ramales || []) as never,
          bajantes: (d1.bajantes || []) as never,
        },
      },
      {},
      apos(),
    );
    const fila = tramos.find((t) => t.id === 'MAF2');
    expect(fila).toBeDefined();
    expect(fila!.fixturesAgg).toEqual({ ino: 2, lvm: 1 });
    // El montante destino queda con los MISMOS 3 UC, ni uno más (ni el doble).
    expect(b2.origenId).toBe('2|MAF1');
  });

  it('el libro del asociado es SOLO el grupo (sin mezclar lo propio del montante destino)', () => {
    asociar();
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAF2') as Record<string, unknown>;
    const libro = b2.ucAplicado as Record<string, Record<string, number>>;
    // El montante destino tiene aparatos PROPIOS (lvp ×2) y RAF2 es ramal alimenta: la
    // entrada del libro es el grupo puro del superior — el panel del asociado muestra solo
    // lo heredado (4.5 UC en el dibujo real, no propio + heredado).
    expect(libro['af_RAF2_1']).toEqual({ ino: 2, lvm: 1 });
    expect(libro['af_LD_MAF1_1']).toEqual({ ino: 2, lvm: 1 });
  });

  it('desasociar deja el montante destino sin UC heredados', () => {
    const eng = asociar();
    clearBajanteAssociation(eng, '2', 'MAF1', 'af', '1|MAF2', PLANS);
    expect(apos()['af_LD_MAF1_1']).toBeUndefined();
    const d1 = doc('1');
    const b2 = (d1.bajantes || []).find((b) => b.id === 'MAF2') as Record<string, unknown>;
    const libro = b2?.ucAplicado as Record<string, Record<string, number>> | undefined;
    expect(Object.keys(libro || {}).length).toBe(0);
  });

  it('la corrida posterior conserva la herencia (el refresco local no pisa el libro del asociado)', () => {
    asociar();
    // Ramal propio del piso de abajo CON aparato (campo + conteo): su total local era lo que
    // el refresco 5bis usaba para REEMPLAZAR el libro del asociado, matando la herencia en
    // la primera corrida posterior (se dispara en cada selección, 250 ms tras asociar).
    const d1 = doc('1');
    const r2 = (d1.ramales || []).find((r) => r.id === 'RAF2') as Record<string, unknown>;
    r2.aparatoFin = 'lvr';
    localStorage.setItem('civilflow_' + TRAZOS_PREFIX + '1', JSON.stringify(d1));
    const a = apos();
    a['af_RAF2_1'] = { lvr: 1 };
    localStorage.setItem('civilflow_' + APARATOS_BY_TRAMO_KEY, JSON.stringify(a));

    propagarAparatosPresion('af');

    // El libro del montante destino conserva las entradas de la asociación (el grupo del
    // piso superior) — no fue reemplazado por los totales locales del piso de abajo.
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAF2') as Record<string, unknown>;
    const libro = b2.ucAplicado as Record<string, Record<string, number>>;
    expect(libro['af_LD_MAF1_1']).toEqual({ ino: 2, lvm: 1 });
    expect(libro['af_RAF2_1']).toEqual({ ino: 2, lvm: 1 });
    // El Ldesvio sigue con el grupo (la corrida no lo limpia como residuo).
    expect(apos()['af_LD_MAF1_1']).toEqual({ ino: 2, lvm: 1 });
  });
});
