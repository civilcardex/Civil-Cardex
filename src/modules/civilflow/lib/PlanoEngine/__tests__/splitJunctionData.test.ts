import { describe, expect, it } from 'vitest';
import { calcularDatosCorte } from '../splitJunctionData.ts';
import type { PlanoRamal } from '../PlanoState.ts';

// M-03 (revisión 2026-12-11): el CÁLCULO del corte (porciones, reparto de accMed y datos del
// extremo lejano) se prueba puro, sin motor. La aplicación sigue en junctionAutoSplit.

/** Plantilla RS1 san (Sanitaria) de 3 puntos ([0,0],[50,0],[100,0]) con accMed y datos de fin; cada caso sobrescribe campos vía over. */
const ramal = (over: Partial<PlanoRamal> = {}): PlanoRamal =>
  ({
    id: 'RS1',
    net: 'san',
    tipo: 'ramal',
    padre: null,
    pts: [
      [0, 0],
      [50, 0],
      [100, 0],
    ],
    totalL: 100,
    label: 'RS1',
    accMed: { accMed1: 'yee', accMed2: 'codo45' },
    accesorioFin: 'codo90',
    diametroFin: '4"',
    aparatoFin: 'AP1',
    sifonLabelFin: [7, 8],
    fin: 'B',
    extremosEtiquetas: { ini: [1, 2], fin: [3, 4] },
    ...over,
  }) as PlanoRamal;

describe('calcularDatosCorte', () => {
  it('corte en vértice interior: reparte accMed y mueve los datos del extremo lejano', () => {
    // Contrato real (anclaTeeEnTronco): en un vértice, segIdx === vertice.
    const d = calcularDatosCorte(ramal(), [50, 0], 1, 1);
    expect(d.upstreamPts).toEqual([
      [0, 0],
      [50, 0],
    ]);
    // Sin duplicado: la continuación arranca en la unión y sigue desde el vértice siguiente.
    expect(d.downstreamPts).toEqual([
      [50, 0],
      [100, 0],
    ]);
    // inicioContinuacion = 2: accMed2 viaja abajo reindexado a accMed1; accMed1 ('yee')
    // queda como accesorio del extremo de unión y sale de accUp.
    expect(d.accUp).toEqual({});
    expect(d.accDown).toEqual({ accMed1: 'codo45' });
    expect(d.accesorioFinUnion).toBe('yee');
    expect(d.far).toEqual({
      accesorio: 'codo90',
      diametro: '4"',
      aparato: 'AP1',
      sifonLabel: [7, 8],
      etiquetaFin: [3, 4],
      fin: 'B',
    });
    expect(d.extremosEtiquetasRestantes).toEqual({ ini: [1, 2] });
  });

  it('corte a mitad de segmento (vertice null): usa segIdx y respeta el accesorio de unión', () => {
    const d = calcularDatosCorte(
      ramal({ accMed: { accMed1: 'yee' }, extremosEtiquetas: undefined }),
      [25, 0],
      null,
      0,
    );
    expect(d.upstreamPts).toEqual([
      [0, 0],
      [25, 0],
    ]);
    expect(d.downstreamPts).toEqual([
      [25, 0],
      [50, 0],
      [100, 0],
    ]);
    // inicioContinuacion = 1: el accesorio de accMed1 viaja al tramo aguas abajo.
    expect(d.accUp).toEqual({});
    expect(d.accDown).toEqual({ accMed1: 'yee' });
    expect(d.accesorioFinUnion).toBe('');
    expect(d.extremosEtiquetasRestantes).toBeUndefined();
  });

  it('vértice con accesorio en accMed: ese accesorio queda en el extremo de unión', () => {
    // Mismo contrato segIdx === vertice del primer caso, ahora en el vértice final [100,0].
    const d = calcularDatosCorte(ramal(), [100, 0], 2, 2);
    expect(d.downstreamPts).toEqual([[100, 0]]);
    // inicioContinuacion = 3: ningún accMed viaja abajo; accMed2 ('codo45', el del vértice)
    // queda como accesorio del extremo de unión y sale de accUp; accMed1 se queda arriba.
    expect(d.accUp).toEqual({ accMed1: 'yee' });
    expect(d.accDown).toEqual({});
    expect(d.accesorioFinUnion).toBe('codo45');
  });

  it('no muta el ramal de entrada', () => {
    const r = ramal();
    const antes = JSON.stringify(r);
    calcularDatosCorte(r, [50, 0], 1, 1);
    expect(JSON.stringify(r)).toBe(antes);
  });
});
