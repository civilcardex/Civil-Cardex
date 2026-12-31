import type { IPlanoEngineCore } from '../PlanoState.ts';
import { drawRciSpecialSymbols } from './accRciSpecial.ts';

// Glifos del RAMAL FINAL DE DERIVACIÓN (red rci): detector de flujo (a 1/3 del trazo) y
// válvula mariposa de paso (a 2/3), pintados sobre la polilínea y orientados al segmento
// local. El detector delega en el glifo de catálogo DF (única versión, ped. usuario
// 2026-12-30); la mariposa sigue provisional.

/** Trazo base de los dos glifos provisionales (idéntico al de accValves/accRCI). */
function estilo(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
}

/** Detector de flujo del ramal final de derivación: el glifo de catálogo DF (círculo blanco con
 *  borde negro y texto «DF»), el mismo que se pinta como accesorio especial en cualquier ramal.
 *  Ej: drawDetectorFlujoProv(ctx, engine, x, y, dx, dy, rad) con (dx,dy) = dirección del trazo. */
export function drawDetectorFlujoProv(
  ctx: CanvasRenderingContext2D,
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  dx: number,
  dy: number,
  rad: number,
): void {
  drawRciSpecialSymbols({
    ctx,
    engine,
    accType: 'DF',
    c: { x, y },
    dx,
    dy,
    px: -dy,
    py: dx,
    outX: x,
    outY: y,
    rad,
  });
}

/** Válvula mariposa de paso PROVISIONAL: dos triángulos base contra base (moño de la mariposa,
 *  apex sobre el eje del trazo) + vástago perpendicular con palanca (el "switch" de paso).
 *  Ej: drawMariposaSwitchProv(ctx, engine, x, y, dx, dy, rad) tras el detector en el ramal. */
export function drawMariposaSwitchProv(
  ctx: CanvasRenderingContext2D,
  engine: IPlanoEngineCore,
  x: number,
  y: number,
  dx: number,
  dy: number,
  rad: number,
): void {
  const r = rad * 1.25;
  estilo(ctx, engine);
  const px = -dy;
  const py = dx;
  const semi = r * 0.85; // apex a lo largo del trazo
  const base = r * 0.5; // media base perpendicular
  ctx.beginPath();
  ctx.moveTo(x - dx * semi, y - dy * semi);
  ctx.lineTo(x + px * base, y + py * base);
  ctx.lineTo(x - px * base, y - py * base);
  ctx.closePath();
  ctx.moveTo(x + dx * semi, y + dy * semi);
  ctx.lineTo(x + px * base, y + py * base);
  ctx.lineTo(x - px * base, y - py * base);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Vástago + palanca perpendicular al trazo (distinto de un codo: la cruz sale del cuerpo).
  const stem = r * 1.4;
  const capW = r * 0.55;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + px * stem, y + py * stem);
  ctx.moveTo(x + px * stem - dx * capW, y + py * stem - dy * capW);
  ctx.lineTo(x + px * stem + dx * capW, y + py * stem + dy * capW);
  ctx.stroke();
}
