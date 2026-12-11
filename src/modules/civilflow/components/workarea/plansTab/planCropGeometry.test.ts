import { describe, expect, it } from 'vitest';
import {
  esquinasDeRect,
  normalizarRect,
  puntoPaginaNormalizado,
  zoomAcotado,
} from './planCropGeometry.ts';

// Geometría del recorte de planos (revisión 2026-12-11): pura y sin canvas.

describe('normalizarRect', () => {
  it('acepta esquinas en cualquier orden y devuelve medidas positivas', () => {
    const r = normalizarRect({ x0: 0.8, y0: 0.9, x1: 0.2, y1: 0.1 })!;
    expect(r.x).toBeCloseTo(0.2, 6);
    expect(r.y).toBeCloseTo(0.1, 6);
    expect(r.w).toBeCloseTo(0.6, 6);
    expect(r.h).toBeCloseTo(0.8, 6);
  });

  it('sin recorte devuelve null', () => {
    expect(normalizarRect(null)).toBeNull();
  });
});

describe('puntoPaginaNormalizado', () => {
  it('convierte el puntero a fracción de página y recorta a 0..1', () => {
    const base = { zoom: 2, offX: 0, offY: 0, pageW: 100, pageH: 100 };
    expect(puntoPaginaNormalizado({ ...base, sx: 100, sy: 50 })).toEqual({ x: 0.5, y: 0.25 });
    // Fuera del área visible: se recorta.
    expect(puntoPaginaNormalizado({ ...base, sx: -50, sy: 999 })).toEqual({ x: 0, y: 1 });
  });

  it('zoom 0 o pageW 0 no producen NaN: el eje sin denominador cae a 0', () => {
    const base = { zoom: 2, offX: 0, offY: 0, pageW: 100, pageH: 100 };
    expect(puntoPaginaNormalizado({ ...base, zoom: 0, sx: 100, sy: 50 })).toEqual({ x: 0, y: 0 });
    expect(puntoPaginaNormalizado({ ...base, pageW: 0, sx: 100, sy: 50 })).toEqual({
      x: 0,
      y: 0.25,
    });
    expect(puntoPaginaNormalizado({ ...base, pageH: 0, sx: 100, sy: 50 })).toEqual({
      x: 0.5,
      y: 0,
    });
  });

  it('sx NaN cae a 0 en x sin contaminar y', () => {
    const base = { zoom: 2, offX: 0, offY: 0, pageW: 100, pageH: 100 };
    expect(puntoPaginaNormalizado({ ...base, sx: NaN, sy: 50 })).toEqual({ x: 0, y: 0.25 });
  });
});

describe('esquinasDeRect', () => {
  it('devuelve las 4 esquinas con su opuesta fija', () => {
    const esq = esquinasDeRect({ x: 0.2, y: 0.1, w: 0.4, h: 0.2 });
    expect(esq).toHaveLength(4);
    expect(esq[0].x).toBeCloseTo(0.2, 6);
    expect(esq[0].y).toBeCloseTo(0.1, 6);
    expect(esq[0].opp.x).toBeCloseTo(0.6, 6);
    expect(esq[0].opp.y).toBeCloseTo(0.3, 6);
    expect(esq[3].opp.x).toBeCloseTo(0.2, 6);
    expect(esq[3].opp.y).toBeCloseTo(0.1, 6);
  });
});

describe('zoomAcotado', () => {
  it('acota entre 0.2 y 10', () => {
    expect(zoomAcotado(0.01)).toBe(0.2);
    expect(zoomAcotado(42)).toBe(10);
    expect(zoomAcotado(1.5)).toBe(1.5);
  });

  it('zoom no finito cae a 1, nunca fuera de [0.2, 10]', () => {
    expect(zoomAcotado(NaN)).toBe(1);
    expect(zoomAcotado(Infinity)).toBe(1);
    expect(zoomAcotado(-Infinity)).toBe(1);
  });
});
