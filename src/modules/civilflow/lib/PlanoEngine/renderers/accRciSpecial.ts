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
]);

/** ¿El código puede dibujarse como especial personalizado rci (Red Contra Incendio)? Contrato común
 *  catálogo → selector → renderer: admite lo que el catálogo ya guarda (numéricos de inicio como
 *  '123A', con puntos/guion/bajo como 'MED.01', largos hasta 32), sin espacios ni otros símbolos.
 *  No decide cobertura de familia (eso lo hace esTipoCubierto): solo la forma del código.
 *  Ej: esCodigoEspecialRci('MED.01') = true; esCodigoEspecialRci('MED 01') = false (respaldo). */
export function esCodigoEspecialRci(cod: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(cod);
}

/** Parte el código en líneas que caben en el hexágono conservando TODOS los caracteres (nunca
 *  recorta a 3 letras como el respaldo accFallback): corto en una línea; si hay separador (., -, _)
 *  cerca del medio, corta ahí (incluido en la primera línea); si no, a la mitad; muy largos en 3.
 *  Ej: 'MED.01' -> ['MED.', '01'] (distinguible de 'MED.02'); 'PRV' -> ['PRV']. */
function partirCodigo(cod: string): string[] {
  if (cod.length <= 6) return [cod];
  let mejor = -1;
  let mejorDist = Infinity;
  for (let i = 2; i < cod.length - 1; i++) {
    if (cod[i] === '.' || cod[i] === '-' || cod[i] === '_') {
      const dist = Math.abs(i - cod.length / 2);
      if (dist < mejorDist) {
        mejorDist = dist;
        mejor = i;
      }
    }
  }
  if (mejor > 0) {
    const partes = [cod.slice(0, mejor + 1), cod.slice(mejor + 1)];
    if (Math.max(partes[0].length, partes[1].length) <= 10) return partes;
  }
  if (cod.length > 12) {
    const trozo = Math.ceil(cod.length / 3);
    return [cod.slice(0, trozo), cod.slice(trozo, trozo * 2), cod.slice(trozo * 2)];
  }
  const mitad = Math.ceil(cod.length / 2);
  return [cod.slice(0, mitad), cod.slice(mitad)];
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

/** Símbolos especiales rci (Red Contra Incendio): VA (Válvula de Alarma), DF (Detector de Flujo), CW (Cheque Wafer) y FY (Filtro en Y) del catálogo, más un hexágono con el código para los especiales personalizados de un ramal rci.
 *  Ej: drawRciSpecialSymbols({...a, accType: 'PRV', ramal: {net: 'rci'}}) pinta el hexágono «PRV»; con red af devuelve false y sigue el respaldo. true = dibujó.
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
    // Detector de flujo: placa transversal perpendicular al ramal + paleta triangular hacia +px.
    estilo(ctx, engine);
    const mitad = rad * 0.9;
    ctx.beginPath();
    ctx.moveTo(c.x - px * mitad, c.y - py * mitad);
    ctx.lineTo(c.x + px * mitad, c.y + py * mitad);
    ctx.stroke();
    const apexX = c.x + px * rad * 1.35;
    const baseHalf = rad * 0.35;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.moveTo(c.x + dx * baseHalf, c.y + dy * baseHalf);
    ctx.lineTo(c.x - dx * baseHalf, c.y - dy * baseHalf);
    ctx.lineTo(apexX, c.y + py * rad * 1.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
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
  // Ej: 'PRV' en un ramal rci → hexágono «PRV»; el mismo código en af conserva el respaldo.
  // El contrato de forma es el del catálogo (esCodigoEspecialRci): 'MED.01', '123A' y largos
  // dibujan hexágono; sin espacios/otros símbolos caen al respaldo legacy de otras redes.
  if (a.ramal?.net !== 'rci') return false;
  if (!esCodigoEspecialRci(accType)) return false;
  if (esTipoCubierto(accType)) return false;

  estilo(ctx, engine);
  const hexR = rad * 1.15;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 3) * i;
    const vx = c.x + Math.cos(ang) * hexR;
    const vy = c.y + Math.sin(ang) * hexR;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Texto horizontal legible (sin rotar con dx/dy), dimensionado para caber en el hexágono.
  // partirCodigo conserva TODOS los caracteres (nunca recorta a 3 letras como el respaldo):
  // 'MED.01' y 'MED.02' quedan distinguibles en dos líneas.
  const lineas = partirCodigo(cod);
  const lineasMasLarga = Math.max(...lineas.map((l) => l.length));
  const anchoHex = hexR * 1.7;
  const fs = Math.min(rad * 1.1, anchoHex / (0.62 * lineasMasLarga));
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.font = `bold ${fs}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const paso = fs * 1.15;
  const y0 = c.y - ((lineas.length - 1) * paso) / 2;
  for (let i = 0; i < lineas.length; i++) {
    ctx.fillText(lineas[i], c.x, y0 + i * paso);
  }
  ctx.textAlign = 'left';
  return true;
}
