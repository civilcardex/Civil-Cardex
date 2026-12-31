import { describe, expect, it, vi } from 'vitest';
import { dibujaCurvaBomba } from './RCISvgCanvas.ts';
import type { BombaResult } from '../../lib/rci/types.ts';

function ctxFalso() {
  const lineTo = vi.fn();
  const moveTo = vi.fn();
  const ctx = {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo,
    lineTo,
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    fillText: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    setLineDash: vi.fn(),
    font: '',
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    textAlign: '',
  } as unknown as CanvasRenderingContext2D;
  return { ctx, lineTo, moveTo };
}

const bomba = (o: Partial<BombaResult> = {}): BombaResult =>
  ({
    Qnom: 500,
    Pnom: 141,
    Pchurn: 169.2,
    ca: -0.0002,
    cb: -0.05,
    D1: { Q: 411, P: 70 },
    D2: null,
    ...o,
  }) as BombaResult;

describe('dibujaCurvaBomba', () => {
  it('bomba válida: la parábola se traza con puntos finitos', () => {
    const { ctx, lineTo } = ctxFalso();
    dibujaCurvaBomba(ctx, 640, 360, bomba());
    const finitos = lineTo.mock.calls.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    expect(finitos.length).toBe(lineTo.mock.calls.length);
    expect(lineTo.mock.calls.length).toBeGreaterThan(60);
  });

  it('etiquetas: «Máx. sistema» arriba (pad.t+2) y el dato del 150 % debajo de su punto', () => {
    const { ctx } = ctxFalso();
    dibujaCurvaBomba(ctx, 640, 360, bomba(), undefined, { Pcomp: 175, Pmaxsis: 170.4 });
    const textos = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls as Array<
      [string, number, number]
    >;
    const maxSis = textos.find((c) => String(c[0]).startsWith('Máx. sistema'));
    expect(maxSis?.[2]).toBe(20); // pad.t (18) + 2: subió respecto al +10 anterior
    /* Punto 150 %: q=750, pDe=19.2 → Y≈290.4 en este lienzo; su etiqueta va debajo (+20). */
    const dato150 = textos.find((c) => String(c[0]).startsWith('150 % ·'));
    expect(dato150).toBeTruthy();
    expect(dato150![2]).toBeGreaterThan(290);
    expect(dato150![2]).toBeLessThan(320);
  });

  it('bomba NaN (succión inválida): ningún trazo NaN y aviso centrado', () => {
    const { ctx, lineTo } = ctxFalso();
    dibujaCurvaBomba(ctx, 640, 360, bomba({ ca: NaN, cb: NaN, Pnom: NaN, Pchurn: NaN }));
    expect(lineTo.mock.calls.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))).toBe(
      false,
    );
    expect(
      (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.some((c) =>
        String(c[0]).includes('Sin demanda'),
      ),
    ).toBe(true);
  });
});
