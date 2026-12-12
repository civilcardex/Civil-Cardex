/**
 * M-02 (revisión 2026-12-11): nombres propios, agrupación de nudos por posición y claves
 * automáticas del extractor RCI (Red Contra Incendio), puros. Coordenadas en metros.
 */
import { describe, expect, it } from 'vitest';
import { crearNombresPropios, crearNextAutoClave, nudosDeConexiones } from './nodes.ts';
import type { Punto, TrazoDib } from './types.ts';

/** Trazo sintético a→b (10 m) con nombres de extremo ini/fin ya digitados o vacíos. */
const trazo = (id: string, a: Punto, b: Punto, ini = '', fin = '', over: Partial<TrazoDib> = {}) =>
  ({
    id,
    el: {
      id,
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [a.x, a.y],
        [b.x, b.y],
      ],
      ini,
      fin,
    },
    a,
    b,
    L: 10,
    roci: 0,
    rociTot: 0,
    acc: [],
    mat: 'Acero SCH 40',
    dn: '2"',
    orden: 1,
    ...over,
  }) as unknown as TrazoDib;

describe('crearNombresPropios', () => {
  it('el nombre digitado manda; los códigos automáticos del motor no son nombres', () => {
    const t1 = trazo('RRCI1', { x: 0, y: 0 }, { x: 10, y: 0 }, 'B', 'C90C');
    const t2 = trazo('RRCI2', { x: 10, y: 0 }, { x: 20, y: 0 }, 'RRCI1', 'MRCI1');
    const n = crearNombresPropios([t1, t2], [{ code: 'MRCI1' }]);
    expect(n.nombrePropioDe(t1.el, true)).toBe('B');
    expect(n.nombrePropioDe(t1.el, false)).toBe(''); // abreviatura de accesorio
    expect(n.nombrePropioDe(t2.el, true)).toBe(''); // id de otro ramal
    expect(n.nombrePropioDe(t2.el, false)).toBe(''); // código de montante
    expect([...n.nombresUsuario]).toEqual(['B']);
  });

  it('nombreEnPunto encuentra el nombre del extremo que cae en el punto', () => {
    const t1 = trazo('R1', { x: 0, y: 0 }, { x: 10, y: 0 }, '', 'TEE-2');
    const n = crearNombresPropios([t1], []);
    expect(n.nombreEnPunto({ x: 10, y: 0 })).toBe('TEE-2');
    expect(n.nombreEnPunto({ x: 99, y: 99 })).toBe('');
  });
});

const punto = (pos: number): Punto => ({ x: pos, y: 0 });

describe('nudosDeConexiones', () => {
  it('agrupa conexiones cercanas, separa por el gap y deja la derivación al final', () => {
    const r = nudosDeConexiones({
      porPos: [
        { orden: 1, pos: 2, punto: punto(2) },
        { orden: 2, pos: 2.2, punto: punto(2.2) },
        { orden: 3, pos: 8, punto: punto(8) },
        { orden: 4, pos: 19.9, punto: punto(19.9) },
      ],
      totalTronco: 20,
      gapNudo: 0.5,
      puntoTroncoEn: (pos) => punto(pos),
      nombreEnPunto: () => '',
      deriv: true,
      posMont: punto(20),
    });
    expect(r.nudos.map((n) => [n.letra, n.ramales])).toEqual([
      ['A', [1, 2]],
      ['B', [3]],
    ]);
    expect(r.letraDeriv).toBe('C');
    expect(r.conDe.get(1)).toBe('A');
    expect(r.conDe.get(2)).toBe('A');
    expect(r.conDe.get(4)).toBe('C');
    expect(r.letrasDePos.get('20.0000')).toBe('C');
  });

  it('el nombre propio del punto marca el nudo como definido', () => {
    const r = nudosDeConexiones({
      porPos: [{ orden: 1, pos: 5, punto: punto(5) }],
      totalTronco: 20,
      gapNudo: 0.5,
      puntoTroncoEn: (pos) => punto(pos),
      nombreEnPunto: () => 'TEE-2',
      deriv: false,
      posMont: punto(0),
    });
    expect(r.nudos[0]).toMatchObject({ letra: 'A', def: true, nombre: 'TEE-2' });
    expect(r.nombreDerivU).toBe('');
  });
});

describe('crearNextAutoClave', () => {
  it('salta claves y nombres del usuario ya usados', () => {
    const { nextAutoClave, clavesUsadas } = crearNextAutoClave(
      [{ letra: 'A' }, { letra: 'B' }],
      'C',
      new Set(['D']),
    );
    expect(nextAutoClave()).toBe('E');
    expect(clavesUsadas.has('E')).toBe(true);
    expect(nextAutoClave()).toBe('F');
  });
});
