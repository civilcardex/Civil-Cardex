/**
 * Piezas de accesorios RCI para la isometría: normalización de marcas y dedupe por identidad
 * física. Ej: la misma tee marcada en dos ramales produce la misma clave.
 */
import { describe, expect, it } from 'vitest';
import { piezasRciDeRamal } from '../isoPieces';
import type { IsoRamal } from '../geometry';

const ramal = (o: Partial<IsoRamal> = {}): IsoRamal =>
  ({
    id: 'RRCI1',
    planId: 'A',
    planNivel: 1,
    net: 'rci',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [50, 0],
      [100, 0],
    ],
    accesorioInicio: 'rociador',
    accesorioFin: 'rociador',
    accMed: { accMed1: 'rociadorNF#2' },
    ...o,
  }) as unknown as IsoRamal;

describe('piezasRciDeRamal', () => {
  it('extremos y cuerpo: índice, código base y estado de flujo', () => {
    const p = piezasRciDeRamal(ramal());
    expect(p.map((x) => x.idx)).toEqual([0, 2, 1]);
    expect(p.map((x) => x.codigo)).toEqual(['rociador', 'rociador', 'rociador']);
    expect(p.map((x) => x.fluye)).toEqual([true, true, false]);
  });

  it('misma pieza física en el ramal no se repite; en dos ramales comparte clave', () => {
    const uno = piezasRciDeRamal(
      ramal({ accesorioInicio: 'teeDirecto', accMed: { accMed0: 'teeDirecto' } }),
    );
    expect(uno.filter((x) => x.codigo === 'teeDirecto')).toHaveLength(1);
    const otro = piezasRciDeRamal(
      ramal({ id: 'RRCI2', accesorioInicio: 'teeDirecto', accMed: {} }),
    );
    expect(otro.find((x) => x.codigo === 'teeDirecto')!.clave).toBe(
      uno.find((x) => x.codigo === 'teeDirecto')!.clave,
    );
  });

  it('consecutivo del código se descarta y un vértice inexistente se ignora', () => {
    const p = piezasRciDeRamal(
      ramal({ accMed: { accMed1: 'rociadorMontante#3', accMed9: 'rociador' } }),
    );
    expect(p.some((x) => x.codigo === 'rociadorMontante')).toBe(true);
    expect(p.filter((x) => x.codigo === 'rociador')).toHaveLength(2);
  });
});
