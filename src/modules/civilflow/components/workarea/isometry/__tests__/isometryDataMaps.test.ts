/** Caracterización del armaje de datos de la isometría: alturas por nivel desde el NPT
 *  (nivel de piso topográfico), fallback por índice sin NPT, profundidades por red con
 *  vent←san y paso intacto de la lectura ya filtrada por redes activas. */
import { describe, expect, it } from 'vitest';
import { buildIsometryDataMaps, type IsometryReading } from '../isometryDataMaps.ts';
import type { IsoBajante, IsoRamal } from '../geometry.ts';

const ramal = (id: string, net: string, nivel: number): IsoRamal =>
  ({ id, net, tipo: 'ramal', planNivel: nivel, planId: `plan-${nivel}` }) as IsoRamal;

const bajante = (id: string, net: string, nivel: number): IsoBajante =>
  ({ id, net, tipo: 'bajante', planNivel: nivel, planId: `plan-${nivel}` }) as IsoBajante;

describe('armaje de mapas de la isometría', () => {
  it('escena de dos niveles con red filtrada: conserva la lectura y el tramo presente en ambos pisos', () => {
    // La lectura ya viene filtrada por las redes activas (solo san): el ramal seleccionado
    // (RSAN1) está en P2 y su bajante sigue en P1; af no debe reaparecer.
    const result: IsometryReading = {
      dataByNet: {
        san: {
          ramales: [ramal('RSAN1', 'san', 1), ramal('RSAN1-P1', 'san', 0)],
          bajantes: [bajante('BSAN1', 'san', 0)],
        },
      },
      scaleMap: { 1: 0.5 },
      origenMap: { 1: { x_px: 100, y_px: 200 } },
    };
    const maps = buildIsometryDataMaps({
      result,
      pisos: [
        { n: 1, npt: 2 },
        { n: 0, npt: 0 },
      ],
      profs: [{ id: 'san', prof: -0.7 }],
    });
    expect(maps.dataByNet).toBe(result.dataByNet);
    expect(Object.keys(maps.dataByNet)).toEqual(['san']);
    expect(maps.dataByNet.san.ramales.map((r) => [r.id, r.planNivel])).toEqual([
      ['RSAN1', 1],
      ['RSAN1-P1', 0],
    ]);
    expect(maps.scaleMap).toBe(result.scaleMap);
    expect(maps.origenMap).toBe(result.origenMap);
    // NPT manda: P2 (2 m) arriba en -2000 mm; P1 con NPT 0 SÍ es dato (el suelo), no fallback.
    expect(maps.nptMap).toEqual({ 1: -2000, 0: 0 });
    expect(maps.profByNet).toEqual({ san: -0.7, vent: -0.7 });
  });

  it('con NPT en cubierta y sótano las alturas son reales, no por índice', () => {
    const maps = buildIsometryDataMaps({
      pisos: [
        { n: 99, npt: 4 },
        { n: 2, npt: '2.5' },
        { n: -1, npt: -2 },
      ],
    });
    expect(maps.nptMap).toEqual({ 99: -4000, 2: -2500, '-1': 2000 });
  });

  it('proyecto entero sin NPT: apila por índice (2700 mm), sótano abajo y cubierta encima de todos', () => {
    const maps = buildIsometryDataMaps({
      pisos: [
        { n: 2, npt: '' },
        { n: 1, npt: '' },
        { n: 0, npt: '' },
        { n: 99, npt: '' },
        { n: -1, npt: '' },
      ],
    });
    expect(maps.nptMap).toEqual({ 2: -5400, 1: -2700, 0: 0, 99: -10800, '-1': 2700 });
  });

  it('NPT 0 explícito en todos los pisos: es dato (el suelo), no cae al fallback por índice', () => {
    const maps = buildIsometryDataMaps({
      pisos: [
        { n: 2, npt: 0 },
        { n: 1, npt: '0' },
        { n: 0, npt: 0 },
        { n: 99, npt: 0 },
        { n: -1, npt: 0 },
      ],
    });
    expect(maps.nptMap).toEqual({ 2: 0, 1: 0, 0: 0, 99: 0, '-1': 0 });
  });

  it('NPT parcial: el piso sin dato cae al fallback por índice y los demás conservan su altura real', () => {
    const maps = buildIsometryDataMaps({
      pisos: [
        { n: 1, npt: 3 },
        { n: 0, npt: '' },
        { n: 99, npt: '' },
        { n: -1, npt: 'abc' },
      ],
    });
    expect(maps.nptMap).toEqual({ 1: -3000, 0: 0, 99: -8100, '-1': 2700 });
  });

  it('profundidades: vent hereda de san (incluso con 0), sin san no hay vent y san manda sobre una fila vent propia', () => {
    expect(buildIsometryDataMaps({ profs: [{ id: 'san', prof: 0 }] }).profByNet).toEqual({
      san: 0,
      vent: 0,
    });
    expect(buildIsometryDataMaps({ profs: [{ id: 'af', prof: -0.3 }] }).profByNet).toEqual({
      af: -0.3,
    });
    expect(
      buildIsometryDataMaps({
        profs: [
          { id: 'vent', prof: -0.2 },
          { id: 'san', prof: -0.7 },
        ],
      }).profByNet,
    ).toEqual({ vent: -0.7, san: -0.7 });
  });

  it('sin lectura ni filas devuelve mapas vacíos, sin inventar redes ni niveles', () => {
    expect(buildIsometryDataMaps({ result: null, pisos: null, profs: null })).toEqual({
      dataByNet: {},
      scaleMap: {},
      origenMap: {},
      nptMap: {},
      profByNet: {},
    });
  });
});
