import { describe, expect, it, vi } from 'vitest';
import { drawDetectorFlujoProv } from '../renderers/accDerivacion.ts';
import { drawRciSpecialSymbols } from '../renderers/accRciSpecial.ts';
import type { IPlanoEngineCore } from '../PlanoState.ts';

/** El detector de flujo del ramal final de derivación es el glifo de catálogo DF: círculo blanco
 *  con borde negro y texto negro «DF», igual que los especiales personalizados. */
describe('drawDetectorFlujoProv = glifo de catálogo DF (círculo «DF»)', () => {
  const makeCtx = () => {
    const ctx = {
      beginPath: vi.fn(),
      closePath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      setLineDash: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineCap: '',
      lineJoin: '',
      font: '',
      textAlign: '',
      textBaseline: '',
    } as unknown as CanvasRenderingContext2D;
    return ctx;
  };
  const engine = { zoom: 1, lineWidthScale: 1 } as unknown as IPlanoEngineCore;

  it('dibuja círculo blanco de borde negro con texto «DF» y sin placa/paleta triangular', () => {
    const ctx = makeCtx();
    drawDetectorFlujoProv(ctx, engine, 100, 100, 1, 0, 10);
    /* drawRciSpecialSymbols usa rad × 1,5 (10 → 15), el DF va × 0,65 (→ 9,75) y el círculo
     * es × 1,15 → 11,2125 (ped. usuario 2026-12-31: DF más pequeño). */
    expect((ctx.arc as ReturnType<typeof vi.fn>).mock.calls[0][2]).toBeCloseTo(11.2125);
    expect(ctx.fill).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalledWith('DF', 100, 100);
    expect(ctx.fillStyle).toBe('#000000');
    expect(ctx.strokeStyle).toBe('#000000');
    expect(ctx.textAlign).toBe('left');
    /* Sin placa transversal: ningún moveTo/lineTo */
    expect(ctx.moveTo).not.toHaveBeenCalled();
    expect(ctx.lineTo).not.toHaveBeenCalled();
  });

  it('el DF de catálogo (drawRciSpecialSymbols) pinta el mismo círculo «DF»', () => {
    const ctx = makeCtx();
    const dibujo = drawRciSpecialSymbols({
      ctx,
      engine,
      accType: 'DF',
      c: { x: 50, y: 60 },
      dx: 1,
      dy: 0,
      px: 0,
      py: 1,
      outX: 0,
      outY: 1,
      rad: 10,
    });
    expect(dibujo).toBe(true);
    expect((ctx.arc as ReturnType<typeof vi.fn>).mock.calls[0][2]).toBeCloseTo(11.2125);
    expect(ctx.fillText).toHaveBeenCalledWith('DF', 50, 60);
    expect(ctx.moveTo).not.toHaveBeenCalled();
  });
});
