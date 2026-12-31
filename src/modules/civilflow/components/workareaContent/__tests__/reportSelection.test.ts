import { describe, expect, it } from 'vitest';
import {
  agruparTablasEp,
  calcularRedesOcultasExport,
  construirTablaNormativa,
  opcionesRedesMemoria,
  opcionesRedesPdf,
  seleccionarTablasMemoria,
  tablasDeMemoria,
  tablasMemoriaConRed,
  type TablasMemoria,
} from '../reportSelection.ts';
import type { MemoriaTable } from '../../../utils/exportReportFinal.ts';
import type { ChequeoNormativo } from '../../../lib/normative/evaluate.ts';

// Caracterización de la selección que vivía inline en InfTab: el mismo selector
// «Redes a descargar» gobierna planos PDF y memorias; las redes no activas nunca entran.

const tabla = (title: string): MemoriaTable => ({ title, headers: [], rows: [] });

describe('opcionesRedesPdf', () => {
  it('ofrece todas las activas, incluidos equipos (ep/bom), en el orden del catálogo', () => {
    const activas = new Set(['san', 'af', 'ep', 'bom', 'rci']);
    expect(opcionesRedesPdf(activas)).toEqual(['san', 'af', 'ep', 'bom', 'rci']);
  });

  it('una subred solo se ofrece con su padre activo', () => {
    expect(opcionesRedesPdf(new Set(['af', 'vent']))).toEqual(['af']);
    expect(opcionesRedesPdf(new Set(['san', 'vent', 'll', 'recolectora', 'rejillas']))).toEqual([
      'san',
      'vent',
      'll',
      'recolectora',
    ]);
  });
});

describe('opcionesRedesMemoria', () => {
  it('incluye los equipos (ep/bom) solo cuando tienen tablas y respeta el orden del catálogo', () => {
    expect(opcionesRedesMemoria(['san', 'll', 'rci'], ['san', 'll', 'ep', 'bom'])).toEqual([
      'san',
      'll',
      'ep',
      'bom',
      'rci',
    ]);
    expect(opcionesRedesMemoria(['san', 'recolectora'], ['san'])).toEqual(['san', 'recolectora']);
    expect(opcionesRedesMemoria(['san'], [])).toEqual(['san']);
  });
});

describe('agruparTablasEp', () => {
  it('reparte las tablas EPC por categorías en el orden de la memoria', () => {
    const t = (titulo: string) => ({ id: `ep|${titulo}`, titulo });
    const grupos = agruparTablasEp([
      t('Memoria EPC · Datos generales'),
      t('Memoria EPC · Simbología'),
      t('1. Parámetros de diseño a garantizar'),
      t('2. Datos de entrada'),
      t('3. Configuración sugerida del equipo'),
      t('4. Caudal de diseño'),
      t('5. Presión en la descarga y ajustes del variador (sugeridos)'),
      t('6. Altura manométrica (HMT) sugerida'),
      t('7. Potencia por bomba sugerida'),
      t('8. Tanque hidroneumático sugerido (equipo con variador)'),
      t('9. Diámetros sugeridos de las tuberías del equipo'),
      t('9.1 Diámetros sugeridos · material y presión admisible'),
      t('10. Cisterna · usos y consumo'),
      t('11. Equipo sugerido (referencial)'),
      t('12. Recomendaciones para la red'),
    ]);
    expect(grupos.map((g) => [g.titulo, g.tablas.length])).toEqual([
      ['Generalidades', 2],
      ['Entrada y configuración', 3],
      ['Cálculo hidráulico', 5],
      ['Diámetros', 2],
      ['Cisterna', 1],
      ['Equipo sugerido y recomendaciones', 2],
    ]);
  });
});

describe('calcularRedesOcultasExport', () => {
  it('une las desmarcadas con las del catálogo no activas', () => {
    const ocultas = calcularRedesOcultasExport(new Set(['af']), new Set(['san', 'af']));
    expect(ocultas.has('af')).toBe(true); // desmarcada
    expect(ocultas.has('san')).toBe(false); // activa y marcada
    expect(ocultas.has('vent')).toBe(true); // del catálogo, no activa
    expect(ocultas.has('aco')).toBe(false); // fuera de REDES: nunca oculta por esta vía
  });
});

describe('seleccionarTablasMemoria', () => {
  const base = {
    san: [tabla('san1'), null, tabla('san2')],
    ll: [tabla('ll1')],
    af: [tabla('af1')],
    aco: [tabla('aco1')],
    ac: [null, tabla('ac1')],
    gas: [tabla('gas1')],
    bom: [tabla('bom1')],
    ep: [tabla('ep1')],
    rci: [tabla('rci1')],
    normativa: tabla('normativa'),
  };

  it('etiqueta por red, descarta nulas y conserva el orden de grupos (normativa fuera de la memoria)', () => {
    const out = seleccionarTablasMemoria({ ...base, ocultas: new Set() });
    expect(out.map((t) => t.title)).toEqual([
      'san1',
      'san2',
      'll1',
      'af1',
      'aco1',
      'ac1',
      'gas1',
      'bom1',
      'ep1',
      'rci1',
    ]);
    expect(out.map((t) => t.red)).toEqual([
      'san',
      'san',
      'll',
      'af',
      'aco',
      'ac',
      'gas',
      'bom',
      'ep',
      'rci',
    ]);
  });

  it('las ocultas salen; aco queda (no está en el catálogo de redes) y la normativa ya no entra', () => {
    const ocultas = calcularRedesOcultasExport(
      new Set(['bom']),
      new Set(['san', 'll', 'af', 'ac', 'gas']),
    );
    const out = seleccionarTablasMemoria({ ...base, ocultas });
    expect(out.map((t) => t.title)).toEqual(['san1', 'san2', 'll1', 'af1', 'aco1', 'ac1', 'gas1']);
  });
});

describe('construirTablaNormativa', () => {
  const chequeo = (extra: Partial<ChequeoNormativo>): ChequeoNormativo => ({
    reglaId: 'XX-1:RAF1',
    estado: 'CUMPLE',
    valor: 1.2,
    limite: 2,
    unidad: 'm/s',
    cita: 'NTC 1500',
    url: 'https://ejemplo.co',
    tabla: '',
    ubicacion: '',
    faltan: [],
    ...extra,
  });

  it('arma título, cabeceras y una fila por chequeo con su estado', () => {
    const t = construirTablaNormativa([chequeo({})]);
    expect(t.title).toBe('Normativa aplicable y resultados');
    expect(t.headers).toEqual([
      'Regla',
      'Requisito',
      'Estado',
      'Valor',
      'Límite',
      'Unidad',
      'Cita',
      'Enlace',
    ]);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0][0]).toBe('XX-1:RAF1');
    expect(t.rows[0][2]).toBe('Cumple');
    expect(t.rows[0][3]).toBe(1.2);
    expect(t.rows[0][4]).toBe(2);
    expect(t.rows[0][7]).toBe('https://ejemplo.co');
  });

  it('valor/límite ausentes se muestran como —', () => {
    const t = construirTablaNormativa([chequeo({ valor: null, limite: null })]);
    expect(t.rows[0][3]).toBe('—');
    expect(t.rows[0][4]).toBe('—');
  });
});

describe('tablasDeMemoria · selección por tabla', () => {
  const base: TablasMemoria = {
    ucSanTable: null,
    sanTable: tabla('Red san'),
    bajVentSanTable: null,
    sanAccTable: null,
    tuberiasSanTable: null,
    llTable: null,
    llBajTable: null,
    llCanalTable: null,
    tuberiasLlTable: null,
    ucAfTable: null,
    afTable: null,
    accAfTable: null,
    accAfDiamTable: null,
    tuberiasAfTable: null,
    buildAcometidaTables: () => [],
    ucAcTable: null,
    acTable: null,
    heaterTables: [],
    accAcTable: null,
    accAcDiamTable: null,
    tuberiasAcTable: null,
    gasTable: null,
    buildBombaTables: () => [],
    buildEpTables: () => [],
    rciTables: [tabla('RCI resumen')],
    normChecks: [],
  };
  const conRed = (ts: MemoriaTable[]): [string, string][] =>
    ts.filter((t) => t.red).map((t) => [String(t.red), t.title]);

  it('inventario: todas las tablas con su red, en orden', () => {
    expect(conRed(tablasMemoriaConRed(base))).toEqual([
      ['san', 'Red san'],
      ['rci', 'RCI resumen'],
    ]);
  });

  it('una tabla desmarcada sale de su red sin tumbar las demás', () => {
    const ts = tablasDeMemoria(base, new Set(), new Set(['san|Red san']));
    expect(conRed(ts)).toEqual([['rci', 'RCI resumen']]);
    /* La normativa ya no entra a la memoria final (ped. usuario 2026-12-30). */
    expect(ts.some((t) => t.title === 'Normativa aplicable y resultados')).toBe(false);
  });

  it('una red oculta entera sale de la memoria', () => {
    expect(conRed(tablasDeMemoria(base, new Set(['san']), new Set()))).toEqual([
      ['rci', 'RCI resumen'],
    ]);
  });
});
