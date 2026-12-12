import { describe, expect, it } from 'vitest';
import { ramalNormalEnPunto, selectJunctionHost } from './junctionHost.ts';
import { calcularDatosCorte } from './splitJunctionData.ts';
import type { PlanoRamal } from './PlanoState.ts';

// A-SPLIT (2026-12-11): la SELECCIÓN del anfitrión (ramal, segmento y vértice) se prueba
// pura, sin motor ni mutación. La aplicación del corte sigue cubierta por las suites de
// junctionAutoSplit (anclarPuntaDeTee, splitJunctionData, rciTeeAmbigua, consumidores).

const ramal = (over: Partial<PlanoRamal> = {}): PlanoRamal =>
  ({
    id: 'TR',
    net: 'san',
    tipo: 'ramal',
    padre: null,
    piso: '1',
    pts: [
      [0, 0],
      [100, 0],
    ],
    ...over,
  }) as PlanoRamal;

const entrante = (over: Partial<PlanoRamal> = {}): PlanoRamal =>
  ramal({
    id: 'IN',
    pts: [
      [50, 30],
      [50, 0],
    ],
    ...over,
  });

const seleccionar = (
  ramales: PlanoRamal[],
  over: Partial<Parameters<typeof selectJunctionHost>[0]> = {},
) =>
  selectJunctionHost({
    ramales,
    entrante: entrante(),
    punto: [50, 0],
    anclaForzada: null,
    admitirVerticeRecto: false,
    ...over,
  });

describe('selectJunctionHost', () => {
  it('tee en cuerpo: elige el anfitrión con segmento y las piezas de calcularDatosCorte', () => {
    const host = ramal();
    const d = seleccionar([host]);
    expect(d?.kind).toBe('corte');
    if (d?.kind !== 'corte') return;
    expect(d.host).toBe(host);
    expect(d.vertice).toBeNull();
    expect(d.segIdx).toBe(0);
    expect(d.corte).toEqual(calcularDatosCorte(host, [50, 0], null, 0));
    expect(d.corte.upstreamPts).toEqual([
      [0, 0],
      [50, 0],
    ]);
    expect(d.corte.downstreamPts).toEqual([
      [50, 0],
      [100, 0],
    ]);
  });

  it('vértice recto admitido: corte en el vértice con segIdx === vertice', () => {
    const host = ramal({
      pts: [
        [0, 0],
        [50, 0],
        [100, 0],
      ],
    });
    const d = seleccionar([host], { admitirVerticeRecto: true });
    expect(d?.kind).toBe('corte');
    if (d?.kind !== 'corte') return;
    expect(d.vertice).toBe(1);
    expect(d.segIdx).toBe(1);
    // Sin duplicado: la continuación arranca en la unión y sigue desde el vértice siguiente.
    expect(d.corte.downstreamPts).toEqual([
      [50, 0],
      [100, 0],
    ]);
  });

  it('vértice en codo (no recto) admitido: no es corte, es unión extremo con extremo', () => {
    const host = ramal({
      pts: [
        [0, 0],
        [50, 0],
        [50, 50],
      ],
    });
    const d = seleccionar([host], { admitirVerticeRecto: true });
    expect(d).toEqual({ kind: 'endpoint', host });
  });

  it('tee extremo↔extremo: coincide con un vértice y no hay nada que partir', () => {
    const host = ramal();
    expect(seleccionar([host], { punto: [100, 0] })).toEqual({ kind: 'endpoint', host });
    expect(seleccionar([host], { punto: [0, 0] })).toEqual({ kind: 'endpoint', host });
  });

  it('tee forzada: solo cuenta el tronco clasificado, aunque otro ramal cruce antes en la lista', () => {
    const otro = ramal({ id: 'OTRO' });
    const tronco = ramal({ id: 'TR2' });
    const d = seleccionar([otro, tronco], {
      anclaForzada: { troncoId: 'TR2', vertice: null, segmento: 0 },
    });
    expect(d?.kind).toBe('corte');
    if (d?.kind !== 'corte') return;
    expect(d.host).toBe(tronco);
    expect(d.segIdx).toBe(0);
    // Sin el tronco forzado en la lista no hay anfitrión (no se parte al otro).
    expect(
      seleccionar([otro], { anclaForzada: { troncoId: 'TR2', vertice: null, segmento: 0 } }),
    ).toBeNull();
  });

  it('sin anfitrión válido: null exacto (lejos, otra red, otro piso, el propio entrante)', () => {
    const host = ramal();
    expect(seleccionar([host], { punto: [500, 500] })).toBeNull();
    expect(seleccionar([ramal({ net: 'af' })])).toBeNull();
    expect(seleccionar([ramal({ piso: '2' })])).toBeNull();
    expect(seleccionar([entrante()])).toBeNull();
    expect(seleccionar([])).toBeNull();
  });

  it('grupo san↔vent: la selección ofrece el cuerpo (el descarte por red distinta es de la operación)', () => {
    const hostVent = ramal({ net: 'vent' });
    const d = seleccionar([hostVent]);
    expect(d?.kind).toBe('corte');
  });

  it('descartado un anfitrión, la selección ofrece el siguiente en orden (sin reusar el obsoleto)', () => {
    const primero = ramal({ id: 'A' });
    const segundo = ramal({ id: 'B' });
    const d = seleccionar([primero, segundo], { excluidos: new Set(['A']) });
    expect(d?.kind).toBe('corte');
    if (d?.kind !== 'corte') return;
    expect(d.host).toBe(segundo);
  });

  it('no muta los ramales candidatos ni el punto', () => {
    const host = ramal({ accMed: { accMed1: 'yee' } });
    const antes = JSON.stringify(host);
    seleccionar([host], { admitirVerticeRecto: true });
    expect(JSON.stringify(host)).toBe(antes);
  });
});

describe('ramalNormalEnPunto', () => {
  it('devuelve el ramal normal que tiene un vértice en el punto', () => {
    const normal = ramal({ id: 'RS1' });
    expect(ramalNormalEnPunto({ ramales: [normal], entrante: entrante(), punto: [100, 0] })).toBe(
      'RS1',
    );
  });

  it('un tributario en el punto no cuenta como ramal normal', () => {
    const trib = ramal({ id: 'T1', tipo: 'tributario' });
    expect(
      ramalNormalEnPunto({ ramales: [trib], entrante: entrante(), punto: [100, 0] }),
    ).toBeNull();
  });

  it('piso distinto o red distinta: null', () => {
    expect(
      ramalNormalEnPunto({
        ramales: [ramal({ piso: '2' })],
        entrante: entrante(),
        punto: [100, 0],
      }),
    ).toBeNull();
    expect(
      ramalNormalEnPunto({
        ramales: [ramal({ net: 'af' })],
        entrante: entrante(),
        punto: [100, 0],
      }),
    ).toBeNull();
  });
});
