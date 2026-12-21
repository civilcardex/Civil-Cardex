import { describe, it, expect, beforeEach } from 'vitest';
import { computeWaterNetworkRows, computeHeaterNetworkTotal } from '../waterRows/index.ts';
import { buildAdjacency } from '../waterRows/connectivity.ts';
import { resolvePressures } from '../waterRows/pressures.ts';
import { HEATER_LOSS_FACTOR } from '../waterRowsShared.ts';
import type { Tramo } from '../../context/tramosReducer.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { ApsItem } from '../../context/ApparatusContext.tsx';

/**
 * Caracterización del snapshot de filas de diseño af (Agua Fria)/ac (Agua Caliente) que usan las
 * memorias (computeWaterNetworkRows): UC (Unidades de Consumo)/Q (Caudal) Hunter (metodo de
 * probabilidad de uso simultaneo), grafo de conectividad leído de los planos y presiones por
 * Hazen-Williams. Los valores fijan el contrato del cálculo, incluida la conversión
 * de la pérdida de acometida de metros por kilómetro a metros.
 * Ej: RS1 con 2 lavamanos (1 UC) y Q=0.116 L/s → diámetro estimado √Q ≈ 0.34.
 */

beforeEach(() => {
  localStorage.clear();
});

const DIAMS = [
  { pulg: 0.75, nominal: '3/4" RDE 11', dInt: 21 },
  { pulg: 1.25, nominal: '1 1/4" RDE 10', dInt: 35.05 },
  { pulg: 2, nominal: '2" RDE 10', dInt: 51.42 },
];
const lookup = (pulg: number) => DIAMS.find((d) => Math.abs(d.pulg - pulg) < 0.01)?.dInt ?? 0;
const plan = (id: number, nivel: number): PlanItem =>
  ({ id, file: null, name: `P${id}`, nivel, scale: 1, status: 'ok' }) as unknown as PlanItem;
const tramo = (over: Partial<Tramo> & { id: string }): Tramo =>
  ({ piso: 1, fixtures: {}, accesorios: {}, ...over }) as Tramo;

describe('Red de agua · conectividad y presión', () => {
  it('mantiene el caudal, diámetro y presión históricos en las seis jurisdicciones', () => {
    for (const red of ['af', 'ac'] as const) {
      const filas = (pais?: string) =>
        computeWaterNetworkRows(
          red,
          [
            tramo({
              id: 'R1',
              _key: 'R1',
              ini: 'LVM',
              fin: '',
              fixtures: { lvm: 480 },
              diamDisPulg: 2,
              totalL: 8,
              material: 'PVC-S',
            }),
          ],
          [],
          [],
          '20',
          DIAMS,
          lookup,
          pais,
        );
      const historico = filas();
      expect(historico[0].Qprob).toBe(4.522);
      for (const pais of ['CO', 'PE', 'BO', 'CL', 'EC', 'AR']) {
        expect(filas(pais)).toEqual(historico);
      }
    }
  });
  it('poda el ciclo de una unión simple de tres ramales y conserva la conexión entre ellos', () => {
    // Cada inicio toca otro ramal dentro de la misma unión de 2 px.
    const ramales = [
      {
        id: 'RAF1',
        net: 'af',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [0, 1],
          [-30, 30],
        ],
      },
      {
        id: 'RAF2',
        net: 'af',
        tipo: 'ramal',
        pts: [
          [1, 0],
          [0, 0],
          [-30, -30],
        ],
      },
      {
        id: 'RAF3',
        net: 'af',
        tipo: 'ramal',
        pts: [
          [0, 1],
          [1, 0],
          [30, -30],
        ],
      },
    ];
    localStorage.setItem('civilflow_trazos_1', JSON.stringify({ ramales, bajantes: [] }));
    const tramos = ramales.map(({ id }) => tramo({ id, _key: `${id}-1` }));

    const { adj } = buildAdjacency('af', tramos, [plan(1, 1)]);

    expect(Object.keys(adj).sort()).toEqual(['RAF1-1', 'RAF2-1', 'RAF3-1']);
    expect(
      Object.values(adj)
        .map((vecinos) => vecinos.size)
        .sort(),
    ).toEqual([1, 1, 2]);
  });

  it('usa la presión final editada como presión inicial del tramo siguiente', () => {
    const tuberia = { diamDisPulg: 0.75, totalL: 8, material: 'PVC-S' };
    const padre = tramo({ ...tuberia, id: 'RAF1', _key: 'RAF1' });
    const hijo = tramo({ ...tuberia, id: 'RAF2', _key: 'RAF2' });

    const presiones = resolvePressures({
      tramosOrden: [hijo, padre],
      tr2: null,
      qpropMap: { RAF1: 0.116, RAF2: 0.116 },
      Qaco: 0,
      diamOpts: DIAMS,
      lookupFn: lookup,
      tramoParentOf: { RAF2: 'RAF1' },
      pressureRootKey: 'RAF1',
      networkType: 'af',
      f1Pfin: 20,
      afHeaterPfin: null,
      pRed: 20,
      presFinEdit: new Map([['RAF1', 12.5]]),
    });

    expect(presiones.RAF1).toEqual({ Pin: 20, Pfin: 12.5 });
    expect(presiones.RAF2.Pin).toBe(12.5);
    expect(presiones.RAF2.Pfin).toBeCloseTo(12.44, 2);
  });
});

describe('computeWaterNetworkRows · caracterización', () => {
  it('red af sin planos: UC propia/Hunter por tramo aislado y presión por pmax del aparato', () => {
    const rs1 = tramo({
      id: 'RS1',
      _key: 'RS1',
      ini: 'LVM',
      fin: '',
      fixtures: { lvm: 2 },
      diamDisPulg: 0.75,
      totalL: 8,
      material: 'PVC-S',
    });
    const rs2 = tramo({
      id: 'RS2',
      _key: 'RS2',
      ini: 'INO',
      fin: '',
      fixtures: { san: 1 },
      diamDisPulg: 1.25,
      totalL: 12,
      material: 'PVC-S',
    });
    const rows = computeWaterNetworkRows('af', [rs1, rs2], [], [], '20', DIAMS, lookup);
    expect(rows).toHaveLength(2);
    // UC propia = parcial (sin heredados): 2 lavamanos × 0.5 = 1; 1 inodoro × 2.2 = 2.2.
    // Carga propagada: udTotal === udPropia, sin acumular subárbol.
    expect(rows[0]).toMatchObject({ id: 'RS1', udPropia: 1, udTotal: 1, Qprob: 0.116 });
    expect(rows[1]).toMatchObject({ id: 'RS2', udPropia: 2.2, udTotal: 2.2, Qprob: 0.2 });
    // Diámetro estimado = √Q redondeado a 2 decimales.
    expect(rows[0].diamEst).toBe(0.34);
    expect(rows[1].diamEst).toBe(0.45);
    // Sin raíz: Pin cae al pmax del aparato del ini (LVM 5.63, INO 14.1).
    expect(rows[0]).toMatchObject({ Pin: 5.63, diamDis: '3/4" RDE 11', dInt: 21, cHW: 150 });
    expect(rows[1]).toMatchObject({ Pin: 14.1, diamDis: '1 1/4" RDE 10', dInt: 35.05 });
    // Velocidad y pérdida Hazen-Williams congeladas (V = 4Q/(πD²) en m/s ×1000? — valores vigentes).
    expect(rows[0].Vmms).toBe(334.9);
    expect(rows[0].Lt).toBe(8);
    expect(rows[0].hfPct).toBe(7.62);
    expect(rows[0].hfM).toBe(0.06);
    expect(rows[0].Pfin).toBe(5.57);
    expect(rows[1].Vmms).toBe(207.3);
    expect(rows[1].hfPct).toBe(1.72);
    expect(rows[1].hfM).toBe(0.02);
    expect(rows[1].Pfin).toBe(14.08);
  });

  it('usa la UC editada del proyecto (aps) en la carga y el caudal', () => {
    const rs1 = tramo({
      id: 'RS1',
      _key: 'RS1',
      ini: 'LVM',
      fin: '',
      fixtures: { lvm: 2 },
      diamDisPulg: 0.75,
      totalL: 8,
      material: 'PVC-S',
    });
    const sin = computeWaterNetworkRows('af', [rs1], [], [], '20', DIAMS, lookup);
    const aps = [{ id: 'lvm', ucaf: 2, ucac: 0.5 }] as unknown as ApsItem[];
    const con = computeWaterNetworkRows('af', [rs1], [], [], '20', DIAMS, lookup, undefined, aps);
    expect(sin[0]).toMatchObject({ udPropia: 1, Qprob: 0.116 });
    expect(con[0].udPropia).toBe(4);
    expect(con[0].Qprob).toBeGreaterThan(sin[0].Qprob);
  });

  it('un override de 0 UC deja el tramo sin carga', () => {
    const rs1 = tramo({
      id: 'RS1',
      _key: 'RS1',
      ini: 'LVM',
      fin: '',
      fixtures: { lvm: 2 },
      diamDisPulg: 0.75,
      totalL: 8,
      material: 'PVC-S',
    });
    const aps = [{ id: 'lvm', ucaf: 0, ucac: 0 }] as unknown as ApsItem[];
    const rows = computeWaterNetworkRows('af', [rs1], [], [], '20', DIAMS, lookup, undefined, aps);
    expect(rows[0]).toMatchObject({ udPropia: 0, Qprob: 0 });
  });

  it('af con plan doc: bajante M1 alimenta RS1 — raíz por grado y presión padre→hijo encadenada', () => {
    const m1 = tramo({
      id: 'M1',
      _key: 'M1-1',
      ini: 'M1',
      fin: 'LVM',
      fixtures: { lvm: 4 },
      diamDisPulg: 1.25,
      totalL: 12,
      material: 'PVC-S',
    });
    const rs1 = tramo({
      id: 'RS1',
      _key: 'RS1-1',
      ini: 'M1',
      fin: 'LVM',
      fixtures: { lvm: 2 },
      diamDisPulg: 0.75,
      totalL: 8,
      material: 'PVC-S',
    });
    // Doc del plano 1: el ramal RS1 nace en el bajante M1 (extremo a <2 px de la caja).
    localStorage.setItem(
      'civilflow_trazos_1',
      JSON.stringify({
        ramales: [
          {
            id: 'RS1',
            net: 'af',
            tipo: 'ramal',
            pts: [
              [100, 100],
              [200, 200],
            ],
          },
        ],
        bajantes: [{ id: 'M1', net: 'af', tipo: 'bajante', x: 100, y: 100 }],
      }),
    );
    const rows = computeWaterNetworkRows('af', [m1, rs1], [], [plan(1, 1)], '20', DIAMS, lookup);
    expect(rows).toHaveLength(2);
    // Orden piso desc + etiqueta: M1 antes que RS1.
    expect(rows.map((r) => r.id)).toEqual(['M1', 'RS1']);
    // udTotal = carga de la clave (ya propagada), NO suma del subárbol: M1 no arrastra las 1 UC de RS1.
    expect(rows[0]).toMatchObject({ id: 'M1', udPropia: 2, udTotal: 2 });
    expect(rows[1]).toMatchObject({ id: 'RS1', udPropia: 1, udTotal: 1 });
    // Raíz por grado (sin CALENT ni isAC2 en af): el primer tramo de mayor grado — M1.
    // M1 entra con 20 − redondeo(2.6 m/km × 10.47 m / 1000) = 19.97 m; RS1 hereda su salida.
    expect(rows[1].Pin).toBe(rows[0].Pfin);
    expect(rows[0].Pin).toBe(19.97);
    expect(rows[0].Pfin).toBe(19.95);
    expect(rows[1].Pfin).toBeCloseTo(19.89, 2);
  });

  it('ac con calentador: raíz CALENT toma pFin×0.9 del tramo af fuente; heater total = tabla', () => {
    const calent = tramo({
      id: 'CALENT1',
      _key: 'CALENT1',
      ini: 'CALENT1',
      fin: 'M1',
      fixtures: { lvm: 4 },
      diamDisPulg: 1.25,
      totalL: 3,
      material: 'PVC-S',
    });
    const m1 = tramo({
      id: 'M1',
      _key: 'M1',
      ini: 'M1',
      fin: 'LVM',
      fixtures: { lvm: 2 },
      diamDisPulg: 0.75,
      totalL: 5,
      material: 'PVC-S',
    });
    // Demanda UC de la red ac tras el calentador = misma heurística de raíz que la tabla:
    // 4 lavamanos × 0.5 uc_ac = 2 → Q legado 0.187 L/s (sin descarga identificada).
    expect(computeHeaterNetworkTotal([calent, m1], [])).toEqual({ udTotal: 2, qProb: 0.187 });
    // El calentador "come" presión: la raíz ac entra con pFin del tramo af que lo alimenta × 0.9.
    const afFuente = tramo({
      id: 'AF-CALENT',
      _key: 'AF-CALENT',
      ini: 'AF1',
      fin: 'CALENT1',
      pFin: 18,
      fixtures: {},
    });
    const rows = computeWaterNetworkRows('ac', [calent, m1], [afFuente], [], '20', DIAMS, lookup);
    const rowCalent = rows.find((r) => r.id === 'CALENT1');
    const rowM1 = rows.find((r) => r.id === 'M1');
    expect(rowCalent!.Pin).toBe(18 * HEATER_LOSS_FACTOR);
    // M1 aislado (sin planos que lo conecten): ini 'M1' no es aparato → pRed 20.
    expect(rowM1!.Pin).toBe(20);
    expect(rowCalent!.udTotal).toBe(2);
    expect(rowM1!.udTotal).toBe(1);
  });

  it('af con acometida real: AC-02 toma Qaco del mapa Hunter y la raíz entra por Pfin de la fila 1', () => {
    const ac1 = tramo({
      id: 'AC-01',
      _key: 'AC-01',
      ini: 'RP',
      fin: 'CNT1',
      fixtures: {},
      diamDisPulg: 0.75,
      totalL: 8,
      material: 'PVC-S',
    });
    const ac2 = tramo({
      id: 'AC-02',
      _key: 'AC-02',
      ini: 'CNT1',
      fin: 'M1',
      fixtures: { lvm: 6 },
      diamDisPulg: 1.25,
      totalL: 9,
      material: 'PVC-S',
    });
    const rows = computeWaterNetworkRows('af', [ac1, ac2], [], [], '20', DIAMS, lookup);
    // AC-01 es el lado frío (RP): sin fila propia; AC-02 (CNT) es la raíz por la heurística isAC2.
    expect(rows.map((r) => r.id)).toEqual(['AC-02']);
    // Qaco = hunterQ(UC de AC-02 = 6×0.5 = 3, 2 descargas) = 0.248 — NO la fórmula del ucTotal.
    expect(rows[0].Qprob).toBe(0.248);
    expect(rows[0].diamEst).toBe(0.5);
    // Los 8 m de la primera fila pierden 0.02 m; esa presión alimenta a la raíz.
    expect(rows[0].Pin).toBe(19.98);
    expect(rows[0].Pfin).toBe(19.96);
    expect(rows[0].Vmms).toBe(257);
  });

  it('PE: el inodoro de tanque migra a la tabla nacional; ctrl desconocido conserva el legado', () => {
    const inodoro = tramo({
      id: 'RS1',
      _key: 'RS1',
      ini: 'INO',
      fin: '',
      fixtures: { san: 2 },
      diamDisPulg: 0.75,
      totalL: 8,
      material: 'PVC-S',
    });
    const aps = [{ id: 'san', ucaf: 6, ucac: 0, ctrl: 'Tanque' }] as unknown as ApsItem[];
    const pe = computeWaterNetworkRows('af', [inodoro], [], [], '20', DIAMS, lookup, 'PE', aps);
    // 2 inodoros × 6 UC = 12 UG → Anexo 3 de IS.010 (columna tanque) = 0.38 L/s.
    expect(pe[0].udTotal).toBe(12);
    expect(pe[0].Qprob).toBe(0.38);
    // Lavamanos con ctrl 'Llave' (descarga desconocida): no hay columna y el Q sigue histórico.
    const lavamanos = tramo({
      id: 'RS2',
      _key: 'RS2',
      ini: 'LVM',
      fin: '',
      fixtures: { lvm: 4 },
      diamDisPulg: 0.75,
      totalL: 8,
      material: 'PVC-S',
    });
    const sinCtrl = computeWaterNetworkRows('af', [lavamanos], [], [], '20', DIAMS, lookup, 'PE');
    const sinPais = computeWaterNetworkRows('af', [lavamanos], [], [], '20', DIAMS, lookup);
    expect(sinCtrl[0].Qprob).toBe(sinPais[0].Qprob);
  });
});
