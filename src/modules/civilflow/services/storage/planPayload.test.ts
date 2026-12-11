import { describe, expect, it } from 'vitest';
import { prepararPayloadPlano } from './planPayload.ts';
import { bajanteToRow } from './planRowMappers.ts';
import type { PlanoBajante } from '../../lib/PlanoEngine/PlanoState.ts';

// M-04 (auditoría 2026-12-11): la preparación del payload se prueba SIN sesión, cola ni
// Supabase, con los mapas de conteos inyectados. Contrato: adjunta conteos por ramal,
// crea el stub del calentador, deduplica y arma el header.

const ramal = (id: string, net: string, extra: Record<string, unknown> = {}) => ({
  id,
  net,
  tipo: 'ramal',
  padre: null,
  pts: [
    [0, 0],
    [10, 0],
  ],
  totalL: 10,
  label: id,
  ini: '',
  fin: '',
  piso: '1',
  dz: '',
  uc: 0,
  labelX: 0,
  labelY: 0,
  labelAngle: 0,
  material: '',
  diametro: '',
  pendiente: 0,
  ...extra,
});

describe('prepararPayloadPlano', () => {
  it('adjunta aparatos/hidro/gas por clave compuesta y deduplica ramales por id', () => {
    const doc = {
      ramales: [ramal('RS1', 'san'), ramal('RS1', 'san'), ramal('RAF1', 'af')],
      bajantes: [],
      ts: 1234,
    };
    const { payload, ts } = prepararPayloadPlano('101', doc, 'proy-1', 'user-1', {
      aparatosMap: { san_RS1_101: { lav: 2 } },
      hidroMap: { af_RAF1_101: { accesorios: { llave: 1 }, Lh: 3 } },
      gasMap: {},
    });
    expect(ts).toBe(1234);
    expect(payload.ramales).toHaveLength(2); // el duplicado RS1 se descarta
    const rs1 = payload.ramales.find((r) => r.client_id === 'RS1')!;
    expect(rs1.fixtures).toEqual({ lav: 2 });
    const raf1 = payload.ramales.find((r) => r.client_id === 'RAF1')!;
    expect(raf1.hydro_accesorios).toBeDefined();
    expect(payload.header.proyecto_id).toBe('proy-1');
    expect(payload.header.activeNet).toBe('af'); // default
    expect(payload.header.scaleM).toBe(0.5); // default
  });

  it('crea el stub sintético del calentador con sus aparatos, sin ramal real', () => {
    const doc = {
      ramales: [],
      bajantes: [
        { id: 'CAL1', tipo: 'calentador', code: 'CAL1', net: 'ac', x: 0, y: 0, piso: '2' },
      ],
    };
    const { payload } = prepararPayloadPlano('202', doc, 'proy-1', 'user-1', {
      aparatosMap: { ac_CAL1_202: { ducha: 1 } },
      hidroMap: {},
      gasMap: {},
    });
    const stub = payload.ramales.find((r) => r.client_id === 'AC-01-CAL1')!;
    expect(stub).toBeTruthy();
    expect(stub.fixtures).toEqual({ ducha: 1 });
    expect(stub.tipo).toBe('ramal');
  });

  it('un payload sin contenido no inventa ramales ni colecciones', () => {
    const { payload } = prepararPayloadPlano('303', null, 'proy-1', 'user-1', {
      aparatosMap: {},
      hidroMap: {},
      gasMap: {},
    });
    expect(payload.ramales).toEqual([]);
    expect(payload.bajantes).toEqual([]);
    expect(payload.areas).toEqual([]);
    expect(payload.fantasmas_entrepisos).toEqual([]);
  });
});

// H-06/H-11: los accesorios por variante compartían columna con otra variante, pero el
// lector solo aceptaba la suya — el valor editado en la UI se serializaba como null.
const bajanteBase = (extra: Record<string, unknown>) =>
  ({
    id: 'X1',
    net: 'gas',
    code: 'X1',
    x: 0,
    y: 0,
    pisoBase: '1',
    pisoCima: '1',
    nptBase: 0,
    nptCima: 0,
    hVert: 0,
    dNominal: '',
    ucAcum: 0,
    ucExtra: 0,
    area_m2: 0,
    desplazamientos: {},
    lblOffX: 0,
    lblOffY: 0,
    labelAngle: 0,
    labelX: 0,
    labelY: 0,
    descargaEnId: null,
    recibeDeIds: [],
    alimentaIds: [],
    ...extra,
  }) as unknown as PlanoBajante;

describe('bajanteToRow — campos por variante (H-06/H-11)', () => {
  it('el calentador conserva su conexión (aco_diam) en la fila', () => {
    const row = bajanteToRow(
      101,
      'user-1',
      bajanteBase({ tipo: 'calentador', acoDiam: '1/2"', capacidad: 'cal-1' }),
    );
    expect(row.aco_diam).toBe('1/2"');
    expect(row.capacidad).toBe('cal-1');
    expect(row.baj_r).toBeNull(); // la conexión no se cuela al llenado
  });

  it('el montante conserva su llenado (baj_r) en la fila', () => {
    const row = bajanteToRow(101, 'user-1', bajanteBase({ tipo: 'montante', bajR: 0.25 }));
    expect(row.baj_r).toBe(0.25);
    expect(row.aco_diam).toBeNull();
  });

  it('contador y bajante conservan sus valores (sin regresión)', () => {
    const cont = bajanteToRow(101, 'user-1', bajanteBase({ tipo: 'contador', acoDiam: '3/4"' }));
    expect(cont.aco_diam).toBe('3/4"');
    const baj = bajanteToRow(101, 'user-1', bajanteBase({ tipo: 'bajante', bajR: 7 / 24 }));
    expect(baj.baj_r).toBe(7 / 24);
  });
});
