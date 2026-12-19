import type { IPlanoEngineCore } from '../PlanoState.ts';
import type { AccSimboloArgs } from './renderAccessorySymbols.ts';
import { ROC_INACTIVO } from './accValves.ts';

/** Coseno y seno de 45° — las X de los rociadores van en ejes absolutos, como en el PDF. */
const DIAG = Math.SQRT1_2;

/** Símbolos rci (Red Contra Incendio): los 5 rociadores del PDF de referencia (montante, colgante seco, de pared, oculto, que fluye) y las 3 riostras sísmicas (transversal, longitudinal, cuatro vías), en trazo negro como el resto de glifos.
 * Ej: rociador oculto = anillo discontinuo con X sobre el ramal rci. true = dibujó.
 */
export function drawRciSymbols(a: AccSimboloArgs): boolean {
  const { ctx, engine, accType, c, dx, dy, px, py } = a;
  // Tipo base sin consecutivo ni flag NF ('rociadorMontanteNF#7' → 'rociadorMontante'):
  // el glifo es el mismo si fluye o no — el estado NF lo muestra la etiqueta en gris neutro.
  const tipo = accType.split('#')[0].replace(/NF$/, '');
  /* Rociador que NO fluye = círculo HUeco con trazo gris neutro (plano, sin relleno); el que
     fluye = círculo LLENO azul. Igual criterio que el rociador colgante (accValves). */
  const noFluye = /NF(?:#|$)/.test(accType);
  // Mismo tamaño que las válvulas (rad × 1.25): la familia se lee pareja sobre el trazo.
  const r = a.rad * 1.25;

  /* Tamaño PAREJO (ped. usuario 2026-11-20): anillo principal ×1.2 = el circR del colgante
   *  (rad×1.25×1.2) — los 4 especiales miden LO MISMO que el colgante; sus internos guardan
   *  proporción (×4/3 sobre los factores viejos de 0.9). */
  if (tipo === 'rociadorMontante') {
    estilo(ctx, engine, 1, noFluye);
    anillo(ctx, c.x, c.y, r * 1.2);
    cruzDiagonal(ctx, c.x, c.y, r * 1.2);
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    drawEtiquetaRoc(a);
    return true;
  }

  if (tipo === 'rociadorSeco') {
    estilo(ctx, engine, 1, noFluye);
    anillo(ctx, c.x, c.y, r * 1.53);
    anillo(ctx, c.x, c.y, r * 1.2);
    anillo(ctx, c.x, c.y, r * 0.43);
    // La X va AL FINAL: cruza por encima del circulito central, como en el PDF.
    cruzDiagonal(ctx, c.x, c.y, r * 1.2);
    drawEtiquetaRoc(a);
    return true;
  }

  if (tipo === 'rociadorOculto') {
    estilo(ctx, engine, 1, noFluye);
    // Anillo discontinuo: el rociador queda escondido bajo el cielorraso.
    ctx.save();
    ctx.setLineDash([r * 0.37, r * 0.29]);
    anillo(ctx, c.x, c.y, r * 1.2);
    ctx.setLineDash([]);
    ctx.restore();
    anillo(ctx, c.x, c.y, r * 0.45);
    // La X cruza por encima del circulito central (PDF).
    cruzDiagonal(ctx, c.x, c.y, r * 1.2);
    drawEtiquetaRoc(a);
    return true;
  }

  if (tipo === 'rociadorArea') {
    estilo(ctx, engine, 1, noFluye);
    anillo(ctx, c.x, c.y, r * 1.2);
    anillo(ctx, c.x, c.y, r * 0.43);
    // La X va AL FINAL y cruza por encima del circulito central, como en el PDF de
    // simbología (sin cuadradito ni hatch en los cuartos).
    cruzDiagonal(ctx, c.x, c.y, r * 1.2);
    drawEtiquetaRoc(a);
    return true;
  }

  if (accType === 'riostraLat') {
    // Transversal: línea perpendicular al ramal con ganchos de 90° opuestos en los extremos.
    // Riostras más grandes y de trazo más grueso que los rociadores (ped. usuario).
    estilo(ctx, engine, 1.5);
    const brazo = r * 2.0;
    const gancho = r * 0.65;
    const e1x = c.x + px * brazo;
    const e1y = c.y + py * brazo;
    const e2x = c.x - px * brazo;
    const e2y = c.y - py * brazo;
    ctx.beginPath();
    ctx.moveTo(e2x - dx * gancho, e2y - dy * gancho);
    ctx.lineTo(e2x, e2y);
    ctx.lineTo(e1x, e1y);
    ctx.lineTo(e1x + dx * gancho, e1y + dy * gancho);
    ctx.stroke();
    nudo(ctx, c.x, c.y, r * 0.4);
    return true;
  }

  if (accType === 'riostraLon') {
    // Longitudinal (geom. extraída del PDF de simbología): el glifo PINTA el trazo del ramal
    // (línea a lo largo, ±2.27r), dos rayas a 45° («/») flanqueando — la izquierda arranca del
    // trazo y sube, la derecha cuelga por debajo (asimetría real del símbolo) — y el nudo
    // cuadradito al final (tapando la línea en el centro).
    estilo(ctx, engine, 3);
    const media = r * 4.2;
    ctx.beginPath();
    ctx.moveTo(c.x - dx * media, c.y - dy * media);
    ctx.lineTo(c.x + dx * media, c.y + dy * media);
    ctx.stroke();
    // Brazos a 45° con el MISMO grosor que la línea (mismo estilo, un solo beginPath/stroke).
    const anclaIzq = r * 2.2;
    const anclaDer = r * 2.5;
    const brazo = r * 0.9;
    ctx.beginPath();
    ctx.moveTo(c.x - dx * anclaIzq, c.y - dy * anclaIzq);
    ctx.lineTo(c.x - dx * anclaIzq + (dx + px) * brazo, c.y - dy * anclaIzq + (dy + py) * brazo);
    ctx.moveTo(c.x + dx * anclaDer, c.y + dy * anclaDer);
    ctx.lineTo(c.x + dx * anclaDer - (dx + px) * brazo, c.y + dy * anclaDer - (dy + py) * brazo);
    ctx.stroke();
    nudo(ctx, c.x, c.y, r * 0.4);
    return true;
  }

  if (accType === 'riostra4v') {
    // Cuatro vías: molino de 4 brazos diagonales con gancho en L en el mismo sentido de giro.
    estilo(ctx, engine, 1.5);
    const brazos = [
      { x: (dx + px) * DIAG, y: (dy + py) * DIAG },
      { x: (dx - px) * DIAG, y: (dy - py) * DIAG },
      { x: (-dx + px) * DIAG, y: (-dy + py) * DIAG },
      { x: (-dx - px) * DIAG, y: (-dy - py) * DIAG },
    ];
    const largo = r * 1.45;
    const gancho = r * 0.6;
    ctx.beginPath();
    for (const u of brazos) {
      const ex = c.x + u.x * largo;
      const ey = c.y + u.y * largo;
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(ex, ey);
      // Gancho perpendicular al brazo, siempre hacia el mismo lado (molino).
      ctx.lineTo(ex - u.y * gancho, ey + u.x * gancho);
    }
    ctx.stroke();
    nudo(ctx, c.x, c.y, r * 0.4);
    return true;
  }

  if (accType === 'colganteTransversal') {
    // Colgante transversal (ped. usuario 2026-12-17): diagonal a 45° que cruza la tubería,
    // larga y gruesa. Negro como los demás símbolos (el magenta era solo referencia).
    estilo(ctx, engine, 2.2);
    ctx.fillStyle = '#000000';
    const len = Math.hypot(dx + px, dy + py) || 1;
    const ux = (dx + px) / len;
    const uy = (dy + py) / len;
    const largo = r * 2.1;
    ctx.beginPath();
    ctx.moveTo(c.x - ux * largo, c.y - uy * largo);
    ctx.lineTo(c.x + ux * largo, c.y + uy * largo);
    ctx.stroke();
    return true;
  }

  if (accType === 'colganteLongitudinal') {
    // Colgante longitudinal (ped. usuario 2026-12-17, imagen de referencia): barra perpendicular
    // a la tubería con un tick diagonal a 45° en CADA extremo, ambos paralelos — el del extremo
    // −p sale hacia (+dx+px) y el del extremo +p hacia (−dx−px). Negro como los demás símbolos.
    estilo(ctx, engine, 1.8);
    ctx.fillStyle = '#000000';
    const brazo = r * 2.6;
    const e1x = c.x - px * brazo;
    const e1y = c.y - py * brazo;
    const e2x = c.x + px * brazo;
    const e2y = c.y + py * brazo;
    ctx.beginPath();
    ctx.moveTo(e1x, e1y);
    ctx.lineTo(e2x, e2y);
    ctx.stroke();
    const tick = r * 1.3;
    const tx = (dx + px) * DIAG;
    const ty = (dy + py) * DIAG;
    ctx.beginPath();
    ctx.moveTo(e1x, e1y);
    ctx.lineTo(e1x + tx * tick, e1y + ty * tick);
    ctx.moveTo(e2x, e2y);
    ctx.lineTo(e2x - tx * tick, e2y - ty * tick);
    ctx.stroke();
    return true;
  }

  return false;
}

/** Trazo base de los glifos rci: lleno (azul) si fluye; plano, gris neutro y sin relleno si no. */
function estilo(
  ctx: CanvasRenderingContext2D,
  engine: IPlanoEngineCore,
  grosor = 1,
  noFluye = false,
): void {
  ctx.fillStyle = noFluye ? '#ffffff' : '#8ab4d6';
  ctx.strokeStyle = noFluye ? ROC_INACTIVO : '#000000';
  ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1) * grosor;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
}

/** Anillo blanco con borde negro. */
function anillo(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** X de 45° en ejes absolutos (no rota con el ramal), como en la simbología de referencia. */
function cruzDiagonal(ctx: CanvasRenderingContext2D, cx: number, cy: number, mitad: number): void {
  const d = mitad * DIAG;
  ctx.beginPath();
  ctx.moveTo(cx - d, cy - d);
  ctx.lineTo(cx + d, cy + d);
  ctx.moveTo(cx - d, cy + d);
  ctx.lineTo(cx + d, cy - d);
  ctx.stroke();
}

/** Cuadradito blanco del nudo de las riostras. */
function nudo(ctx: CanvasRenderingContext2D, cx: number, cy: number, mitad: number): void {
  ctx.beginPath();
  ctx.rect(cx - mitad, cy - mitad, mitad * 2, mitad * 2);
  ctx.fill();
  ctx.stroke();
}

/** Etiqueta ROC-N del rociador (consecutiva global por piso), INDEPENDIENTE del tipo: N = el consecutivo del # en el valor del accesorio ("rociadorMontante#7" → «ROC-7»); sin # no dibuja. A la derecha del glifo si el ramal es vertical, arriba si es horizontal.
 * El ancla usa el mismo radio del anillo (×1.2). Ej: drawEtiquetaRoc(a) tras el símbolo del montante. true = dibujó etiqueta.
 */
export function drawEtiquetaRoc(a: {
  ctx: CanvasRenderingContext2D;
  engine: { zoom: number };
  accType: string;
  c: { x: number; y: number };
  dx: number;
  dy: number;
  rad: number;
}): boolean {
  const m = /^(rociador(?:NF)?|rociador(?:Montante|Seco|Oculto|Area)(?:NF)?)#(\d+)$/.exec(
    a.accType,
  );
  if (!m) return false;
  const num = m[2];
  if (!num) return false;
  const { ctx, engine, accType, c, dx, dy } = a;
  const circR = a.rad * 1.25 * 1.2;
  const fs = Math.max(8, circR * 1.35);
  // NO fluye → etiqueta gris neutra (ROC_INACTIVO), como el glifo plano.
  ctx.fillStyle = /NF(?:#|$)/.test(accType) ? ROC_INACTIVO : '#000000';
  ctx.font = `bold ${fs}px sans-serif`;
  const vertical = Math.abs(dx) < Math.abs(dy);
  if (vertical) {
    ctx.textAlign = 'left';
    ctx.fillText(`ROC-${num}`, c.x + circR + fs * 0.6, c.y + fs * 0.35);
  } else {
    ctx.textAlign = 'center';
    ctx.fillText(`ROC-${num}`, c.x, c.y - circR - fs * 0.9);
  }
  ctx.textAlign = 'left';
  void engine;
  return true;
}
