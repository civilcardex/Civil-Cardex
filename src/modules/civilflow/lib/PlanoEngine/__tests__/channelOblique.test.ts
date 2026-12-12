import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals } from './canvasFixture.ts';
import {
  geometriaCanalDesdePuntos,
  normalizarCanal,
  sanearCanalLegacy,
  sanearEsCanalIdFaltante,
  canalMarco,
  puntoEnCanalOBB,
  distPuntoACanalOBB,
  esquinasCanalOBB,
} from '../channelAssociation';

// 8 ítems canal/lluvias: diagonal + base-corta + renumber + etiqueta persistente.

beforeAll(() => {
  installCanvasGlobals();
  const globals = globalThis as Record<string, unknown>;
  globals.requestAnimationFrame ??= () => 0;
});

// pxToM stub: 1 unidad de plano = 1 cm (geometría pura, sin escala).
const pxToM = (d: number) => d / 100;

function cornersKey(obb: { x: number; y: number; w: number; h: number; angRad: number }): string {
  return esquinasCanalOBB(obb)
    .map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)
    .sort()
    .join('|');
}

describe('geometriaCanalDesdePuntos (eje + ancho para TODA orientación)', () => {
  it('arrastre exactamente horizontal: angulo 0, eje proyectado', () => {
    const g = geometriaCanalDesdePuntos({ x: 0, y: 0 }, { x: 300, y: 0 }, pxToM)!;
    expect(g.angulo).toBe(0);
    expect(g.longitudCm).toBeCloseTo(300, 1);
    expect(g.p2.x).toBeCloseTo(300, 6);
    expect(g.p2.y).toBeCloseTo(0, 6);
  });

  it('imán suave: a ~7.6° del horizontal el ángulo se acerca SIN saltar (0 < a < crudo)', () => {
    const g = geometriaCanalDesdePuntos({ x: 0, y: 0 }, { x: 300, y: 40 }, pxToM)!;
    const crudo = (Math.atan2(40, 300) * 180) / Math.PI;
    expect(g.angulo).toBeGreaterThan(0);
    expect(g.angulo).toBeLessThan(crudo);
    expect(g.p2.y).toBeGreaterThan(0);
    expect(g.p2.y).toBeLessThan(40);
  });

  it('imán suave continuo: en el borde de 15° el ángulo ES el crudo (transición sin salto)', () => {
    const p = { x: 300, y: 300 * Math.tan((15 * Math.PI) / 180) };
    const g = geometriaCanalDesdePuntos({ x: 0, y: 0 }, p, pxToM)!;
    expect(g.angulo).toBeCloseTo(15, 3);
  });

  it('arrastre vertical exacto: angulo 90 (el flujo lo fija el ancho)', () => {
    const g = geometriaCanalDesdePuntos({ x: 0, y: 0 }, { x: 0, y: 300 }, pxToM)!;
    expect(g.angulo).toBe(90);
    expect(g.p2.x).toBeCloseTo(0, 6);
    expect(g.p2.y).toBeCloseTo(300, 6);
  });

  it('diagonal 45° = eje libre: angulo≈45, longitud=hipotenusa', () => {
    const g = geometriaCanalDesdePuntos({ x: 0, y: 0 }, { x: 300, y: 300 }, pxToM)!;
    expect(g.angulo).toBeCloseTo(45, 0);
    expect(g.longitudCm).toBeCloseTo(Math.hypot(300, 300), 0);
    expect(g.p2).toEqual({ x: 300, y: 300 });
  });

  it('fuera de 15° del cardinal = ángulo libre (sin ajuste)', () => {
    const g = geometriaCanalDesdePuntos({ x: 0, y: 0 }, { x: 300, y: 120 }, pxToM)!;
    expect(g.angulo).toBeCloseTo(21.8, 0);
    expect(g.p2).toEqual({ x: 300, y: 120 });
  });

  it('doble-clic en el mismo sitio = null (degenerado)', () => {
    expect(geometriaCanalDesdePuntos({ x: 5, y: 5 }, { x: 5, y: 5 }, pxToM)).toBeNull();
  });

  it('imán protege el signo del wrap: bestK 90/180/270 funde hacia SU cardinal', () => {
    const L = 300;
    const p = (deg: number) => ({
      x: L * Math.cos((deg * Math.PI) / 180),
      y: L * Math.sin((deg * Math.PI) / 180),
    });
    // ~7° de 90°: funde ENTRE 83 y 90 (nunca cruza al otro lado del cardinal).
    const g90 = geometriaCanalDesdePuntos({ x: 0, y: 0 }, p(83), pxToM)!;
    expect(g90.angulo).toBeGreaterThan(83);
    expect(g90.angulo).toBeLessThan(90);
    expect(g90.angulo).toBeCloseTo(86.85, 1);
    // ~7° de 180°: queda ENTRE 173 y 180 (positivo — norm180 del crudo no voltea el lado).
    const g180 = geometriaCanalDesdePuntos({ x: 0, y: 0 }, p(173), pxToM)!;
    expect(g180.angulo).toBeGreaterThan(173);
    expect(g180.angulo).toBeLessThan(180);
    // ~7° de 270°: axDeg0=-97 funde a -93.15 — del lado de -90, NO de -83 (signo de norm180).
    const g270 = geometriaCanalDesdePuntos({ x: 0, y: 0 }, p(263), pxToM)!;
    expect(g270.angulo).toBeLessThan(-90);
    expect(g270.angulo).toBeGreaterThan(-97);
    expect(g270.angulo).toBeCloseTo(-93.15, 1);
    // Wrap de 180°: clic a 187° (axDeg0=-173) funde a -176.85, no a +183.
    const gW = geometriaCanalDesdePuntos({ x: 0, y: 0 }, p(187), pxToM)!;
    expect(gW.angulo).toBeLessThan(-173);
    expect(gW.angulo).toBeCloseTo(-176.85, 1);
  });
});

describe('normalizarCanal (ítem 5: base = lado corto)', () => {
  it('h>w rota -90° sin mover el rectángulo mundo', () => {
    const c: { x: number; y: number; longitud: number; base: number; angulo?: number } = {
      x: 10,
      y: 20,
      longitud: 40,
      base: 300,
      angulo: 0,
    };
    const antes = cornersKey(canalMarco(1, c));
    expect(normalizarCanal(1, c)).toBe(true);
    expect(c.longitud).toBe(300);
    expect(c.base).toBe(40);
    expect(c.angulo).toBe(-90);
    expect(cornersKey(canalMarco(1, c))).toBe(antes);
  });

  it('ya normal = no toca', () => {
    const c = { x: 10, y: 20, longitud: 300, base: 40, angulo: 0 };
    expect(normalizarCanal(1, c)).toBe(false);
    expect(c.angulo).toBe(0);
  });
});

describe('sanearCanalLegacy + canalMarco (mismo mundo que el AABB clásico)', () => {
  type CCanal = {
    x: number;
    y: number;
    longitud: number;
    base: number;
    angulo?: number;
    _canalFlowDir?: 'izquierda';
  };
  it('vertical legacy (base>longitud) → base-corta + 90°, mundo idéntico', () => {
    const legacy: CCanal = { x: 0, y: 0, longitud: 50, base: 200 };
    const antes = cornersKey(canalMarco(1, legacy));
    const c = { ...legacy };
    expect(sanearCanalLegacy(1, c)).toBe(true);
    expect(c.angulo).toBe(90);
    expect(c.longitud).toBe(200);
    expect(c.base).toBe(50);
    expect(cornersKey(canalMarco(1, c))).toBe(antes);
  });

  it('izquierda legacy inconsistente (base>longitud) → 90°, mundo idéntico al AABB', () => {
    // Ronda 9 C-6: la rama 'izquierda' no swapeaba dims en el caso h>w — re-anclaje con
    // marco 180° sacaba el rectángulo mundo de su sitio (fantasma oblicuo al cargar).
    const legacy: CCanal = {
      x: 40,
      y: 30,
      longitud: 50,
      base: 200,
      _canalFlowDir: 'izquierda',
    };
    const antes = cornersKey(canalMarco(1, legacy));
    const c = { ...legacy };
    expect(sanearCanalLegacy(1, c)).toBe(true);
    expect(c.angulo).toBe(90);
    expect(c.longitud).toBe(200);
    expect(c.base).toBe(50);
    expect(cornersKey(canalMarco(1, c))).toBe(antes);
  });

  it('horizontal legacy → angulo 0 sin mover nada', () => {
    const c: CCanal = { x: 5, y: 7, longitud: 200, base: 50 };
    sanearCanalLegacy(1, c);
    expect(c.angulo).toBe(0);
    expect(c.x).toBe(5);
    expect(c.longitud).toBe(200);
  });

  it('izquierda legacy → 180° con el mismo AABB', () => {
    const legacy: CCanal = { x: 0, y: 0, longitud: 200, base: 50, _canalFlowDir: 'izquierda' };
    const antes = cornersKey(canalMarco(1, legacy));
    const c = { ...legacy };
    sanearCanalLegacy(1, c);
    expect(c.angulo).toBe(180);
    expect(cornersKey(canalMarco(1, c))).toBe(antes);
  });

  it('idempotente: segunda pasada no toca', () => {
    const c: CCanal = { x: 50, y: 0, longitud: 200, base: 50, angulo: 90 };
    expect(sanearCanalLegacy(1, c)).toBe(false);
  });
});

describe('OBB diagonal: punto dentro/fuera y distancia', () => {
  // Canal diagonal 45°: origen (0,0), 200 x 40.
  const obb = canalMarco(1, { x: 0, y: 0, longitud: 200, base: 40, angulo: 45 });
  it('centro del eje dentro, esquinas AABB fuera', () => {
    const c = Math.SQRT1_2;
    expect(puntoEnCanalOBB(obb, 100 * c, 100 * c)).toBe(true);
    // Esquina del AABB (200,0): fuera del rombo.
    expect(puntoEnCanalOBB(obb, 200, 0)).toBe(false);
  });
  it('distancia 0 dentro, >0 fuera', () => {
    const c = Math.SQRT1_2;
    expect(distPuntoACanalOBB(obb, 100 * c, 100 * c)).toBe(0);
    expect(distPuntoACanalOBB(obb, 200, 0)).toBeGreaterThan(0);
  });
});

describe('sanearEsCanalIdFaltante (ítem 2: marca sobrevive sin migración)', () => {
  const canales = [{ id: 'CNL1-P1', x: 0, y: 0, longitud: 300, base: 40, angulo: 0 }];
  type CRamal = { id: string; net: string; tipo: string; pts: number[][]; esCanalId?: string };
  it('un extremo en la BOCA (borde corto) → marca', () => {
    // Ronda 9 C-2: la inferencia se restringe a la boca — un extremo en mitad del cuerpo
    // ya no marca (colector que pasa bajo el glifo quedaba fuera de las tablas).
    const ramales: CRamal[] = [
      {
        id: 'RS9',
        net: 'll',
        tipo: 'ramal',
        pts: [
          [0, 10],
          [10, 500],
        ],
      },
    ];
    expect(sanearEsCanalIdFaltante(1, ramales, canales)).toBe(1);
    expect(ramales[0].esCanalId).toBe('CNL1-P1');
  });
  it('extremo dentro del cuerpo (no boca) → sin marca (C-2)', () => {
    const ramales: CRamal[] = [
      {
        id: 'RS9',
        net: 'll',
        tipo: 'ramal',
        pts: [
          [100, 10],
          [100, 500],
        ],
      },
    ];
    expect(sanearEsCanalIdFaltante(1, ramales, canales)).toBe(0);
    expect(ramales[0].esCanalId).toBeUndefined();
  });
  it('dos extremos dentro → sin marca (ambiguo)', () => {
    const ramales: CRamal[] = [
      {
        id: 'RS9',
        net: 'll',
        tipo: 'ramal',
        pts: [
          [10, 10],
          [20, 20],
        ],
      },
    ];
    expect(sanearEsCanalIdFaltante(1, ramales, canales)).toBe(0);
    expect(ramales[0].esCanalId).toBeUndefined();
  });
  it('marca existente no se pisa', () => {
    const ramales: CRamal[] = [
      {
        id: 'RS9',
        net: 'll',
        tipo: 'ramal',
        pts: [
          [999, 999],
          [999, 999],
        ],
        esCanalId: 'CNL2',
      },
    ];
    expect(sanearEsCanalIdFaltante(1, ramales, canales)).toBe(0);
    expect(ramales[0].esCanalId).toBe('CNL2');
  });
});
