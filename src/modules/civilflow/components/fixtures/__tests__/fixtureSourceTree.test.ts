import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  esMismoPlan,
  filtrarTramosPorPlan,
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

describe('resolverRedEfectiva — netId', () => {
  it('rejillas fuerza gas aunque la pestaña activa sea otra', () => {
    const r = resolverRedEfectiva({ activeNet: 'af', selElement: null, rejillasArea: true });
    expect(r.netId).toBe('gas');
    expect(r.isGas).toBe(true);
    expect(r.visible).toBe(true);
  });

  it('calentador anclado en AF cuanta en su red ac (o ac por defecto)', () => {
    const conRed = resolverRedEfectiva({
      activeNet: 'af',
      selElement: { id: 'CAL1', tipo: 'calentador', net: 'ac' } as SelectableTarget,
    });
    expect(conRed.netId).toBe('ac');
    const sinRed = resolverRedEfectiva({
      activeNet: 'af',
      selElement: { id: 'CAL1', tipo: 'calentador' } as SelectableTarget,
    });
    expect(sinRed.netId).toBe('ac');
  });

  it('sin rejillas ni calentador manda la red activa', () => {
    expect(resolverRedEfectiva({ activeNet: 'san', selElement: null }).netId).toBe('san');
    expect(resolverRedEfectiva({ activeNet: 'rci', selElement: null }).visible).toBe(false);
  });
});

describe('filtrarTramosPorPlan y resolverConectividadSanitaria — piso y conectividad', () => {
  const tramos = [{ planId: 'P1' }, { planId: 'P2' }, {}] as unknown as Tramo[];

  it('tramosPiso conserva solo el piso actual (y los sin planId)', () => {
    const tramosPiso = filtrarTramosPorPlan(tramos, 'P1');
    expect(tramosPiso.map((t) => t.planId)).toEqual(['P1', undefined]);
    expect(esMismoPlan('P1', { planId: 'P2' })).toBe(false);
    expect(esMismoPlan('P1', {})).toBe(true);
  });

  it('sanConnectivity solo se arma en san/ll y solo con items', () => {
    const tramosPiso = filtrarTramosPorPlan([], 'P1');
    expect(
      resolverConectividadSanitaria({ netId: 'san', tramosPiso, plans: [], items: [] }),
    ).not.toBeNull();
    expect(
      resolverConectividadSanitaria({ netId: 'll', tramosPiso, plans: [], items: [] }),
    ).not.toBeNull();
    expect(
      resolverConectividadSanitaria({ netId: 'af', tramosPiso, plans: [], items: [] }),
    ).toBeNull();
    expect(
      resolverConectividadSanitaria({ netId: 'gas', tramosPiso, plans: [], items: [] }),
    ).toBeNull();
    expect(resolverConectividadSanitaria({ netId: 'san', tramosPiso, plans: [] })).toBeNull();
  });

  // La memoización entre renders vive en FixturesPanel (useMemo [tramosSan, planId]):
  // un pulso interno no vuelve a entrar aquí. A nivel función pura se fija que filtrar
  // una sola vez y pasar ese resultado alimenta la conectividad con ese filtrado.
  it('filtrar una sola vez alimenta la conectividad con ese filtrado', () => {
    const espia = vi.spyOn(tramos, 'filter');
    const tramosPiso = filtrarTramosPorPlan(tramos, 'P1');
    const sanConnectivity = resolverConectividadSanitaria({
      netId: 'san',
      tramosPiso,
      plans: [],
      items: [],
    });
    expect(espia).toHaveBeenCalledTimes(1);
    expect(tramosPiso.map((t) => t.planId)).toEqual(['P1', undefined]);
    expect(sanConnectivity).toEqual(
      resolverConectividadSanitaria({
        netId: 'san',
        tramosPiso,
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

    // destino: calentador vía resolverRedEfectiva y contador/áreas vía resolverDestino
    expect(resolverRedEfectiva({ activeNet: 'af', selElement: calentador }).netId).toBe('ac');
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

describe('conectividad por piso con totales literales (H-02) — filtrarTramosPorPlan + resolverConectividadSanitaria', () => {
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
    const tramosPiso1 = filtrarTramosPorPlan(tramosRepresentativos, '1');
    const sanConnectivity1 = resolverConectividadSanitaria({
      netId: 'san',
      tramosPiso: tramosPiso1,
      plans: [plan1],
      items: itemsSan,
    });
    expect(sanConnectivity1?.componentTotalMap).toEqual({
      'RS1-1': 6,
      'T1RS1-1': 4,
      LIB1: 2,
    });
    expect(sanConnectivity1?.componentTotalMap).not.toHaveProperty('RS1-2');
    expect(sanConnectivity1?.componentTotalMap).not.toHaveProperty('T1RS1-2');
  });

  it('plan 2: simétrico, solo su total propio (6 + 10 = 16)', () => {
    const tramosPiso2 = filtrarTramosPorPlan(tramosRepresentativos, '2');
    const sanConnectivity2 = resolverConectividadSanitaria({
      netId: 'san',
      tramosPiso: tramosPiso2,
      plans: [plan2],
      items: itemsSan,
    });
    expect(sanConnectivity2?.componentTotalMap).toEqual({
      'RS1-2': 16,
      'T1RS1-2': 10,
      LIB1: 2,
    });
    expect(sanConnectivity2?.componentTotalMap).not.toHaveProperty('RS1-1');
    expect(sanConnectivity2?.componentTotalMap).not.toHaveProperty('T1RS1-1');
  });

  it('tramo sin planId se conserva en ambos pisos con su propia de 2 UD', () => {
    const tramosPiso1 = filtrarTramosPorPlan(tramosRepresentativos, '1');
    const sanConnectivity1 = resolverConectividadSanitaria({
      netId: 'san',
      tramosPiso: tramosPiso1,
      plans: [plan1],
      items: itemsSan,
    });
    const tramosPiso2 = filtrarTramosPorPlan(tramosRepresentativos, '2');
    const sanConnectivity2 = resolverConectividadSanitaria({
      netId: 'san',
      tramosPiso: tramosPiso2,
      plans: [plan2],
      items: itemsSan,
    });
    expect(sanConnectivity1?.componentTotalMap['LIB1']).toBe(2);
    expect(sanConnectivity2?.componentTotalMap['LIB1']).toBe(2);
    expect(tramosPiso1.map((t) => t.id)).toEqual(['RS1', 'T1RS1', 'LIB1']);
    expect(tramosPiso2.map((t) => t.id)).toEqual(['RS1', 'T1RS1', 'LIB1']);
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
    const filtrado = resolverConectividadSanitaria({
      netId: 'san',
      tramosPiso: filtrarTramosPorPlan(tramosRepresentativos, '1'),
      plans: [plan1],
      items: itemsSan,
    });
    expect(completo?.componentTotalMap).not.toEqual(filtrado?.componentTotalMap);
  });
});

describe('resolverDestino — destino contable', () => {
  it('contador se normaliza a destino CNT1 con su storageKey', () => {
    const selContador = { id: 'CONT1', tipo: 'contador' } as SelectableTarget;
    const red = resolverRedEfectiva({ activeNet: 'af', selElement: selContador });
    const destino = resolverDestino({ selElement: selContador, netId: red.netId, planId: 'P1' });
    expect(destino.target?.id).toBe('CNT1');
    expect(destino.targetId).toBe('CNT1');
    expect(destino.storageKey).toBe('af_CNT1_P1');
  });

  it('AR de rejillas es destino en gas; ramal contable conserva su referencia', () => {
    const ar = { id: 'AR1', tipo: 'ramal' } as SelectableTarget;
    const redAr = resolverRedEfectiva({ activeNet: 'af', selElement: ar, rejillasArea: true });
    const destinoAr = resolverDestino({
      selElement: ar,
      rejillasArea: true,
      netId: redAr.netId,
      planId: 'P1',
    });
    expect(destinoAr.target).toBe(ar);
    expect(destinoAr.storageKey).toBe('gas_AR1_P1');

    const raf = { id: 'RAF1', tipo: 'ramal' } as SelectableTarget;
    const redRaf = resolverRedEfectiva({ activeNet: 'af', selElement: raf });
    const destinoRaf = resolverDestino({
      selElement: raf,
      netId: redRaf.netId,
      planId: 'P1',
      nivelLbl: 'Piso 1',
    });
    expect(destinoRaf.target).toBe(raf);
    expect(destinoRaf.targetLbl).toBe('RAF1-P1');
    expect(destinoRaf.gasTargetKey).toBe('gas_RAF1_x');
  });

  it('sin destino contable las claves quedan null y la etiqueta vacía', () => {
    const destino = resolverDestino({
      selElement: { id: 'X1', tipo: 'guia' } as SelectableTarget,
      netId: 'af',
      planId: 'P1',
    });
    expect(destino.target).toBeNull();
    expect(destino.targetId).toBeNull();
    expect(destino.storageKey).toBeNull();
    expect(destino.gasTargetKey).toBeNull();
    expect(destino.targetLbl).toBe('');
  });

  it('gasTargetKey usa el planId del propio destino si lo trae', () => {
    const sel = { id: 'RS1', tipo: 'ramal', planId: 'P9' } as unknown as SelectableTarget;
    const destino = resolverDestino({ selElement: sel, netId: 'af', planId: 'P1' });
    expect(destino.gasTargetKey).toBe('gas_RS1_P9');
  });
});

describe('resolverRedEfectiva — bajante san/ll', () => {
  it('bajante en ll es agregable san; en af no; montante siempre', () => {
    const baj = { id: 'BAN1', tipo: 'bajante' } as SelectableTarget;
    expect(resolverRedEfectiva({ selElement: baj, activeNet: 'll' }).isBajanteSan).toBe(true);
    const enAf = resolverRedEfectiva({ selElement: baj, activeNet: 'af' });
    expect(enAf.esBajSanOLl).toBe(true);
    expect(enAf.isBajanteSan).toBe(false);
    const mon = { id: 'MON1_ac', tipo: 'montante' } as SelectableTarget;
    expect(resolverRedEfectiva({ selElement: mon, activeNet: 'af' }).isBajanteSan).toBe(true);
  });
});
