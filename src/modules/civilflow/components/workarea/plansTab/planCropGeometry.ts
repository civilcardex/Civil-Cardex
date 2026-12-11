/**
 * Geometría del recorte de planos (revisión 2026-12-11): normaliza el rectángulo dibujado,
 * convierte el puntero a fracción de página y calcula las esquinas de redimensión. PURA:
 * el modal solo aplica los resultados.
 * Ej: arrastrar de (0,8,0,9) a (0,2,0,1) → rect {x:0,2,y:0,1,w:0,6,h:0,8}.
 */
export interface RectPagina {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface RectNorm {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Normaliza un rectángulo dibujado (esquinas en cualquier orden) a x/y/w/h positivos. */
export function normalizarRect(rect: RectPagina | null): RectNorm | null {
  if (!rect) return null;
  return {
    x: Math.min(rect.x0, rect.x1),
    y: Math.min(rect.y0, rect.y1),
    w: Math.abs(rect.x1 - rect.x0),
    h: Math.abs(rect.y1 - rect.y0),
  };
}

/**
 * Fracción 0..1 de un eje con guardas: sin denominador finito positivo o sin
 * numerador finito no hay posición válida, así que cae a 0 (nunca NaN).
 * Ej: numerador 50 y denominador 200 -> 0.25; denominador 0 -> 0.
 */
function fraccionAcotada(numerador: number, denominador: number): number {
  if (!Number.isFinite(numerador) || !Number.isFinite(denominador) || denominador <= 0) return 0;
  return Math.min(1, Math.max(0, numerador / denominador));
}

/** Fracción de página (0..1) del puntero en pantalla, según el zoom y el desplazamiento. */
export function puntoPaginaNormalizado(args: {
  sx: number;
  sy: number;
  zoom: number;
  offX: number;
  offY: number;
  pageW: number;
  pageH: number;
}): { x: number; y: number } {
  const { sx, sy, zoom, offX, offY, pageW, pageH } = args;
  return {
    x: fraccionAcotada(sx - offX, pageW * zoom),
    y: fraccionAcotada(sy - offY, pageH * zoom),
  };
}

/** Esquinas del rectángulo con su opuesta (la que queda fija al redimensionar). */
export function esquinasDeRect(rn: RectNorm): Array<{
  x: number;
  y: number;
  opp: { x: number; y: number };
}> {
  return [
    { x: rn.x, y: rn.y, opp: { x: rn.x + rn.w, y: rn.y + rn.h } },
    { x: rn.x + rn.w, y: rn.y, opp: { x: rn.x, y: rn.y + rn.h } },
    { x: rn.x, y: rn.y + rn.h, opp: { x: rn.x + rn.w, y: rn.y } },
    { x: rn.x + rn.w, y: rn.y + rn.h, opp: { x: rn.x, y: rn.y } },
  ];
}

/** Zoom del recorte acotado a [0.2, 10]; un zoom no finito (NaN/Infinity) cae a 1. */
export function zoomAcotado(zoom: number): number {
  return Number.isFinite(zoom) ? Math.min(10, Math.max(0.2, zoom)) : 1;
}
