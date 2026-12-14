/**
 * M-02b (revisión 2026-12-11): secciones de un anfitrión partido por tee(s) definida(s)
 * del extractor RCI (Red Contra Incendio), puro. Geometría base: pts de 0 a 40 px con
 * L=40 m → la fracción de arco de idx i es i/4 en un trazo de 5 vértices (0, 0.25, 0.5, 0.75, 1).
 */
import { describe, expect, it } from 'vitest';
import { filasDeSeccionesPartidas, type DepsFilasSplit } from './ramalSplitRows.ts';
import type { TrazoDib } from './types.ts';

/** Anfitrión RRCI8 de 40 m con rociadores en los vértices 0 y 4 (extremos del arco). */
const trazo = (over: Partial<TrazoDib> = {}): TrazoDib =>
  ({
    id: 'p1|RRCI8',
    el: {
      id: 'RRCI8',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [10, 0],
        [20, 0],
        [30, 0],
        [40, 0],
      ],
      ini: 'iniTxt',
      fin: 'finTxt',
    },
    a: { x: 0, y: 0 },
    b: { x: 40, y: 0 },
    L: 40,
    roci: 2,
    rociTot: 2,
    acc: [
      { tipo: 'rociador#1', idx: 0 },
      { tipo: 'rociador#2', idx: 4 },
    ],
    mat: 'Acero SCH 40',
    dn: '1"',
    orden: 8,
    ...over,
  }) as unknown as TrazoDib;

/** Deps stub: derivación D (bajada 2,8 m en llegadas), rociadores 1–2 y nombres R correlativos. */
const deps = (): DepsFilasSplit => {
  let n = 0;
  return {
    letraDeriv: 'D',
    altDeriv: 2.5,
    bajadaDe: (esLlegada) => (esLlegada ? 2.8 : 0),
    delExtremo: (_idx, texto) => texto || '',
    numerosRociador: () => ({ min: 1, max: 2 }),
    nombreR: () => `R${++n}`,
  };
};

describe('filasDeSeccionesPartidas', () => {
  it('con rociadores: la remota descarga en la clave del split y la última en la conexión original', () => {
    const { ramales, tramos } = filasDeSeccionesPartidas(
      {
        t: trazo(),
        splits: [{ frac: 0.5, key: 'B', nombre: 'B' }],
        origCon: 'A',
        esB: true,
        idxCon: 4,
        esDeriv: false,
      },
      deps(),
    );
    expect(tramos).toEqual([]);
    expect(ramales).toHaveLength(2);
    // Sección remota (0→0.5): R1 con con=B, sin nudo de entrada; rociador de idx 0 a 0 m de la punta.
    expect(ramales[0]).toMatchObject({
      nombre: 'R1',
      con: 'B',
      id: 'p1|RRCI8#s0r',
      dib: 1,
      fluDib: 1,
      Lr: 20,
      iniDibujo: 'iniTxt',
      posDib: [0],
      posConDib: 20,
      rocDibIni: 1,
      rocDibFin: 2,
    });
    expect(ramales[0].nudoEntrada).toBeUndefined();
    // Sección inferior (0.5→1): R con con=origCon y nudoEntrada=B; rociador de idx 4 al final del arco.
    expect(ramales[1]).toMatchObject({
      nombre: 'R2',
      con: 'A',
      nudoEntrada: 'B',
      id: 'p1|RRCI8#s1r',
      dib: 1,
      fluDib: 1,
      Lr: 20,
      posDib: [20],
      posConDib: 20,
    });
  });

  it('sin rociadores en la sección intermedia: sale como T entre claves, con su L de planta', () => {
    const t = trazo({
      acc: [
        { tipo: 'rociador#1', idx: 0 },
        { tipo: 'codo90', idx: 2 },
        { tipo: 'rociador#2', idx: 4 },
      ],
    });
    const { ramales, tramos } = filasDeSeccionesPartidas(
      {
        t,
        splits: [
          { frac: 0.75, key: 'C', nombre: 'C' },
          { frac: 0.25, key: 'B', nombre: 'B' },
        ],
        origCon: 'A',
        esB: true,
        idxCon: 4,
        esDeriv: false,
      },
      deps(),
    );
    expect(ramales.map((r) => [r.nombre, r.con, r.id])).toEqual([
      ['R1', 'B', 'p1|RRCI8#s0r'],
      ['R2', 'A', 'p1|RRCI8#s2r'],
    ]);
    expect(ramales[1].nudoEntrada).toBe('C');
    expect(tramos).toHaveLength(1);
    expect(tramos[0]).toMatchObject({
      nombre: '',
      de: 'B',
      a: 'C',
      id: 'p1|RRCI8#s1t',
      L: 20,
      c90: 1,
      desgPlanta: 20,
    });
  });

  it('split en el extremo remoto: la fila R ya entra desde B (nudoEntrada=B→A) y NO sale #sendt duplicado (H-18)', () => {
    /* Antes salían las DOS aristas B→A (la R #s1r y el tramo #sendt): network.ts (R-02)
     * rechazaba la red con «bifurca hacia caminos que vuelven a reunirse». */
    const { ramales, tramos } = filasDeSeccionesPartidas(
      {
        t: trazo(),
        splits: [{ frac: 0, key: 'B', nombre: 'B' }],
        origCon: 'A',
        esB: true,
        idxCon: 4,
        esDeriv: false,
      },
      deps(),
    );
    expect(ramales).toHaveLength(1);
    expect(ramales[0]).toMatchObject({
      nombre: 'R1',
      con: 'A',
      nudoEntrada: 'B',
      id: 'p1|RRCI8#s1r',
      Lr: 40,
    });
    expect(tramos).toEqual([]);
    expect(tramos.some((t) => t.id === 'p1|RRCI8#sendt')).toBe(false);
  });

  it('split remoto con la sección baja sin flujo (solo NF): ya salió como T B→origCon y tampoco sale #sendt (H-18)', () => {
    const { ramales, tramos } = filasDeSeccionesPartidas(
      {
        t: trazo({ acc: [{ tipo: 'rociadorNF#1', idx: 4 }] }),
        splits: [{ frac: 0, key: 'B', nombre: 'B' }],
        origCon: 'A',
        esB: true,
        idxCon: 4,
        esDeriv: false,
      },
      deps(),
    );
    expect(ramales).toEqual([]);
    expect(tramos.map((t) => t.id)).toEqual(['p1|RRCI8#s1t']);
    expect(tramos[0]).toMatchObject({ de: 'B', a: 'A', L: 40 });
  });

  it('split remoto + intermedio: la cadena R1+R2 ya cubre B→A, no sale #sendt duplicado', () => {
    /* Antes el #sendt B→A (L completa) duplicaba la cadena B→C→A y network.ts lo rechazaba
     * con R-02 («bifurca hacia caminos que vuelven a reunirse»). El guard ahora también
     * reconoce el alcance TRANSITIVO por las secciones ya emitidas. */
    const { ramales, tramos } = filasDeSeccionesPartidas(
      {
        t: trazo(),
        splits: [
          { frac: 0, key: 'B', nombre: 'B' },
          { frac: 0.5, key: 'C', nombre: 'C' },
        ],
        origCon: 'A',
        esB: true,
        idxCon: 4,
        esDeriv: false,
      },
      deps(),
    );
    expect(ramales.map((r) => [r.nombre, r.con, r.nudoEntrada, r.id])).toEqual([
      ['R1', 'C', 'B', 'p1|RRCI8#s1r'],
      ['R2', 'A', 'C', 'p1|RRCI8#s2r'],
    ]);
    expect(tramos).toEqual([]);
  });

  it('llegada a la derivación: la sección terminal carga bajada, desglose y codos de llegada', () => {
    const { ramales } = filasDeSeccionesPartidas(
      {
        t: trazo(),
        splits: [{ frac: 0.5, key: 'B', nombre: 'B' }],
        origCon: 'D',
        esB: true,
        idxCon: 4,
        esDeriv: false,
      },
      deps(),
    );
    const term = ramales[1];
    expect(term).toMatchObject({
      con: 'D',
      Lr: 22.8,
      desgPlanta: 20,
      desgBajada: 2.8,
      posConDib: 22.8,
      c90: 2, // sin codo dibujado en el vértice de conexión: 2 de llegada
    });
  });

  it('conexión por el extremo A (esB=false): las secciones se recorren en flujo inverso', () => {
    const { ramales, tramos } = filasDeSeccionesPartidas(
      {
        t: trazo(),
        splits: [{ frac: 0.5, key: 'B', nombre: 'B' }],
        origCon: 'A',
        esB: false,
        idxCon: 0,
        esDeriv: false,
      },
      deps(),
    );
    expect(tramos).toEqual([]);
    expect(ramales.map((r) => [r.nombre, r.con, r.id])).toEqual([
      ['R1', 'B', 'p1|RRCI8#s0r'],
      ['R2', 'A', 'p1|RRCI8#s1r'],
    ]);
    // La primera en flujo es el segmento de pts alto (rociador idx 4 a 0 m de su punta).
    expect(ramales[0].iniDibujo).toBe('finTxt');
    expect(ramales[0].posDib).toEqual([0]);
    expect(ramales[1].nudoEntrada).toBe('B');
    // Sección inferior: su punta es el split (frac 0.5) y el rociador de idx 0 queda a 20 m de arco de ahí.
    expect(ramales[1].posDib).toEqual([20]);
  });
});
