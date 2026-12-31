import type { AccSimboloArgs } from './renderAccessorySymbols.ts';
import type { IPlanoEngineCore } from '../PlanoState.ts';

/** Trazo base de los accesorios especiales rci (Red Contra Incendio): negro sobre blanco, mismo grosor que válvulas/rociadores. */
function estilo(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
}

/** Círculo blanco de borde negro con el código en negro (≤3 letras): el glifo común de los
 *  especiales personalizados y del detector de flujo DF. Ej: dibujaCirculoCodigo({...}, 'DF')
 *  pinta el círculo «DF» centrado en c. */
function dibujaCirculoCodigo(
  ctx: CanvasRenderingContext2D,
  engine: IPlanoEngineCore,
  cod: string,
  c: { x: number; y: number },
  rad: number,
): void {
  estilo(ctx, engine);
  const circR = rad * 1.15;
  ctx.beginPath();
  ctx.arc(c.x, c.y, circR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Texto horizontal legible (sin rotar con dx/dy), dimensionado para caber en el círculo.
  const texto = cod.slice(0, 3);
  const fs = Math.min(rad * 1.1, (circR * 1.5) / (0.62 * Math.max(1, texto.length)));
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.font = `bold ${fs}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, c.x, c.y);
  ctx.textAlign = 'left';
}

/** Códigos con símbolo estándar propio en el plano: si el usuario los usa como especial, el dibujo
 *  pinta su glifo específico, no el hexágono genérico. Ej: 'VA' (válvula de alarma), 'DF' (detector).
 *  Única fuente del contrato catálogo → selector → renderer (también la usa la tabla de especiales). */
export const CODIGOS_RESERVADOS_RCI: ReadonlySet<string> = new Set([
  'VA',
  'DF',
  'CW',
  'VG',
  'VAN',
  'FY',
  'VM',
]);

/** ¿El código puede dibujarse como especial personalizado rci (Red Contra Incendio)? Contrato
 *  con el catálogo: código del usuario de hasta 3 caracteres alfanuméricos, el mismo que se
 *  lee dentro del círculo del símbolo. Los códigos viejos más largos no entran aquí: los pinta
 *  el respaldo con sus 3 primeras letras. Ej: esCodigoEspecialRci('PRV') = true. */
export function esCodigoEspecialRci(cod: string): boolean {
  return /^[A-Za-z0-9]{1,3}$/.test(cod);
}

/** Tipos ya cubiertos por las familias previas de la cadena (sifón → codo → tee → válvula → rci): el genérico personalizado nunca los tapa. */
function esTipoCubierto(accType: string): boolean {
  return (
    accType.startsWith('codo') ||
    accType.startsWith('tee') ||
    accType.startsWith('yee') ||
    accType.startsWith('sifon') ||
    accType.startsWith('valv') ||
    accType.startsWith('rociador') ||
    accType.startsWith('riostra') ||
    accType === 'llaveTerminal' ||
    accType.startsWith('te_') ||
    accType === 'reduccion' ||
    accType === 'ampliacion' ||
    accType === 'valvula_bola' ||
    accType === 'valvPie' ||
    // Alias visuales de la familia de válvulas (VG → globo, VAN → ángulo): ya tienen glifo.
    accType === 'VG' ||
    accType === 'VAN'
  );
}

/** Símbolos especiales rci (Red Contra Incendio): VA (Válvula de Alarma), DF (Detector de Flujo), CW (Cheque Wafer) y FY (Filtro en Y) del catálogo, más un círculo con el código (≤3) para los especiales personalizados de un ramal rci.
 *  Ej: drawRciSpecialSymbols({...a, accType: 'PRV', ramal: {net: 'rci'}}) pinta el círculo «PRV»; con red af devuelve false y sigue el respaldo. true = dibujó.
 */
export function drawRciSpecialSymbols(a: AccSimboloArgs): boolean {
  const { ctx, engine, c, dx, dy, px, py } = a;
  const accType = a.accType;
  const cod = accType.toUpperCase();
  // Un poco más grandes que válvulas/rociadores rci (rad × 1.5): los especiales necesitan
  // leerse sobre el trazo sin confundirse con la tubería (ped. usuario 2026-12-17).
  const rad = a.rad * 1.5;

  if (cod === 'VA') {
    // Válvula de alarma: cuerpo bowtie (dos triángulos base contra base a lo largo del ramal,
    // como valvMariposa) + vástago perpendicular con campana/alarma circular en la punta.
    estilo(ctx, engine);
    const semi = rad * 0.85;
    const baseW = rad * 0.5;
    ctx.beginPath();
    ctx.moveTo(c.x - dx * semi, c.y - dy * semi);
    ctx.lineTo(c.x + px * baseW, c.y + py * baseW);
    ctx.lineTo(c.x - px * baseW, c.y - py * baseW);
    ctx.closePath();
    ctx.moveTo(c.x + dx * semi, c.y + dy * semi);
    ctx.lineTo(c.x + px * baseW, c.y + py * baseW);
    ctx.lineTo(c.x - px * baseW, c.y - py * baseW);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const stem = rad * 1.4;
    const tipX = c.x + px * stem;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(tipX, c.y + py * stem);
    ctx.stroke();
    // Indicador circular pequeño en la punta del vástago (campana estilizada, sin texto).
    ctx.beginPath();
    ctx.arc(tipX, c.y + py * stem, rad * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    return true;
  }

  if (cod === 'DF') {
    // Detector de flujo: círculo blanco de borde negro con el texto «DF», igual que los
    // especiales personalizados (ped. usuario 2026-12-30), pero más pequeño que ellos
    // (×0,65, ped. usuario 2026-12-31). Sin exigir `ramal`: también lo llama el pase del
    // ramal final de derivación.
    dibujaCirculoCodigo(ctx, engine, 'DF', c, rad * 0.65);
    return true;
  }

  if (cod === 'CW') {
    // Cheque wafer: dos placas paralelas perpendiculares en c ± dx·0.35·rad, unidas por el marco
    // del lado +px, con la diagonal interna (flapper) de una placa a la otra.
    estilo(ctx, engine);
    const off = rad * 0.35;
    const half = rad;
    const c1x = c.x + dx * off;
    const c1y = c.y + dy * off;
    const c2x = c.x - dx * off;
    const c2y = c.y - dy * off;
    ctx.beginPath();
    // Placa 1 y placa 2 (paralelas, a lo largo de px/py).
    ctx.moveTo(c1x - px * half, c1y - py * half);
    ctx.lineTo(c1x + px * half, c1y + py * half);
    ctx.moveTo(c2x - px * half, c2y - py * half);
    ctx.lineTo(c2x + px * half, c2y + py * half);
    // Marco: unión de los extremos +px de ambas placas.
    ctx.moveTo(c1x + px * half, c1y + py * half);
    ctx.lineTo(c2x + px * half, c2y + py * half);
    // Diagonal interna (flapper) de una placa a la otra.
    ctx.moveTo(c1x - px * half, c1y - py * half);
    ctx.lineTo(c2x + px * half, c2y + py * half);
    ctx.stroke();
    return true;
  }

  if (cod === 'FY') {
    // Filtro en Y: línea principal corta a lo largo de dx + derivación a 45° (dx+px normalizada)
    // terminada en barra perpendicular pequeña (tapa del filtro).
    estilo(ctx, engine);
    const mainHalf = rad * 0.85;
    ctx.beginPath();
    ctx.moveTo(c.x - dx * mainHalf, c.y - dy * mainHalf);
    ctx.lineTo(c.x + dx * mainHalf, c.y + dy * mainHalf);
    ctx.stroke();
    const lenDiag = Math.hypot(dx + px, dy + py);
    const ux = lenDiag > 0 ? (dx + px) / lenDiag : dx;
    const uy = lenDiag > 0 ? (dy + py) / lenDiag : dy;
    const largo = rad * 1.3;
    const endX = c.x + ux * largo;
    const endY = c.y + uy * largo;
    const capHalf = rad * 0.35;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(endX, endY);
    // Barra perpendicular a la derivación en su punta.
    ctx.moveTo(endX - uy * capHalf, endY + ux * capHalf);
    ctx.lineTo(endX + uy * capHalf, endY - ux * capHalf);
    ctx.stroke();
    return true;
  }

  // Genérico personalizado: SOLO en ramales rci y si el código no es de una familia previa.
  // Ej: 'PRV' en un ramal rci → círculo «PRV»; el mismo código en af conserva el respaldo.
  // El código visible es el del catálogo recortado a 3 (contrato esCodigoEspecialRci).
  if (a.ramal?.net !== 'rci') return false;
  if (!esCodigoEspecialRci(accType)) return false;
  if (esTipoCubierto(accType)) return false;

  dibujaCirculoCodigo(ctx, engine, cod, c, rad);
  return true;
}
