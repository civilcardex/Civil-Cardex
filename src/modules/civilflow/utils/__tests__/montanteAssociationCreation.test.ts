import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { APARATOS_BY_TRAMO_KEY, TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { propagarAparatosPresion } from '../propagation';
import { collectSourceAgg } from '../bajanteAssoc/index.ts';
import { handleMontanteDown } from '../../lib/PlanoEngine/creations/montantes.ts';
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

// Crear un MONTANTE en el extremo de un ramal debe RECOGER los aparatos de ese ramal: el
// ramal entra al montante (su `fin` = el código del montante) → el montante arrastra su carga
// y el ramal NO puede recibir la del montante (sería un ciclo: el montante se alimentaría de
// sí mismo y los conteos se multiplicaban — orig. usuario: "los montantes ya no recogen los
// aparatos" y "se triplican").
describe('montante creado en el extremo de un ramal: recoge sus aparatos', () => {
  /** Piso con un ramal af que trae 1 UC y su extremo final. */
  function seedRamalConAparato(): void {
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
            diametro: '1/2"',
            // El campo de aparato es lo que marca el conteo como PROPIO: sin él la
            // propagación lo limpia por "residuo de doctrinas viejas".
            aparatoFin: 'lvm',
          },
        ],
        bajantes: [],
      }),
    );
    localStorage.setItem(
      'civilflow_' + APARATOS_BY_TRAMO_KEY,
      JSON.stringify({ af_RAF1_2: { lvm: 1 } }),
    );
  }

  function motor(): IPlanoEngineCore {
    const eng = makeEngine('2');
    eng.ramales = [
      {
        id: 'RAF1',
        net: 'af',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [100, 0],
        ],
        label: 'RAF1',
        diametro: '1/2"',
        aparatoFin: 'lvm',
      } as never,
    ];
    (eng as unknown as { snapMode: boolean }).snapMode = false;
    (eng as unknown as { zoom: number }).zoom = 1;
    (eng as unknown as { _renumberMontantes: () => void })._renumberMontantes = () => {};
    return eng;
  }

  beforeEach(() => {
    localStorage.clear();
    seedRamalConAparato();
  });

  it('el montante nace enlazado al ramal (recibeDeIds + asocManual) y con su código en el inicio', () => {
    const eng = motor();
    // El extremo por donde SALE el flujo (la cola): el montante lo alimenta (codo 'sube').
    handleMontanteDown(eng, 0, 0);
    const mon = eng.bajantes.find((b) => b.tipo === 'montante');
    expect(mon).toBeDefined();
    expect(mon!.recibeDeIds).toContain('RAF1');
    expect((mon as { asocManual?: string[] }).asocManual).toContain('RAF1');
    const ramal = eng.ramales.find((r) => r.id === 'RAF1');
    expect(ramal?.ini).toBe(mon!.code);
  });

  it('el aparato del ramal NO se multiplica: el ramal no recibe la carga del montante', () => {
    const eng = motor();
    handleMontanteDown(eng, 0, 0);
    const mon = eng.bajantes.find((b) => b.tipo === 'montante')!;
    propagarAparatosPresion('af');
    const disk = JSON.parse(localStorage.getItem('civilflow_' + APARATOS_BY_TRAMO_KEY) || '{}');
    // El ramal conserva SOLO su aparato propio (nada de ciclo con el montante).
    expect(disk['af_RAF1_2']).toEqual({ lvm: 1 });
    // Y el grupo del montante (lo que baja al piso siguiente) = el aparato del ramal, UNA vez.
    const { agg } = collectSourceAgg({
      net: 'af',
      planId: '2',
      bajId: mon.id,
      liveBaj: mon as never,
      liveRamales: eng.ramales as never,
      counts: disk,
      hidro: {},
    });
    expect(agg).toEqual({ lvm: 1 });
  });

  it('un ramal que LLEGA al montante aporta sus aparatos al grupo (y no recibe su carga)', () => {
    // El ramal entra por su extremo final (r.fin = el código del montante): el montante
    // arrastra su carga y el ramal NO puede recibir la del montante (ciclo).
    const eng = motor();
    eng.ramales[0].ini = '';
    eng.ramales[0].fin = 'MAF1';
    eng.bajantes.push({
      id: 'MAF1',
      code: 'MAF1',
      net: 'af',
      tipo: 'montante',
      x: 100,
      y: 0,
      recibeDeIds: ['RAF1'],
      asocManual: ['RAF1'],
      dNominal: '1/2"',
    } as never);
    propagarAparatosPresion('af');
    const disk = JSON.parse(localStorage.getItem('civilflow_' + APARATOS_BY_TRAMO_KEY) || '{}');
    expect(disk['af_RAF1_2']).toEqual({ lvm: 1 });
    const { agg } = collectSourceAgg({
      net: 'af',
      planId: '2',
      bajId: 'MAF1',
      liveBaj: eng.bajantes.find((b) => b.id === 'MAF1') as never,
      liveRamales: eng.ramales as never,
      counts: disk,
      hidro: {},
    });
    expect(agg).toEqual({ lvm: 1 });
  });
});
