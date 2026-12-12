/**
 * M-02b (revisión 2026-12-11): caminata de conectores a punto fijo del extractor RCI
 * (Red Contra Incendio). Escenario: un tronco de 10 m ([0,0]→[10,0]), un ramal
 * conectado con clave 'M' y dos trazos sin rociadores: t2 une el tronco a mitad
 * (pos 5, sin nudo → lo crea) con el cuerpo del ramal, y t3 (listado ANTES que t2)
 * solo resuelve su extremo libre contra el conector ya resuelto.
 */
import { describe, expect, it } from 'vitest';
import { caminarConectores } from './connectorWalk.ts';
import type { NudoExtraido } from './nodes.ts';
import type { TrazoDib } from './types.ts';

/** Trazo sintético de 10 m (sin rociadores); cada caso pisa pts/clave/orden según escenario. */
const trazo = (over: Partial<TrazoDib>): TrazoDib =>
  ({
    id: 'p1|x',
    el: {
      id: 'x',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [10, 0],
      ],
    },
    a: { x: 0, y: 0 },
    b: { x: 10, y: 0 },
    L: 10,
    roci: 0,
    rociTot: 0,
    acc: [],
    mat: '',
    dn: '',
    orden: 1,
    ...over,
  }) as unknown as TrazoDib;

describe('caminarConectores', () => {
  it('resuelve a punto fijo en orden de dibujo y crea el nudo nuevo sobre el tronco', () => {
    const tTronco = trazo({ id: 'p1|t1', orden: 1 });
    const t2 = trazo({
      id: 'p1|t2',
      orden: 2,
      el: {
        id: 't2',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [5, 0],
          [25, 0],
        ],
      },
      a: { x: 5, y: 0 },
      b: { x: 25, y: 0 },
      L: 20,
    });
    const t3 = trazo({
      id: 'p1|t3',
      orden: 3,
      el: {
        id: 't3',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [25, 4],
          [5, 0],
        ],
      },
      a: { x: 25, y: 4 },
      b: { x: 5, y: 0 },
      L: 0.4,
    });
    const tRamal = trazo({
      id: 'p1|r1',
      orden: 90,
      roci: 1,
      rociTot: 1,
      L: 1,
      el: {
        id: 'r1',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [20, 0],
          [30, 0],
        ],
      },
      a: { x: 20, y: 0 },
      b: { x: 30, y: 0 },
    });
    const nudos: NudoExtraido[] = [];
    const letrasDePos = new Map<string, string>();
    let sig = 0;
    const { conectores, enConector } = caminarConectores({
      trazos: [t3, t2, tRamal, tTronco],
      troncoPos: [{ t: tTronco, o: 0, fin: 10, remotoEsA: true }],
      posMont: { x: 100, y: 100 },
      totalTronco: 10,
      conDe: new Map([[90, 'M']]),
      conexiones: new Map([[90, { pos: 0, punto: { x: 25, y: 0 } }]]),
      mPorPx: 1,
      letraDeriv: 'C',
      nudos,
      letrasDePos,
      clavesUsadas: new Set(['C']),
      nextAutoClave: () => ['D', 'E', 'F'][sig++] ?? 'Z',
      nombreEnPunto: () => '',
      claveSplitEn: () => null,
      enTronco: new Set([1]),
    });
    // t3 va primero en el dibujo pero solo entra en la segunda pasada (punto fijo):
    // queda DESPUÉS de t2 en la salida, con de = la 'a' resuelta de t2 vía su extremo b.
    expect(conectores.map((c) => [c.t.id, c.de, c.a])).toEqual([
      ['p1|t2', 'D', 'M'],
      ['p1|t3', 'M', 'D'],
    ]);
    expect([...enConector].sort()).toEqual([2, 3]);
    // El contacto a mitad del tronco creó el nudo D en pos 5 y lo registró por posición.
    expect(nudos).toEqual([{ pos: 5, letra: 'D', ramales: [], def: false, nombre: undefined }]);
    expect(letrasDePos.get('5.0000')).toBe('D');
  });

  it('un puente cuyos dos contactos caen en la misma letra no se exporta', () => {
    const tTronco = trazo({ id: 'p1|t1', orden: 1 });
    const puente = trazo({
      id: 'p1|tp',
      orden: 2,
      el: {
        id: 'tp',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [100, 100],
          [101, 100],
        ],
      },
      a: { x: 100, y: 100 },
      b: { x: 101, y: 100 },
      L: 1,
    });
    const nudos: NudoExtraido[] = [];
    const { conectores, enConector } = caminarConectores({
      trazos: [puente, tTronco],
      troncoPos: [{ t: tTronco, o: 0, fin: 10, remotoEsA: true }],
      posMont: { x: 100, y: 100 },
      totalTronco: 10,
      conDe: new Map(),
      conexiones: new Map(),
      mPorPx: 1,
      letraDeriv: 'C',
      nudos,
      letrasDePos: new Map(),
      clavesUsadas: new Set(['C']),
      nextAutoClave: () => 'D',
      nombreEnPunto: () => '',
      claveSplitEn: () => null,
      enTronco: new Set([1]),
    });
    // Ambos extremos tocan el montante (letra C): puente redundante C→C, fuera sin aviso.
    expect(conectores).toEqual([]);
    expect(enConector.size).toBe(0);
    expect(nudos).toEqual([]);
  });

  it('H-03: contacto sobre ramal suelto nombrado reserva la clave y la registra con su punto', () => {
    /* c1: montante (100,100) → cuerpo del suelto en (25,0); el punto trae nombre propio
     * 'X'. La clave X queda en clavesUsadas y se registra para la pasada de sueltos. */
    const suelto = trazo({
      id: 'p1|s1',
      orden: 90,
      roci: 1,
      rociTot: 1,
      L: 10,
      el: {
        id: 's1',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [20, 0],
          [30, 0],
        ],
      },
      a: { x: 20, y: 0 },
      b: { x: 30, y: 0 },
    });
    const c1 = trazo({
      id: 'p1|c1',
      orden: 2,
      el: {
        id: 'c1',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [100, 100],
          [25, 0],
        ],
      },
      a: { x: 100, y: 100 },
      b: { x: 25, y: 0 },
      L: 125,
    });
    const clavesUsadas = new Set(['C']);
    const registros: { nombre: string; clave: string; punto: { x: number; y: number } }[] = [];
    const { conectores } = caminarConectores({
      trazos: [c1, suelto],
      troncoPos: [],
      posMont: { x: 100, y: 100 },
      totalTronco: 0,
      conDe: new Map(),
      conexiones: new Map(),
      mPorPx: 1,
      letraDeriv: 'C',
      nudos: [],
      letrasDePos: new Map(),
      clavesUsadas,
      registrarContacto: (nombre, clave, punto) => registros.push({ nombre, clave, punto }),
      nextAutoClave: () => 'D',
      nombreEnPunto: (p) => (p.x === 25 && p.y === 0 ? 'X' : ''),
      claveSplitEn: () => null,
      enTronco: new Set(),
    });
    expect(conectores.map((c) => [c.t.id, c.de, c.a])).toEqual([['p1|c1', 'C', 'X']]);
    expect(clavesUsadas.has('X')).toBe(true);
    expect(registros).toEqual([{ nombre: 'X', clave: 'X', punto: { x: 25, y: 0 } }]);
  });

  it('H-03: dos conectores homónimos lejanos reciben claves distintas; en el mismo punto comparten', () => {
    /* c1 y c2 apoyan en puntos lejanos con el mismo nombre 'X' → X y automática (D).
     * c3 apoya en el MISMO punto que c1 → reutiliza X. */
    const mkSuelto = (id: string, orden: number, x1: number, x2: number) =>
      trazo({
        id: `p1|${id}`,
        orden,
        roci: 1,
        rociTot: 1,
        L: 10,
        el: {
          id,
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [x1, 0],
            [x2, 0],
          ],
        },
        a: { x: x1, y: 0 },
        b: { x: x2, y: 0 },
      });
    const mkConector = (id: string, orden: number, bx: number) =>
      trazo({
        id: `p1|${id}`,
        orden,
        el: {
          id,
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [100, 100],
            [bx, 0],
          ],
        },
        a: { x: 100, y: 100 },
        b: { x: bx, y: 0 },
        L: 125,
      });
    const c1 = mkConector('c1', 2, 25);
    const c2 = mkConector('c2', 3, 85);
    const c3 = mkConector('c3', 4, 25);
    const registros: { nombre: string; clave: string; punto: { x: number; y: number } }[] = [];
    const { conectores } = caminarConectores({
      trazos: [c1, c2, c3, mkSuelto('s1', 90, 20, 30), mkSuelto('s2', 91, 80, 90)],
      troncoPos: [],
      posMont: { x: 100, y: 100 },
      totalTronco: 0,
      conDe: new Map(),
      conexiones: new Map(),
      mPorPx: 1,
      letraDeriv: 'C',
      nudos: [],
      letrasDePos: new Map(),
      clavesUsadas: new Set(['C']),
      registrarContacto: (nombre, clave, punto) => registros.push({ nombre, clave, punto }),
      nextAutoClave: () => 'D',
      nombreEnPunto: (p) => (p.y === 0 && (p.x === 25 || p.x === 85) ? 'X' : ''),
      claveSplitEn: () => null,
      enTronco: new Set(),
    });
    expect(conectores.map((c) => [c.t.id, c.de, c.a])).toEqual([
      ['p1|c1', 'C', 'X'],
      ['p1|c2', 'C', 'D'],
      ['p1|c3', 'C', 'X'],
    ]);
    expect(registros).toEqual([
      { nombre: 'X', clave: 'X', punto: { x: 25, y: 0 } },
      { nombre: 'X', clave: 'D', punto: { x: 85, y: 0 } },
    ]);
  });
});
