import type { IPlanoEngineCore } from '../PlanoState.ts';

// PROVISIONAL — reemplazar cuando el usuario defina los símbolos definitivos.
// Glifos del RAMAL FINAL DE DERIVACIÓN (red rci): detector de flujo (a 1/3 del trazo) y
// válvula mariposa de paso (a 2/3), pintados sobre la polilínea y orientados al segmento
// local. Mismo estilo de trazo que el resto de glifos del plano (negro, blanco de relleno)
// y tamaño de válvulas (rad × 1.25, la familia se lee pareja sobre el trazo).

/** Trazo base de los dos glifos provisionales (idéntico al de accValves/accRCI). */
function estilo(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
}

/** Detector de flujo PROVISIONAL: anillo blanco sobre el trazo con una paleta en T a lo largo
 *  del eje (la placa que levanta el agua en movimiento). Ej: ramal final de derivación →
 *  pintaDetectorFlujoProv(ctx, engine, x, y, dx, dy, rad) con (dx,dy) = dirección del trazo. */
export function drawDetectorFlujoProv(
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
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Paleta: línea sobre el eje del trazo con brazo perpendicular al final (la "bandera").
  const px = -dy;
  const py = dx;
  const brazo = r * 0.72;
  const paleta = r * 0.42;
  ctx.beginPath();
  ctx.moveTo(x - dx * brazo, y - dy * brazo);
  ctx.lineTo(x + dx * brazo, y + dy * brazo);
  ctx.lineTo(x + dx * brazo + px * paleta, y + dy * brazo + py * paleta);
  ctx.stroke();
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
