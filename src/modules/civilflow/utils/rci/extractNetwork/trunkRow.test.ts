/**
 * M-02 (revisión 2026-12-11): armado de la fila de una pieza de tronco del extractor
 * RCI (Red Contra Incendio), puro. La caminata y el reparto de nudos se prueban por la
 * extracción completa (extract.test).
 */
import { describe, expect, it } from 'vitest';
import { filaDePiezaTronco, type DepsFilaTronco } from './trunkRow.ts';
import type { PiezaTronco, TramoTronco } from './types.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';

/** Trazo crudo mínimo (recta de 10 m) del tronco bajo prueba. */
const el = (over: Partial<RawElement> = {}): RawElement =>
  ({
    id: 't1',
    net: 'rci',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [10, 0],
    ],
    ...over,
  }) as RawElement;

/** Pieza de 10 m que descarga en B; cada caso mueve posIni/posFin/extremo según ejercita. */
const pieza = (over: Partial<PiezaTronco> = {}): PiezaTronco => ({
  id: 'p1|t1',
  posIni: 0,
  posFin: 10,
  de: null,
  a: 'B',
  c45: 0,
  c90: 0,
  teeDib: 0,
  trazoFin: null,
  idxFin: 0,
  ...over,
});

/** Deps stub: un solo tramo de tronco de 10 m (0→10), derivación A y nombres fijos T1/R1. */
function deps(over: Partial<DepsFilaTronco> = {}): DepsFilaTronco {
  const troncoPos = [
    { t: { el: el(), acc: [], L: 10, id: 'p1|t1' }, o: 0, fin: 10, remotoEsA: true },
  ] as unknown as TramoTronco[];
  return {
    letraDeriv: 'A',
    altDeriv: 2.5,
    troncoPos,
    textoExtremo: (_el, esIni) => (esIni ? 'ini' : 'fin'),
    nombrePropioDe: () => '',
    nombreEnPunto: () => '',
    puntoTroncoEn: () => ({ x: 0, y: 0 }),
    claveSplitEn: () => null,
    clavesUsadas: new Set<string>(),
    nextAutoClave: () => 'K1',
    registrarClavePorNombre: () => {},
    registrarNodoDefinido: () => {},
    nombreT: (rotulo) => rotulo || 'T1',
    nombreR: () => 'R1',
    rotuloDeId: () => 'TRAZO1',
    ...over,
  };
}

describe('filaDePiezaTronco', () => {
  it('pieza entre dos nudos → fila de Tramos con textos de extremo y desglose', () => {
    const { fila, entreDefinidos } = filaDePiezaTronco(pieza({ de: 'C' }), deps(), 0);
    expect(entreDefinidos).toBe(true);
    expect(fila).toMatchObject({
      nombre: 'TRAZO1',
      de: 'C',
      a: 'B',
      iniDibujo: 'ini',
      L: 10,
      desgPlanta: 10,
      leqOtros: '',
    });
    expect(fila.con).toBeUndefined();
  });

  it('pieza con un extremo libre → fila de Ramales (R) con con y Lr', () => {
    const { fila, entreDefinidos } = filaDePiezaTronco(pieza({ de: null, a: '' }), deps(), 0);
    expect(entreDefinidos).toBe(false);
    expect(fila.nombre).toBe('R1');
    expect(fila.con).toBe('');
    expect(fila.Lr).toBe(10);
    expect(fila.dib).toBe(0);
    expect(fila.fluDib).toBe(0);
  });

  it('llegada a la derivación: suma la bajada, marca desgBajada y los codos de llegada', () => {
    const trazo = el();
    const { fila } = filaDePiezaTronco(
      pieza({
        de: 'C',
        a: 'A',
        trazoFin: {
          el: trazo,
          acc: [],
          mat: 'Acero SCH 40',
          dn: '2"',
          id: 't1',
          idxFin: 1,
        } as never,
        idxFin: 1,
      }),
      deps(),
      3,
    );
    expect(fila.a).toBe('A');
    expect(fila.L).toBe(13);
    expect(fila.desgBajada).toBe(3);
    expect(fila.desgPlanta).toBe(10);
    expect(fila.c90).toBe(2); // codoEnVertice falso → 2 codos de bajada
    expect(fila.finDibujo).toBe('fin');
  });

  it('nombre propio en el extremo remoto: se registra su clave con el punto', () => {
    const registradas: Array<[string, string, { x: number; y: number }]> = [];
    const { fila } = filaDePiezaTronco(
      pieza({ de: null }),
      deps({
        nombrePropioDe: () => 'B',
        nombreEnPunto: () => 'B',
        puntoTroncoEn: () => ({ x: 5, y: 5 }),
        registrarClavePorNombre: (n, c, p) => registradas.push([n, c, p]),
      }),
      0,
    );
    expect(fila.de).toBe('B');
    expect(registradas).toEqual([['B', 'B', { x: 5, y: 5 }]]);
  });

  it('H-19a: nombre remoto que ya es clave de otro punto → clave automática, sigue Tramo (no degrada a R) y registra el nodo definido', () => {
    const registradas: Array<[string, string, { x: number; y: number }]> = [];
    const nodosDefinidos: Array<[string, string]> = [];
    const clavesUsadas = new Set<string>(['B']);
    const { fila, entreDefinidos } = filaDePiezaTronco(
      pieza({ de: null, a: 'C' }),
      deps({
        clavesUsadas,
        nextAutoClave: () => 'K7',
        nombrePropioDe: () => 'B',
        nombreEnPunto: () => 'B',
        puntoTroncoEn: () => ({ x: 5, y: 5 }),
        registrarClavePorNombre: (n, c, p) => registradas.push([n, c, p]),
        registrarNodoDefinido: (c, n) => nodosDefinidos.push([c, n]),
      }),
      0,
    );
    expect(entreDefinidos).toBe(true);
    expect(fila.de).toBe('K7');
    expect(fila.a).toBe('C');
    expect(fila.con).toBeUndefined();
    expect(clavesUsadas.has('K7')).toBe(true);
    expect(registradas).toEqual([['B', 'K7', { x: 5, y: 5 }]]);
    expect(nodosDefinidos).toEqual([['K7', 'B']]);
  });
});
