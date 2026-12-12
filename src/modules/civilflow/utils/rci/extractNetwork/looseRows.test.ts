/**
 * M-02 (revisión 2026-12-11): emisión de filas por sección de un trazo suelto del
 * extractor RCI (Red Contra Incendio), pura. El caso NF en k=0 (rociador NF en el
 * vértice 0, extremo libre) fija que su pieza de extremo no bloquea el tramo intermedio.
 */
import { describe, expect, it } from 'vitest';
import { filasDeSeccionesSueltas } from './looseRows.ts';
import type { TrazoDib } from './types.ts';

/** Trazo suelto RRCI6 de 10 m con 2 rociadores (uno NF); cada caso pisa roci/acc según sección. */
const trazo = (over: Partial<TrazoDib> = {}): TrazoDib =>
  ({
    id: 'p1|RRCI6',
    el: {
      id: 'RRCI6',
      net: 'rci',
      tipo: 'ramal',
      label: 'RRCI6',
      pts: [
        [0, 0],
        [10, 0],
      ],
      ini: '',
      fin: '',
    },
    a: { x: 0, y: 0 },
    b: { x: 10, y: 0 },
    L: 10,
    roci: 0,
    rociTot: 2,
    acc: [
      { tipo: 'rociador#1', idx: 0 },
      { tipo: 'rociadorNF#2', idx: 1 },
      { tipo: 'codo90', idx: 1 },
    ],
    mat: 'Acero SCH 40',
    dn: '2"',
    orden: 1,
    ...over,
  }) as unknown as TrazoDib;

/** Nombre T con dedup por etiqueta (réplica del nombreTDe del pipeline, H-20):
 *  la 1.ª vez va pelada, las siguientes con #2, #3…; sin etiqueta, T<n> clásico. */
const crearNombreT = () => {
  const porRotulo = new Map<string, number>();
  let iT = 0;
  return (rotulo: string): string => {
    const rot = String(rotulo || '').trim();
    if (!rot) return `T${++iT}`;
    const n = (porRotulo.get(rot) || 0) + 1;
    porRotulo.set(rot, n);
    return n === 1 ? rot : `${rot}#${n}`;
  };
};

const base = (over = {}) => ({
  t: trazo(),
  bs: [
    { frac: 0, letra: '' },
    { frac: 0.5, letra: 'N1' },
    { frac: 1, letra: 'N2' },
  ],
  rotulo: 'RRCI6',
  iniDibujo: 'ini',
  finDibujo: 'fin',
  numerosRociador: () => ({ min: 1, max: 2 }),
  nombreT: crearNombreT(),
  nombreR: () => 'R1',
  ...over,
});

describe('filasDeSeccionesSueltas', () => {
  it('sección entre dos nudos → tramo T con sinConexion y etiqueta del trazo', () => {
    const r = filasDeSeccionesSueltas(base());
    expect(r.tramos).toHaveLength(1);
    expect(r.tramos[0]).toMatchObject({
      nombre: 'RRCI6',
      de: 'N1',
      a: 'N2',
      sinConexion: true,
      L: 5,
      desgPlanta: 5,
      c90: 1,
    });
    expect(r.tramos[0].rocDibIni).toBe(1);
    // El extremo libre con rociadores (t.roci = 0) sí emite su R.
    expect(r.ramales).toHaveLength(1);
    expect(r.ramales[0]).toMatchObject({ nombre: 'R1', con: 'N1', Lr: 5, dib: 1, fluDib: 1 });
  });

  it('sin rótulo usa la numeración T; con rociadores no emite R de extremos libres', () => {
    const r = filasDeSeccionesSueltas(
      base({
        t: trazo({ roci: 2 }),
        rotulo: '',
        bs: [
          { frac: 0, letra: 'N1' },
          { frac: 1, letra: 'N2' },
        ],
        nombreT: () => 'T7',
      }),
    );
    expect(r.tramos).toHaveLength(1);
    expect(r.tramos[0].nombre).toBe('T7');
    expect(r.ramales).toHaveLength(0);
  });

  it('sin longitud (L 0 y sin secciones) emite la sección entera como T entre definidos', () => {
    const r = filasDeSeccionesSueltas(
      base({
        t: trazo({ L: 0, roci: 0 }),
        bs: [
          { frac: 0, letra: 'N1' },
          { frac: 1, letra: 'N2' },
        ],
      }),
    );
    expect(r.tramos).toHaveLength(1);
    expect(r.tramos[0]).toMatchObject({ de: 'N1', a: 'N2', sinConexion: true });
    expect(r.ramales).toHaveLength(0);
  });

  it('H-02: con rociadores fluyendo, la 1.ª sección entre definidos lleva sufijo #s1t (nunca el id pelado)', () => {
    /* Antes esa sección heredaba `t.id` y el dedup borraba la fila R entera con rociadores
     * por colisión de id. Las secciones de extremo se omiten (roci>0) pero consumen su
     * índice k: la intermedia es #s1t. */
    const r = filasDeSeccionesSueltas(
      base({
        t: trazo({ roci: 2 }),
        bs: [
          { frac: 0, letra: '' },
          { frac: 0.4, letra: 'N1' },
          { frac: 0.6, letra: 'N2' },
          { frac: 1, letra: '' },
        ],
      }),
    );
    expect(r.tramos.map((x) => x.id)).toEqual(['p1|RRCI6#s1t']);
    expect(r.ramales).toHaveLength(0);
  });

  it('H-02: NF en el extremo libre (k=0) sale como #s0r y no bloquea el tramo intermedio #s1t', () => {
    /* Con roci=0 pero dib>0, la R de extremo llevaba el id pelado y entraba en
     * `basesConRociadores`: el dedup borraba el tramo intermedio del mismo trazo. */
    const r = filasDeSeccionesSueltas(
      base({ t: trazo({ roci: 0, rociTot: 1, acc: [{ tipo: 'rociadorNF#1', idx: 0 }] }) }),
    );
    expect(r.ramales.map((x) => x.id)).toEqual(['p1|RRCI6#s0r']);
    expect(r.ramales[0].dib).toBe(1);
    expect(r.tramos.map((x) => x.id)).toEqual(['p1|RRCI6#s1t']);
  });

  it('sin partir (una sola sección, sin rociadores que fluyan) conserva el id pelado', () => {
    const r = filasDeSeccionesSueltas(
      base({
        t: trazo({ acc: [] }),
        bs: [
          { frac: 0, letra: '' },
          { frac: 1, letra: '' },
        ],
      }),
    );
    expect(r.ramales.map((x) => x.id)).toEqual(['p1|RRCI6']);
    expect(r.tramos).toHaveLength(0);
  });

  it('tramo homónimo repetido lleva sufijo #2 solo en el segundo tramo', () => {
    const r = filasDeSeccionesSueltas(
      base({
        t: trazo({ acc: [] }),
        bs: [
          { frac: 0, letra: 'N1' },
          { frac: 0.3, letra: 'N2' },
          { frac: 0.6, letra: 'N3' },
          { frac: 1, letra: 'N4' },
        ],
        rotulo: 'RRCI6',
      }),
    );
    expect(r.tramos.map((x) => x.nombre)).toEqual(['RRCI6', 'RRCI6#2', 'RRCI6#3']);
  });

  it('H-20: dos trazos con la MISMA etiqueta no repiten el nombre T pelado (dedup en el callback del pipeline)', () => {
    /* Antes el contador vivía dentro de cada llamada: el 1er tramo de CADA trazo iba
     * con la etiqueta pelada y dos trazos «RRCI6» producían dos T «RRCI6». */
    const nombreT = crearNombreT();
    const primero = filasDeSeccionesSueltas(base({ nombreT }));
    const segundo = filasDeSeccionesSueltas(base({ nombreT }));
    expect(primero.tramos.map((x) => x.nombre)).toEqual(['RRCI6']);
    expect(segundo.tramos.map((x) => x.nombre)).toEqual(['RRCI6#2']);
  });
});
