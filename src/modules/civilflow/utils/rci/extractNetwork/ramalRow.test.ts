/**
 * M-02 (revisión 2026-12-11): armado de la fila R de un ramal del extractor RCI
 * (Red Contra Incendio), puro. La conectividad y la caminata se cubren con la
 * extracción completa (extract.test).
 */
import { describe, expect, it } from 'vitest';
import { filaDeRamal, type ArgsFilaRamal, type DepsFilaRamal } from './ramalRow.ts';
import type { TrazoDib } from './types.ts';

/** Ramal RRCI1 de 10 m con 2 rociadores; cada caso pisa accesorios/orden según ejercita. */
const trazo = (over: Partial<TrazoDib> = {}): TrazoDib =>
  ({
    id: 'p1|RRCI1',
    el: {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [10, 0],
      ],
      ini: 'A',
      fin: 'B',
      accesorioInicio: 'rociador#1',
      accesorioFin: 'rociador#2',
    },
    a: { x: 0, y: 0 },
    b: { x: 10, y: 0 },
    L: 10,
    roci: 2,
    rociTot: 2,
    acc: [
      { tipo: 'codo90', idx: 0 },
      { tipo: 'tee', idx: 1 },
      { tipo: 'rociador#1', idx: 1 },
    ],
    mat: 'Acero SCH 40',
    dn: '1"',
    orden: 1,
    ...over,
  }) as unknown as TrazoDib;

/** Args base: ramal de llegada a D con bajada de 3 m (Lr = 10 m de planta + 3 m). */
const args = (over: Partial<ArgsFilaRamal> = {}): ArgsFilaRamal => ({
  t: trazo(),
  con: 'D',
  esB: true,
  idxCon: 1,
  esLlegada: true,
  bajada: 3,
  gira: false,
  esDeriv: false,
  posDib: [5, 9],
  ...over,
});

/** Dependencias stub: nombre R1 fijo y numeración de rociadores 1–2 (altDeriv 2,5 m). */
const deps = (over: Partial<DepsFilaRamal> = {}): DepsFilaRamal => ({
  nombreR: () => 'R1',
  delExtremo: (_idx, texto) => texto || '',
  numerosRociador: () => ({ min: 1, max: 2 }),
  altDeriv: 2.5,
  ...over,
});

describe('filaDeRamal', () => {
  it('arma la fila con desglose, rociadores y posiciones reales de llegada', () => {
    const f = filaDeRamal(args(), deps());
    expect(f).toMatchObject({
      nombre: 'R1',
      con: 'D',
      dib: 2,
      fluDib: 2,
      Lr: 13,
      desgPlanta: 10,
      desgBajada: 3,
      posDib: [5, 9],
      posConDib: 13,
      c90: 3, // codo dibujado + 2 de bajada (codoEnVertice falso)
      tee: 1, // tee dibujada contable en el nudo
      c45: 0,
    });
  });

  it('ramal final de derivación: garantiza 2 codos, 1 tee, VM y DF como mínimo', () => {
    const f = filaDeRamal(
      args({
        t: trazo({ acc: [] }),
        esDeriv: true,
        esLlegada: false,
        bajada: 0,
        posDib: undefined,
      }),
      deps(),
    );
    expect(f.c90).toBe(2);
    expect(f.tee).toBe(1);
    expect(f.derivFinal).toBe(true);
    expect(String(f.esp || '')).toContain('VM');
    expect(String(f.esp || '')).toContain('DF');
  });

  it('la tee de paso junto a un rociador fuera del nudo (idx 0, idxCon=1) no se cuenta; la automática por giro sí', () => {
    // Fixture H-21: tee + rociador en idx 0 (de paso, lejos del nudo de conexión idxCon=1).
    // teesContables la excluye (vértice con rociador y no es idxCon); con giro y sin tee
    // dibujada en idxCon suma la automática.
    const t = trazo({
      acc: [
        { tipo: 'tee', idx: 0 },
        { tipo: 'rociador#1', idx: 0 },
      ],
    });
    const sinGiro = filaDeRamal(
      args({ t, gira: false, esLlegada: false, bajada: 0 }),
      deps({ numerosRociador: () => null }),
    );
    expect(sinGiro.tee).toBe(0);
    const conGiro = filaDeRamal(
      args({ t, gira: true, esLlegada: false, bajada: 0 }),
      deps({ numerosRociador: () => null }),
    );
    expect(conGiro.tee).toBe(1); // la tee dibujada queda de paso; suma la automática por giro
    expect(conGiro.rocDibIni).toBeUndefined();
    expect(conGiro.desgPlanta).toBeUndefined();
  });
});
