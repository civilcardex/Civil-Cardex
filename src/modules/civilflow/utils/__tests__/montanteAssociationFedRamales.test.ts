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

// La carga del montante superior NO siempre vive en su clave propia: a veces vive en los
// RAMALES que él alimenta (dibujados desde el montante hacia el aparato — la cola pts[0]
// queda sobre el montante). El panel los suma (agregadoBajante); la herencia los excluía
// como "espejos de salida" (doctrina de bajantes sanitarios) y la asociación bajaba VACÍA.
describe('la carga en los ramales que el montante ALIMENTA también baja', () => {
  /** Piso 2: MAC1 en (0,0) y su ramal RAF1 dibujado DESDE el montante (cola en él). */
  function seedRamalServido(
    disk: Record<string, Record<string, number>>,
    hered?: Record<string, Record<string, number>>,
  ) {
    localStorage.setItem(
      'civilflow_' + TRAZOS_PREFIX + '2',
      JSON.stringify({
        ramales: [
          {
            id: 'RAF1',
            net: 'af',
            tipo: 'ramal',
            pts: [
              [0, 0],
              [100, 0],
            ],
            label: 'RAF1',
          },
        ],
        bajantes: [{ id: 'MAC1', net: 'af', tipo: 'montante', x: 0, y: 0 }],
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
    if (hered) localStorage.setItem('civilflow_' + APARATOS_HEREDADOS_KEY, JSON.stringify(hered));
  }

  const SRC1 = { ...SRC, id: 'MAC1', code: 'MAC1' };
  const TGT1 = { ...TGT, id: 'MAC2', code: 'MAC2' };

  beforeEach(() => {
    localStorage.clear();
  });

  it('el ramal dibujado desde el montante (sin listas) hereda sus aparatos', () => {
    seedRamalServido({ af_RAF1_2: { duch: 1, lvm: 2 } });
    const eng = makeEngine('2');
    eng.bajantes.push({ id: 'MAC1', net: 'af', tipo: 'montante', x: 0, y: 0 } as never);
    applyBajanteAssociation(eng, SRC1 as never, TGT1 as never, PLANS);

    // Las tres piezas del enlace llevan el grupo: Ldesvio, fantasma y libro del destino.
    expect(apos()['af_LD_MAC1_1']).toEqual({ duch: 1, lvm: 2 });
    const ghosts = doc('2').crossFloorGhosts || [];
    expect(ghosts[0].aparatos).toEqual({ duch: 1, lvm: 2 });
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAC2') as Record<string, unknown>;
    expect(b2.ucAplicado).toEqual({ af_LD_MAC1_1: { duch: 1, lvm: 2 } });
    expect(b2.ucAcum).toBe(3);
  });

  it('lo propio del ramal servido se descuenta del heredado de upMonte (ni doble ni falta)', () => {
    // El montante lleva {lvm:1} en su clave y upMonte le entrega a RAF1: el disco del
    // ramal muestra {lvm:1 (heredado), duch:1 (propio)}. El grupo que baja es la unión —
    // el lvm del montante UNA vez, el duch del ramal UNA vez.
    seedRamalServido(
      { af_MAC1_2: { lvm: 1 }, af_RAF1_2: { lvm: 1, duch: 1 } },
      { af_RAF1_2: { lvm: 1 } },
    );
    const eng = makeEngine('2');
    eng.bajantes.push({ id: 'MAC1', net: 'af', tipo: 'montante', x: 0, y: 0 } as never);
    applyBajanteAssociation(eng, SRC1 as never, TGT1 as never, PLANS);

    expect(apos()['af_LD_MAC1_1']).toEqual({ lvm: 1, duch: 1 });
  });

  it('REPRO capturas: los ramales viejos en alimentaIds NO inflan el grupo (4.5, no 15.5)', () => {
    // Estado real del usuario: la carga verdadera (4.5 UC) vive en la CLAVE PROPIA del
    // montante superior; los ramales listados en alimentaIds arrastran conteos de la era
    // en que los aparatos se asignaban a ramales (con aparatoInicio/Fin, que nada limpia).
    // El panel del superior los excluye (4.50 ✓) — la herencia también debe excluirlos
    // (abajo se veía 15.5 = 4.5 + junk).
    localStorage.setItem(
      'civilflow_' + TRAZOS_PREFIX + '2',
      JSON.stringify({
        ramales: [
          {
            id: 'RAFA',
            net: 'af',
            tipo: 'ramal',
            pts: [
              [0, 0],
              [100, 0],
            ],
            label: 'RAFA',
            aparatoFin: 'duc',
          },
        ],
        bajantes: [
          {
            id: 'MAC1',
            net: 'af',
            tipo: 'montante',
            x: 0,
            y: 0,
            alimentaIds: ['RAFA'],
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
    localStorage.setItem(
      'civilflow_' + APARATOS_BY_TRAMO_KEY,
      JSON.stringify({
        af_MAC1_2: { duc: 1, lvro: 1, lvm: 1, lvp: 1, tin: 1 },
        af_RAFA_2: { duc: 2, lvro: 2, lvm: 4, lvp: 1, tin: 4 },
      }),
    );
    const eng = makeEngine('2');
    eng.bajantes.push({
      id: 'MAC1',
      net: 'af',
      tipo: 'montante',
      x: 0,
      y: 0,
      alimentaIds: ['RAFA'],
    } as never);
    applyBajanteAssociation(eng, SRC1 as never, TGT1 as never, PLANS);

    // Las tres piezas llevan SOLO el grupo real del superior — sin el junk de los ramales.
    expect(apos()['af_LD_MAC1_1']).toEqual({ duc: 1, lvro: 1, lvm: 1, lvp: 1, tin: 1 });
    const ghosts = doc('2').crossFloorGhosts || [];
    expect(ghosts[0].aparatos).toEqual({ duc: 1, lvro: 1, lvm: 1, lvp: 1, tin: 1 });
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAC2') as Record<string, unknown>;
    expect(b2.ucAplicado).toEqual({ af_LD_MAC1_1: { duc: 1, lvro: 1, lvm: 1, lvp: 1, tin: 1 } });
    expect(b2.ucAcum).toBe(5);
  });

  it('REPRO triplicado por libro: el libro rancio del STORAGE del superior no gana al árbol', () => {
    // La cura (block-2/apply) reescribe el libro del piso de ABAJO, pero el libro rancio del
    // STORAGE del piso SUPERIOR nadie lo re-escribe nunca (5bis salta a los asociados) — y
    // collectSourceAgg lo mezclaba con máximo en cada pase: el grupo salía 15.5 otra vez con
    // el panel superior en 4.5. Regla nueva: con árbol presente, el libro ramal-claveado
    // queda silenciado (solo mezcla el passthrough sin ramales — cadena).
    localStorage.setItem(
      'civilflow_' + TRAZOS_PREFIX + '2',
      JSON.stringify({
        ramales: [
          {
            id: 'RAFA',
            net: 'af',
            tipo: 'ramal',
            pts: [
              [0, 0],
              [100, 0],
            ],
            label: 'RAFA',
            aparatoFin: 'duc',
          },
        ],
        bajantes: [
          {
            id: 'MAC1',
            net: 'af',
            tipo: 'montante',
            x: 0,
            y: 0,
            alimentaIds: ['RAFA'],
            ucAplicado: {
              af_LD_MAC1_1: { duc: 3, lvro: 3, lvm: 5, lvp: 2, tin: 5 },
              af_RAFA_2: { duc: 3, lvro: 3, lvm: 5, lvp: 2, tin: 5 },
            },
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
    localStorage.setItem(
      'civilflow_' + APARATOS_BY_TRAMO_KEY,
      JSON.stringify({
        af_MAC1_2: { duc: 1, lvro: 1, lvm: 1, lvp: 1, tin: 1 },
        af_RAFA_2: { duc: 2, lvro: 2, lvm: 4, lvp: 1, tin: 4 },
      }),
    );
    const eng = makeEngine('2');
    eng.bajantes.push({
      id: 'MAC1',
      net: 'af',
      tipo: 'montante',
      x: 0,
      y: 0,
      alimentaIds: ['RAFA'],
      ucAplicado: {
        af_LD_MAC1_1: { duc: 3, lvro: 3, lvm: 5, lvp: 2, tin: 5 },
        af_RAFA_2: { duc: 3, lvro: 3, lvm: 5, lvp: 2, tin: 5 },
      },
    } as never);
    applyBajanteAssociation(eng, SRC1 as never, TGT1 as never, PLANS);

    // El grupo que baja = el árbol fresco (clave propia 4.5 UC), NO el libro rancio.
    expect(apos()['af_LD_MAC1_1']).toEqual({ duc: 1, lvro: 1, lvm: 1, lvp: 1, tin: 1 });
    const b2 = (doc('1').bajantes || []).find((b) => b.id === 'MAC2') as Record<string, unknown>;
    expect(b2.ucAcum).toBe(5);
  });
});
