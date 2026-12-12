import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals, makeCanvas } from './canvasFixture.ts';
import {
  geometriaCanalDesdePuntos,
  geometriaCanalAncho,
  canalMarco,
  puntoEnCanalOBB,
} from '../channelAssociation';
import { handleCanalDown, commitCanalAncho } from '../drawingCreations.ts';
import { handleKeyDown } from '../handleKeyDown.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';

import type PlanoEngine from '../PlanoEngine.ts';

// 8 ítems canal/lluvias: diagonal + base-corta + renumber + etiqueta persistente.

beforeAll(() => {
  installCanvasGlobals();
  const globals = globalThis as Record<string, unknown>;
  globals.requestAnimationFrame ??= () => 0;
});

function makeEngine(): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  eng.activeNetworks = new Set(['ll', 'recolectora']);
  eng.nivelActual = { label: 'P1', n: 1, npt: 0 } as never;
  return eng;
}

// pxToM stub: 1 unidad de plano = 1 cm (geometría pura, sin escala).
const pxToM = (d: number) => d / 100;

describe('fase de ancho diagonal — 3er clic (ancho libre)', () => {
  const eje = { x1: 0, y1: 0, x2: 300, y2: 0 };
  it('ancho = distancia perpendicular del clic al eje, del lado del clic', () => {
    const g = geometriaCanalAncho(eje, { x: 150, y: 50 }, pxToM, 1)!;
    expect(g.baseCm).toBeCloseTo(50, 0);
    expect(g.longitudCm).toBeCloseTo(300, 0);
    expect(g.angulo).toBe(0);
    // Lado +Y: origen intacto, clic sobre el borde lejano.
    expect(g.x).toBe(0);
    expect(g.y).toBe(0);
    const obb = canalMarco(1, { x: g.x, y: g.y, longitud: g.longitudCm, base: g.baseCm });
    expect(puntoEnCanalOBB(obb, 150, 50)).toBe(true);
  });
  it('lado −Y: origen desplazado, mismo ángulo, clic sobre el borde', () => {
    const g = geometriaCanalAncho(eje, { x: 150, y: -50 }, pxToM, 1)!;
    expect(g.baseCm).toBeCloseTo(50, 0);
    expect(g.angulo).toBe(0);
    expect(g.y).toBeCloseTo(-50, 6);
    const obb = canalMarco(1, { x: g.x, y: g.y, longitud: g.longitudCm, base: g.baseCm });
    expect(puntoEnCanalOBB(obb, 150, -50)).toBe(true);
  });
  it('clic sobre el eje = ancho mínimo 1cm (no degenera)', () => {
    const g = geometriaCanalAncho(eje, { x: 150, y: 0 }, pxToM, 1)!;
    expect(g.baseCm).toBe(1);
    expect(g.longitudCm).toBeCloseTo(300, 0);
  });
  it('eje degenerado = null', () => {
    const g = geometriaCanalAncho({ x1: 5, y1: 5, x2: 5, y2: 5 }, { x: 9, y: 9 }, pxToM, 1);
    expect(g).toBeNull();
  });
  it('eje diagonal conserva el ángulo y el largo', () => {
    const g = geometriaCanalAncho(
      { x1: 0, y1: 0, x2: 300, y2: 300 },
      { x: 150, y: 250 },
      pxToM,
      1,
    )!;
    expect(g.angulo).toBeCloseTo(45, 0);
    expect(g.longitudCm).toBeCloseTo(Math.hypot(300, 300), 0);
    expect(g.baseCm).toBeGreaterThan(1);
  });

  it('alargamiento en vivo: cursor más allá del extremo (t>1) alarga la longitud', () => {
    const g = geometriaCanalAncho({ x1: 0, y1: 0, x2: 300, y2: 0 }, { x: 450, y: 40 }, pxToM, 1)!;
    // El pie proyecta a t=1.5 → el canal crece hasta 450px; el ancho sigue midiendo la
    // distancia perpendicular a la RECTA del eje original (40px).
    expect(g.longitudCm).toBeGreaterThan(300);
    expect(g.longitudCm).toBeCloseTo(450, 0);
    expect(g.baseCm).toBeCloseTo(40, 0);
    expect(g.angulo).toBe(0);
  });

  it('flujo motor: 2º clic diagonal NO crea (fija eje), 3º crea delgado', () => {
    const eng = makeEngine();
    handleCanalDown(eng as never, 0, 0);
    // Eje diagonal 45° en px de plano (scaleM 0.5: 424px ≈ 5.6m).
    handleCanalDown(eng as never, 300, 300);
    expect(eng.bajantes.filter((b) => b.tipo === 'canal')).toHaveLength(0);
    expect(eng._canalEje).toEqual({ x1: 0, y1: 0, x2: 300, y2: 300 });
    // 3er clic apenas fuera del eje → canal DELGADO (antes: ancho fijo = lado corto).
    const d = Math.SQRT1_2;
    commitCanalAncho(eng as never, 150 - 8 * d, 150 + 8 * d);
    const canales = eng.bajantes.filter((b) => b.tipo === 'canal');
    expect(canales).toHaveLength(1);
    expect(eng._canalEje).toBeNull();
    // 8px ⊥ al eje a scaleM 0.5 ≈ 10.6cm — delgado de verdad, no los ~300 del arrastre.
    expect(canales[0].base).toBeLessThan(30);
    expect(canales[0].base).toBeGreaterThanOrEqual(1);
    expect(canales[0].angulo).toBeCloseTo(45, 0);
  });

  it('flujo motor: horizontal IGUAL que diagonal — 2º clic fija eje ajustado, 3º crea', () => {
    const eng = makeEngine();
    handleCanalDown(eng as never, 0, 0);
    // Trazo horizontal exacto (el imán suave, testeado arriba, acerca los casi-horizontales).
    handleCanalDown(eng as never, 500, 0);
    expect(eng.bajantes.filter((b) => b.tipo === 'canal')).toHaveLength(0);
    expect(eng._canalEje).toEqual({ x1: 0, y1: 0, x2: 500, y2: 0 });
    // 3er clic 40px bajo el eje = el ancho; el canal nace horizontal.
    commitCanalAncho(eng as never, 250, 40);
    const canales = eng.bajantes.filter((b) => b.tipo === 'canal');
    expect(canales).toHaveLength(1);
    expect(canales[0].angulo).toBe(0);
    expect(canales[0].base).toBeGreaterThanOrEqual(1);
  });

  it('guardarraíl 20 cm: clic a <6 px del eje en fase-ancho → commit produce el mínimo', () => {
    const eng = makeEngine();
    handleCanalDown(eng as never, 0, 0);
    handleCanalDown(eng as never, 500, 0);
    // Clic a 2 px del eje (doble-clic de término): el commit infla al mínimo — el MISMO
    // criterio que el ghost ahora muestra vía puntoAnchoMinimo.
    commitCanalAncho(eng as never, 250, 2);
    const canales = eng.bajantes.filter((b) => b.tipo === 'canal');
    expect(canales).toHaveLength(1);
    // A scaleM 0.5: 20 cm ≈ 15.1 px → pxToM(15.1) ≈ 0.2 m → base 20.
    expect(canales[0].base).toBeCloseTo(20, 1);
    // El clic quedó del lado +Y: el origen no se desplaza.
    expect(canales[0].y).toBe(0);
  });

  it('flujo motor: el eje committea el extremo magnetizado g.p2, no el mouse crudo', () => {
    const eng = makeEngine();
    eng.activeNet = 'll'; // el snap solo pega entre redes enlazadas (misma red aquí)
    // Nodo existente cerca del 2º clic: el segmento se ALEJA del clic, así el snap de cuerpo
    // (12 px) no dispara y pega el nodo exacto (16 px); el imán (~7.6° del horizontal) ajusta
    // el extremo del eje a g.p2 — nunca el punto crudo del cursor.
    eng.ramales.push({
      id: 'R0',
      net: 'll',
      tipo: 'ramal',
      label: 'RS0',
      pts: [
        [300, 40],
        [340, 40],
      ],
      labelX: 320,
      labelY: 60,
      labelAngle: 0,
      totalL: 1,
    } as never);
    handleCanalDown(eng as never, 0, 0);
    handleCanalDown(eng as never, 286, 40); // a 14 px del nodo (300,40): snap de nodo, no de cuerpo
    const g = geometriaCanalDesdePuntos({ x: 0, y: 0 }, { x: 300, y: 40 }, pxToM)!;
    expect(eng._canalEje).not.toBeNull();
    expect(eng._canalEje!.x2).toBeCloseTo(g.p2.x, 6);
    expect(eng._canalEje!.y2).toBeCloseTo(g.p2.y, 6);
    // El crudo era (300,40): p2 queda fundido hacia el eje horizontal (y < 40).
    expect(eng._canalEje!.y2).toBeLessThan(40);
  });

  it('Escape cancela la fase de ancho sin crear', () => {
    const eng = makeEngine();
    eng.tool = 'canal';
    handleCanalDown(eng as never, 0, 0);
    handleCanalDown(eng as never, 300, 300);
    expect(eng._canalEje).not.toBeNull();
    handleKeyDown(
      eng as never,
      {
        key: 'Escape',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        target: { tagName: 'CANVAS' },
        preventDefault: () => {},
      } as unknown as KeyboardEvent,
    );
    expect(eng._canalEje).toBeNull();
    expect(eng.bajantes.filter((b) => b.tipo === 'canal')).toHaveLength(0);
  });
});
