import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  esMismoPlan,
  filtrarTramosPorPlan,
  resolverArbolFuentes,
  resolverConectividadSanitaria,
  resolverDestino,
  resolverRedEfectiva,
  resolverTargetContable,
} from '../fixtureSourceTree.ts';
import type { Tramo } from '../../../context/tramosReducer.ts';
import type { SelectableTarget } from '../../fixturesStorage.ts';
import { resetStorage } from '../../../../../test/browserFixture.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import type { AparatoItem } from '../panelItems.ts';

function resolver(over: Partial<Parameters<typeof resolverArbolFuentes>[0]> = {}) {
  return resolverArbolFuentes({
    activeNet: 'af',
    selElement: null,
    planId: 'P1',
    tramosSan: [],
    plans: [],
    ...over,
  });
}

describe('resolverArbolFuentes — netId', () => {
  it('rejillas fuerza gas aunque la pestaña activa sea otra', () => {
    const r = resolver({ rejillasArea: true, activeNet: 'af' });
    expect(r.netId).toBe('gas');
    expect(r.isGas).toBe(true);
    expect(r.visible).toBe(true);
  });

  it('calentador anclado en AF cuanta en su red ac (o ac por defecto)', () => {
    const conRed = resolver({
      selElement: { id: 'CAL1', tipo: 'calentador', net: 'ac' } as SelectableTarget,
    });
    expect(conRed.netId).toBe('ac');
    const sinRed = resolver({
      selElement: { id: 'CAL1', tipo: 'calentador' } as SelectableTarget,
    });
    expect(sinRed.netId).toBe('ac');
  });

  it('sin rejillas ni calentador manda la red activa', () => {
    expect(resolver({ activeNet: 'san' }).netId).toBe('san');
    expect(resolver({ activeNet: 'rci' }).visible).toBe(false);
  });
});

describe('resolverArbolFuentes — piso y conectividad', () => {
  const tramos = [{ planId: 'P1' }, { planId: 'P2' }, {}] as unknown as Tramo[];

  it('tramosPiso conserva solo el piso actual (y los sin planId)', () => {
    const r = resolver({ tramosSan: tramos, planId: 'P1' });
    expect(r.tramosPiso.map((t) => t.planId)).toEqual(['P1', undefined]);
    expect(r.samePlan({ planId: 'P2' })).toBe(false);
    expect(r.samePlan({})).toBe(true);
  });

  it('sanConnectivity solo se arma en san/ll y solo con items', () => {
    expect(resolver({ activeNet: 'san', items: [] }).sanConnectivity).not.toBeNull();
    expect(resolver({ activeNet: 'll', items: [] }).sanConnectivity).not.toBeNull();
    expect(resolver({ activeNet: 'af', items: [] }).sanConnectivity).toBeNull();
    expect(resolver({ activeNet: 'gas', items: [] }).sanConnectivity).toBeNull();
    expect(resolver({ activeNet: 'san' }).sanConnectivity).toBeNull();
  });

  // La memoización entre renders vive en FixturesPanel (useMemo [tramosSan, planId]):
  // un pulso interno no vuelve a entrar aquí. A nivel función pura se fija que una
  // resolución compone UN solo filtrado y que la conectividad recibe ese resultado.
  it('una resolución filtra tramos una sola vez y alimenta la conectividad con ese filtrado', () => {
    const espia = vi.spyOn(tramos, 'filter');
    const r = resolver({ tramosSan: tramos, planId: 'P1', activeNet: 'san', items: [] });
    expect(espia).toHaveBeenCalledTimes(1);
    expect(r.tramosPiso.map((t) => t.planId)).toEqual(['P1', undefined]);
    expect(r.sanConnectivity).toEqual(
      resolverConectividadSanitaria({
        netId: 'san',
        tramosPiso: r.tramosPiso,
        plans: [],
        items: [],
      }),
    );
    espia.mockRestore();
  });

  it('filtrarTramosPorPlan conserva solo el piso actual: dos pisos con el mismo código y sin plan', () => {
    const mismoCodigo = [
      { id: 'BAN1', planId: 'P1' },
      { id: 'BAN1', planId: 'P2' },
      { id: 'BAN1' },
    ] as unknown as Tramo[];
    expect(filtrarTramosPorPlan(mismoCodigo, 'P1').map((t) => (t as { id: string }).id)).toEqual([
      'BAN1',
      'BAN1',
    ]);
    expect(filtrarTramosPorPlan(mismoCodigo, 'P1')[1].planId).toBeUndefined();
    expect(filtrarTramosPorPlan(mismoCodigo, 'P2')).toHaveLength(2);
    expect(filtrarTramosPorPlan(mismoCodigo, undefined)).toHaveLength(3);
    expect(esMismoPlan('P1', { planId: 'P1' })).toBe(true);
    expect(esMismoPlan('P1', { planId: 'P2' })).toBe(false);
    expect(esMismoPlan(undefined, { planId: 'P2' })).toBe(true);
    expect(esMismoPlan('P1', {})).toBe(true);
  });

  it('los helpers separados reproducen la resolución completa (red, destino y conectividad)', () => {
    const calentador = { id: 'CAL1', tipo: 'calentador', net: 'ac' } as SelectableTarget;
    const red = resolverRedEfectiva({
      activeNet: 'af',
      selElement: calentador,
      rejillasArea: false,
    });
    expect(red.netId).toBe('ac');
    expect(
      resolverRedEfectiva({ activeNet: 'af', selElement: null, rejillasArea: true }).netId,
    ).toBe('gas');

    const raf = { id: 'RAF1', tipo: 'ramal' } as SelectableTarget;
    expect(resolverTargetContable(raf)).toBe(raf);
    expect(resolverTargetContable({ id: 'CONT1', tipo: 'contador' } as SelectableTarget)).toEqual(
      expect.objectContaining({ id: 'CNT1', tipo: 'contador' }),
    );
    expect(resolverTargetContable({ id: 'X1', tipo: 'guia' } as SelectableTarget)).toBeNull();

    // destino: calentador vía resolver completo y contador/áreas vía helper directo
    expect(resolver({ selElement: calentador }).netId).toBe('ac');
    const destinoContador = resolverDestino({
      selElement: { id: 'CONT1', tipo: 'contador' } as SelectableTarget,
      netId: 'af',
      planId: 'P1',
    });
    expect(destinoContador.targetId).toBe('CNT1');
    expect(destinoContador.storageKey).toBe('af_CNT1_P1');
    const destinoSinPlan = resolverDestino({
      selElement: raf,
      netId: 'af',
      planId: undefined,
      nivelLbl: 'Piso 1',
    });
    expect(destinoSinPlan.storageKey).toBe('af_RAF1');
    expect(destinoSinPlan.targetLbl).toBe('RAF1-P1');

    // conectividad: solo san/ll con items, alimentada con el filtrado del piso
    const piso = filtrarTramosPorPlan(tramos, 'P1');
    expect(
      resolverConectividadSanitaria({ netId: 'san', tramosPiso: piso, plans: [], items: [] }),
    ).not.toBeNull();
    expect(resolverConectividadSanitaria({ netId: 'san', tramosPiso: piso, plans: [] })).toBeNull();
    expect(
      resolverConectividadSanitaria({ netId: 'af', tramosPiso: piso, plans: [], items: [] }),
    ).toBeNull();
  });
});

describe('resolverArbolFuentes — conectividad por piso con totales literales (H-02)', () => {
  // Base san (Sanitaria): lavamanos vale 2 UD (Unidades de Desague), como en sanUdFlow/sanOwnTotal.
  const itemsSan = [{ id: 'lv', nombre: 'Lavamanos', ud: 2 }] as unknown as AparatoItem[];
  const plan1 = { id: 1, nivel: 1, status: 'confirmed', nombre: 'P1' } as unknown as PlanItem;
  const plan2 = { id: 2, nivel: 2, status: 'confirmed', nombre: 'P2' } as unknown as PlanItem;

  // Mismo código RS1/T1RS1 en ambos pisos; _key con sufijo de plan y cargas distintas.
  // A mano (lv.ud = 2): piso 1 RS1 propia 1×2=2 + T1RS1 2×2=4 → total RS1-1 = 6;
  // piso 2 RS1 propia 3×2=6 + T1RS1 5×2=10 → total RS1-2 = 16. LIB1 (sin planId): 1×2 = 2.
  const tramoSan = (o: Record<string, unknown>) => ({ fixtures: {}, ...o }) as unknown as Tramo;
  const tramosRepresentativos: Tramo[] = [
    tramoSan({
      id: 'RS1',
      _key: 'RS1-1',
      tipo: 'ramal',
      planId: '1',
      piso: 1,
      label: 'RS1',
      fixtures: { lv: 1 },
    }),
    tramoSan({
      id: 'T1RS1',
      _key: 'T1RS1-1',
      tipo: 'tributario',
      planId: '1',
      piso: 1,
      label: 'T1RS1',
      fixtures: { lv: 2 },
    }),
    tramoSan({
      id: 'RS1',
      _key: 'RS1-2',
      tipo: 'ramal',
      planId: '2',
      piso: 2,
      label: 'RS1',
      fixtures: { lv: 3 },
    }),
    tramoSan({
      id: 'T1RS1',
      _key: 'T1RS1-2',
      tipo: 'tributario',
      planId: '2',
      piso: 2,
      label: 'T1RS1',
      fixtures: { lv: 5 },
    }),
    tramoSan({ id: 'LIB1', tipo: 'tributario', piso: 1, label: 'LIB1', fixtures: { lv: 1 } }),
  ];

  // Dibujo por piso para la geometría de buildSanConnectivity (patrón sanUdFlow/sanOwnTotal):
  // T1RS1 descarga en [50,0], sobre el cuerpo de RS1 [[0,0],[100,0]].
  const sembrarDibujo = (planId: number) =>
    (globalThis as unknown as { localStorage: Storage }).localStorage.setItem(
      `civilflow_trazos_${planId}`,
      JSON.stringify({
        ramales: [
          {
            id: 'RS1',
            net: 'san',
            tipo: 'ramal',
            padre: null,
            pts: [
              [0, 0],
              [100, 0],
            ],
            label: 'RS1',
          },
          {
            id: 'T1RS1',
            net: 'san',
            tipo: 'tributario',
            padre: 'RS1',
            pts: [
              [50, -40],
              [50, 0],
            ],
            label: 'T1RS1',
          },
        ],
        bajantes: [],
      }),
    );

  beforeEach(() => {
    resetStorage();
    sembrarDibujo(1);
    sembrarDibujo(2);
  });

  it('plan 1: solo claves del piso 1 y RS1-1 acumula su tributario (2 + 4 = 6)', () => {
    const r = resolver({
      activeNet: 'san',
      planId: '1',
      tramosSan: tramosRepresentativos,
      plans: [plan1],
      items: itemsSan,
    });
    expect(r.sanConnectivity?.componentTotalMap).toEqual({
      'RS1-1': 6,
      'T1RS1-1': 4,
      LIB1: 2,
    });
    expect(r.sanConnectivity?.componentTotalMap).not.toHaveProperty('RS1-2');
    expect(r.sanConnectivity?.componentTotalMap).not.toHaveProperty('T1RS1-2');
  });

  it('plan 2: simétrico, solo su total propio (6 + 10 = 16)', () => {
    const r = resolver({
      activeNet: 'san',
      planId: '2',
      tramosSan: tramosRepresentativos,
      plans: [plan2],
      items: itemsSan,
    });
    expect(r.sanConnectivity?.componentTotalMap).toEqual({
      'RS1-2': 16,
      'T1RS1-2': 10,
      LIB1: 2,
    });
    expect(r.sanConnectivity?.componentTotalMap).not.toHaveProperty('RS1-1');
    expect(r.sanConnectivity?.componentTotalMap).not.toHaveProperty('T1RS1-1');
  });

  it('tramo sin planId se conserva en ambos pisos con su propia de 2 UD', () => {
    const piso1 = resolver({
      activeNet: 'san',
      planId: '1',
      tramosSan: tramosRepresentativos,
      plans: [plan1],
      items: itemsSan,
    });
    const piso2 = resolver({
      activeNet: 'san',
      planId: '2',
      tramosSan: tramosRepresentativos,
      plans: [plan2],
      items: itemsSan,
    });
    expect(piso1.sanConnectivity?.componentTotalMap['LIB1']).toBe(2);
    expect(piso2.sanConnectivity?.componentTotalMap['LIB1']).toBe(2);
    expect(piso1.tramosPiso.map((t) => t.id)).toEqual(['RS1', 'T1RS1', 'LIB1']);
    expect(piso2.tramosPiso.map((t) => t.id)).toEqual(['RS1', 'T1RS1', 'LIB1']);
  });

  it('secundario: entregar todos los tramos (sin filtrar) da otro mapa literal', () => {
    const completo = resolverConectividadSanitaria({
      netId: 'san',
      tramosPiso: tramosRepresentativos,
      plans: [plan1, plan2],
      items: itemsSan,
    });
    expect(completo?.componentTotalMap).toEqual({
      'RS1-1': 6,
      'T1RS1-1': 4,
      'RS1-2': 16,
      'T1RS1-2': 10,
      LIB1: 2,
    });
    const filtrado = resolver({
      activeNet: 'san',
      planId: '1',
      tramosSan: tramosRepresentativos,
      plans: [plan1],
      items: itemsSan,
    });
    expect(completo?.componentTotalMap).not.toEqual(filtrado.sanConnectivity?.componentTotalMap);
  });
});

describe('resolverArbolFuentes — destino contable', () => {
  it('contador se normaliza a destino CNT1 con su storageKey', () => {
    const r = resolver({
      selElement: { id: 'CONT1', tipo: 'contador' } as SelectableTarget,
    });
    expect(r.target?.id).toBe('CNT1');
    expect(r.targetId).toBe('CNT1');
    expect(r.storageKey).toBe('af_CNT1_P1');
  });

  it('AR de rejillas es destino en gas; ramal contable conserva su referencia', () => {
    const ar = { id: 'AR1', tipo: 'ramal' } as SelectableTarget;
    const rAr = resolver({ selElement: ar, rejillasArea: true });
    expect(rAr.target).toBe(ar);
    expect(rAr.storageKey).toBe('gas_AR1_P1');

    const raf = { id: 'RAF1', tipo: 'ramal' } as SelectableTarget;
    const rRaf = resolver({ selElement: raf, nivelLbl: 'Piso 1' });
    expect(rRaf.target).toBe(raf);
    expect(rRaf.targetLbl).toBe('RAF1-P1');
    expect(rRaf.gasTargetKey).toBe('gas_RAF1_x');
  });

  it('sin destino contable las claves quedan null y la etiqueta vacía', () => {
    const r = resolver({ selElement: { id: 'X1', tipo: 'guia' } as SelectableTarget });
    expect(r.target).toBeNull();
    expect(r.targetId).toBeNull();
    expect(r.storageKey).toBeNull();
    expect(r.gasTargetKey).toBeNull();
    expect(r.targetLbl).toBe('');
  });

  it('gasTargetKey usa el planId del propio destino si lo trae', () => {
    const sel = { id: 'RS1', tipo: 'ramal', planId: 'P9' } as unknown as SelectableTarget;
    expect(resolver({ selElement: sel }).gasTargetKey).toBe('gas_RS1_P9');
  });
});

describe('resolverArbolFuentes — bajante san/ll', () => {
  it('bajante en ll es agregable san; en af no; montante siempre', () => {
    const baj = { id: 'BAN1', tipo: 'bajante' } as SelectableTarget;
    expect(resolver({ selElement: baj, activeNet: 'll' }).isBajanteSan).toBe(true);
    const enAf = resolver({ selElement: baj, activeNet: 'af' });
    expect(enAf.esBajSanOLl).toBe(true);
    expect(enAf.isBajanteSan).toBe(false);
    const mon = { id: 'MON1_ac', tipo: 'montante' } as SelectableTarget;
    expect(resolver({ selElement: mon, activeNet: 'af' }).isBajanteSan).toBe(true);
  });
});
