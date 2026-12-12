/**
 * M-02 (revisión 2026-12-11): la caminata del tronco y la ubicación por arco del
 * extractor RCI (Red Contra Incendio) se prueban puras, sin el pipeline del piso.
 * Longitudes en metros (posiciones del tronco: arco desde la derivación).
 */
import { describe, expect, it } from 'vitest';
import { caminarTronco, puntoEnTronco } from './trunk.ts';
import type { Punto, TrazoDib } from './types.ts';

// Contador mutable a propósito: `orden` crece en cada `trazo()` (orden de dibujo).
let nOrden = 0;
/** Trazo sintético a→b con `orden` correlativo (de ahí el contador de arriba). */
const trazo = (id: string, a: Punto, b: Punto, L: number, over: Partial<TrazoDib> = {}): TrazoDib =>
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
    },
    a,
    b,
    L,
    roci: 0,
    rociTot: 0,
    acc: [],
    mat: 'Acero SCH 40',
    dn: '2"',
    orden: ++nOrden,
    ...over,
  }) as unknown as TrazoDib;

const sinDerivFinal = () => false;

describe('caminarTronco', () => {
  it('encadena desde la derivación hacia lo remoto y devuelve el orden remoto→derivación', () => {
    const t1 = trazo('t1', { x: 0, y: 0 }, { x: 10, y: 0 }, 10);
    const t2 = trazo('t2', { x: 10, y: 0 }, { x: 20, y: 0 }, 10);
    const r = caminarTronco([t1, t2], { x: 0, y: 0 }, sinDerivFinal);
    expect(r.tronco.map((x) => x.t.id)).toEqual(['t2', 't1']);
    expect(r.totalTronco).toBe(20);
    expect(r.troncoPos.map((x) => [x.o, x.fin])).toEqual([
      [0, 10],
      [10, 20],
    ]);
    // t1 se acopla por su INICIO a la derivación: su flujo descarga por el otro extremo.
    expect(r.flujoDesdeFin.get('t1')).toBe(false);
  });

  it('un trazo con rociadores o marcado final de derivación no entra al tronco', () => {
    const t1 = trazo('t1', { x: 0, y: 0 }, { x: 10, y: 0 }, 10);
    const conRoc = trazo('t2', { x: 10, y: 0 }, { x: 20, y: 0 }, 10, { rociTot: 2 });
    const derivFinal = trazo('t3', { x: 20, y: 0 }, { x: 30, y: 0 }, 10);
    const r = caminarTronco([t1, conRoc, derivFinal], { x: 0, y: 0 }, (el) => el.id === 't3');
    expect(r.tronco.map((x) => x.t.id)).toEqual(['t1']);
    expect(r.enTronco.has(conRoc.orden)).toBe(false);
  });

  it('si la cadena se ramifica gana la continuación más larga', () => {
    const t1 = trazo('t1', { x: 0, y: 0 }, { x: 10, y: 0 }, 10);
    const corta = trazo('corta', { x: 10, y: 0 }, { x: 12, y: 0 }, 2);
    const larga = trazo('larga', { x: 10, y: 0 }, { x: 30, y: 0 }, 20);
    const r = caminarTronco([t1, corta, larga], { x: 0, y: 0 }, sinDerivFinal);
    expect(r.tronco.map((x) => x.t.id)).toEqual(['larga', 't1']);
  });
});

describe('puntoEnTronco', () => {
  it('resuelve el punto medio por arco y respeta piezas desde el fin', () => {
    const t1 = trazo('t1', { x: 0, y: 0 }, { x: 10, y: 0 }, 10);
    const r = caminarTronco([t1], { x: 10, y: 0 }, sinDerivFinal); // remoto en 0,0
    const medio = puntoEnTronco(r.troncoPos, 5);
    expect(medio).not.toBeNull();
    expect(medio!.x).toBeCloseTo(5, 6);
    expect(medio!.y).toBeCloseTo(0, 6);
  });

  it('una posición fuera del tronco devuelve null', () => {
    const t1 = trazo('t1', { x: 0, y: 0 }, { x: 10, y: 0 }, 10);
    const r = caminarTronco([t1], { x: 10, y: 0 }, sinDerivFinal);
    expect(puntoEnTronco(r.troncoPos, 99)).toBeNull();
  });
});
