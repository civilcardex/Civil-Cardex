/**
 * H-03: al abrir un plano, fusionarCodosRci NO debe fusionar una esquina cuya punta
 * compartida trae nombre propio digitado (ini/fin): el extractor rci (Red Contra
 * Incendio) lo lee como nudo definido y la fusión lo borraría (splice + interiorización).
 * Ej: A termina en [100,0] con fin «B» y B nace ahí → siguen siendo 2 ramales con «B» intacto.
 */
import { describe, expect, it } from 'vitest';
import { fusionarCodosRci, limpiarCodosEnBajantes } from '../rciCornerMerge.ts';
import { mkRamal as mk } from './ramalFixtures.ts';
import type { IPlanoEngineCore, PlanoBajante, PlanoRamal } from '../PlanoState.ts';

const PTS_A = [
  [0, 0],
  [100, 0],
];
const PTS_A_REV = [
  [100, 0],
  [0, 0],
];
const PTS_B = [
  [100, 0],
  [100, 100],
];
const PTS_B_REV = [
  [100, 100],
  [100, 0],
];

function makeEngine(ramales: PlanoRamal[], bajantes: PlanoBajante[] = []): IPlanoEngineCore {
  return {
    ramales,
    bajantes,
    crossFloorGhosts: [],
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    _teeRciPendiente: null,
    selId: null,
    pxToM: (px: number) => px,
  } as unknown as IPlanoEngineCore;
}

/** Esquina perpendicular A(pts[0]→[100,0]→…) + B en [100,0]; nombreEn pone el nombre en la punta compartida de ese ramal. */
function esquina(opts: {
  aReverso?: boolean;
  bReverso?: boolean;
  nombreEn?: 'a' | 'b';
  nombre?: string;
}): { a: PlanoRamal; b: PlanoRamal; leerNombre: () => string } {
  const { aReverso = false, bReverso = false, nombreEn, nombre = 'B' } = opts;
  const a = mk(
    'RRCI1',
    'rci',
    (aReverso ? PTS_A_REV : PTS_A).map((p) => [...p]),
  );
  const b = mk(
    'RRCI2',
    'rci',
    (bReverso ? PTS_B_REV : PTS_B).map((p) => [...p]),
  );
  if (nombreEn === 'a') {
    if (aReverso) a.ini = nombre;
    else a.fin = nombre;
  }
  if (nombreEn === 'b') {
    if (bReverso) b.fin = nombre;
    else b.ini = nombre;
  }
  const leerNombre = () =>
    nombreEn === 'a'
      ? aReverso
        ? a.ini
        : a.fin
      : nombreEn === 'b'
        ? bReverso
          ? b.fin
          : b.ini
        : '';
  return { a, b, leerNombre };
}

describe('fusionarCodosRci — punta compartida con nombre propio (H-03)', () => {
  it('A.fin × B.ini con nombre en A: no fusiona y conserva nombre y trazos', () => {
    const { a, b, leerNombre } = esquina({ nombreEn: 'a' });
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(false);
    expect(engine.ramales).toHaveLength(2);
    expect(leerNombre()).toBe('B');
    expect(a.pts).toEqual(PTS_A);
    expect(b.pts).toEqual(PTS_B);
  });

  it('A.fin × B.fin con nombre en B: no fusiona y conserva nombre y trazos', () => {
    const { a, b, leerNombre } = esquina({ bReverso: true, nombreEn: 'b' });
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(false);
    expect(engine.ramales).toHaveLength(2);
    expect(leerNombre()).toBe('B');
    expect(a.pts).toEqual(PTS_A);
    expect(b.pts).toEqual(PTS_B_REV);
  });

  it('A.ini × B.ini con nombre en A: no fusiona y conserva nombre y trazos', () => {
    const { a, b, leerNombre } = esquina({ aReverso: true, nombreEn: 'a' });
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(false);
    expect(engine.ramales).toHaveLength(2);
    expect(leerNombre()).toBe('B');
    expect(a.pts).toEqual(PTS_A_REV);
    expect(b.pts).toEqual(PTS_B);
  });

  it('A.ini × B.fin con nombre en B: no fusiona y conserva nombre y trazos', () => {
    const { a, b, leerNombre } = esquina({ aReverso: true, bReverso: true, nombreEn: 'b' });
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(false);
    expect(engine.ramales).toHaveLength(2);
    expect(leerNombre()).toBe('B');
    expect(a.pts).toEqual(PTS_A_REV);
    expect(b.pts).toEqual(PTS_B_REV);
  });

  it('esquina anónima compatible: fusiona como antes (un ramal, codo marcado)', () => {
    const { a, b } = esquina({});
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(true);
    expect(engine.ramales).toHaveLength(1);
    expect(engine.ramales[0].pts).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
    ]);
    expect(engine.ramales[0].accMed?.accMed1).toBe('codo90rc');
  });
});

describe('fusionarCodosRci — criterio de nombre propio (el mismo del extractor)', () => {
  it('abreviatura de accesorio «C90C» en la punta: no es nombre propio, fusiona', () => {
    const { a, b } = esquina({ nombreEn: 'a', nombre: 'C90C' });
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(true);
    expect(engine.ramales).toHaveLength(1);
  });

  it('código de otro ramal «RRCI2» en la punta: no es nombre propio, fusiona', () => {
    const { a, b } = esquina({ nombreEn: 'a', nombre: 'RRCI2' });
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(true);
    expect(engine.ramales).toHaveLength(1);
  });

  it('etiqueta de rociador «ROCIADOR#1» en la punta: no es nombre propio, fusiona', () => {
    const { a, b } = esquina({ nombreEn: 'a', nombre: 'ROCIADOR#1' });
    const engine = makeEngine([a, b]);

    expect(fusionarCodosRci(engine)).toBe(true);
    expect(engine.ramales).toHaveLength(1);
  });

  it('código de montante rci «MRCI1» en la punta: no es nombre propio, fusiona', () => {
    const { a, b } = esquina({ nombreEn: 'a', nombre: 'MRCI1' });
    const montante = {
      id: 'MRCI1',
      net: 'rci',
      tipo: 'montante',
      code: 'MRCI1',
      x: 500,
      y: 500,
    } as unknown as PlanoBajante;
    const engine = makeEngine([a, b], [montante]);

    expect(fusionarCodosRci(engine)).toBe(true);
    expect(engine.ramales).toHaveLength(1);
  });
});

describe('limpiarCodosEnBajantes — datos viejos con codo estampado sobre la vertical', () => {
  const montante = {
    id: 'MRCI1',
    net: 'rci',
    tipo: 'montante',
    code: 'MRCI1',
    x: 100,
    y: 0,
  } as unknown as PlanoBajante;

  it('quita codo90rc de extremo y de vértice interior sobre el bajante y limpia el ini/fin «C90C»', () => {
    const a = mk(
      'RRCI1',
      'rci',
      [
        [0, 0],
        [100, 0],
      ],
      {
        accesorioFin: 'codo90rc',
        fin: 'C90C',
      },
    );
    const b = mk(
      'RRCI2',
      'rci',
      [
        [0, 0],
        [100, 0],
        [100, 100],
      ],
      {
        accMed: { accMed1: 'codo90rc' },
      },
    );
    const engine = makeEngine([a, b], [montante]);

    expect(limpiarCodosEnBajantes(engine)).toBe(true);
    expect(a.accesorioFin).toBe('');
    expect(a.fin).toBe('');
    expect(b.accMed).toEqual({});
    expect(b.pts).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
    ]);
  });

  it('no toca codos ni otros accesorios fuera de un bajante', () => {
    const a = mk(
      'RRCI1',
      'rci',
      [
        [0, 0],
        [50, 0],
        [50, 50],
      ],
      {
        accMed: { accMed1: 'codo90rc' },
        accesorioFin: 'rociador',
      },
    );
    const engine = makeEngine([a], [montante]);

    expect(limpiarCodosEnBajantes(engine)).toBe(false);
    expect(a.accMed).toEqual({ accMed1: 'codo90rc' });
    expect(a.accesorioFin).toBe('rociador');
  });
});
