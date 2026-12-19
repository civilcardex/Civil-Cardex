import type { AccSimboloArgs } from './renderAccessorySymbols.ts';

/** Color del rociador que NO fluye: gris NEUTRO y plano (sin el relleno azul del que fluye).
 *  Se usa para el trazo del glifo y para su etiqueta ROC-N. */
export const ROC_INACTIVO = '#8a8f98';

/** Símbolos de VÁLVULAS (compuerta, globo, cheque...) y del rociador rci: triángulos y círculos
 *  un poco más grandes que el resto de accesorios. true = dibujó algo. */
export function drawValveSymbols(a: AccSimboloArgs): boolean {
  const { ctx, engine, accType, c, dx, dy, px, py, outX, outY } = a;
  // Válvulas un POCO más grandes que el resto (orig. usuario 2026-10-29).
  const rad = a.rad * 1.25;
  // rociador ('rociador'), numerado ('rociador#7' → etiqueta ROC-7 del renumeraRociadores) o
  // NO FLUYE ('rociadorNF#3' → glifo plano gris neutro; se excluye del conteo de rociadores).
  const mRoc = /^(rociador(?:NF)?)(?:#(\d+))?$/.exec(accType);
  const noFluye = accType.startsWith('rociadorNF');
  if (mRoc) {
    // Rociador colgante rci (Red Contra Incendio): círculo blanco del tamaño de las válvulas
    // centrado sobre el trazo (como valvCheque) con una X DIAGONAL en ejes absolutos (45°
    // respecto de la pantalla, no del ramal — así se ve en la simbología de referencia) y un
    // cuadradito blanco central (el deflector). Es el glifo SPR que la extracción cuenta por
    // ramal (accMed/extremo con id 'rociador').
    const circR = rad * 1.2; // (ped. usuario 2026-11-13: símbolo de rociador más grande)
    const arm = circR * 0.98;
    /* Círculo LLENO azul = rociador que fluye (participa del cálculo); PLANO, gris neutro y
       sin relleno (solo tapa el trazo con blanco) = no fluye (ped. usuario 2026-12-03). */
    ctx.fillStyle = noFluye ? '#ffffff' : '#8ab4d6';
    ctx.strokeStyle = noFluye ? ROC_INACTIVO : '#000000';
    ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(c.x, c.y, circR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // X diagonal absoluta.
    const half = arm * Math.SQRT1_2;
    ctx.beginPath();
    ctx.moveTo(c.x - half, c.y - half);
    ctx.lineTo(c.x + half, c.y + half);
    ctx.moveTo(c.x - half, c.y + half);
    ctx.lineTo(c.x + half, c.y - half);
    ctx.stroke();
    // Deflector central: cuadradito blanco sobre el cruce de la X.
    const side = circR * 0.22;
    ctx.beginPath();
    ctx.rect(c.x - side, c.y - side, side * 2, side * 2);
    ctx.fill();
    ctx.stroke();
    // Etiqueta ROC-N del COLGANTE (numeración consecutiva del piso, ped. usuario): derecha
    // del glifo si el ramal es VERTICAL, encima si es HORIZONTAL — la orientación la da el
    // trazo (dx,dy). Usa el grupo 2 del regex (el N del '#'); el grupo 1 es el TIPO
    // ('rociador'): usarlo pintaba «ROC-rociador».
    // COEXISTE con drawEtiquetaRoc de accRCI (los 4 rociadores especiales) con radios de
    // etiqueta distintos a propósito: aquí circR×1.35 anclado al glifo grande (rad×1.25×1.2);
    // allá ×0.9 anclado al anillo de los especiales (rad×0.9). No unificar sin revisar los
    // dos glifos juntos.
    if (mRoc[2]) {
      /* Proporcional al glifo (que escala con el zoom): SIN piso en px — antes el piso 11
       * mantenía el texto grande al alejar y "crecía" respecto del dibujo (ped. usuario). */
      const fs = circR * 1.35;
      ctx.fillStyle = noFluye ? ROC_INACTIVO : '#000000';
      ctx.font = `bold ${fs}px sans-serif`;
      const vertical = Math.abs(dx) < Math.abs(dy);
      if (vertical) {
        ctx.textAlign = 'left';
        ctx.fillText(`ROC-${mRoc[2]}`, c.x + circR + fs * 0.6, c.y + fs * 0.35);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(`ROC-${mRoc[2]}`, c.x, c.y - circR - fs * 0.9);
      }
      ctx.textAlign = 'left';
    }
    return true;
  }
  if (accType === 'valvCompuerta') {
    // Un poco más grande para que la base TAPE el trazo (orig. usuario 2026-10-29); forma intacta.
    const triH = rad * 0.9;
    const triW = rad * 0.7;
    const stem = rad * 1.5; // tallo largo: levanta el cuerpo y la base tapa el trazo
    const capW = rad * 0.7;

    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    // Cuerpo desplazado perpendicular (−px): la BASE del triángulo queda sobre el trazo y el
    // tallo (arriba) es más largo — la válvula monta el trazo sin cambiar de forma.
    const cxb = { x: c.x - px * triH * 0.6, y: c.y - py * triH * 0.6 };
    ctx.beginPath();
    ctx.moveTo(cxb.x + px * triH, cxb.y + py * triH);
    ctx.lineTo(cxb.x + dx * triW, cxb.y + dy * triW);
    ctx.lineTo(cxb.x - dx * triW, cxb.y - dy * triW);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tallo desde el centro, perpendicular al ramal
    const stemEndX = cxb.x + px * stem;
    const stemEndY = cxb.y + py * stem;
    ctx.beginPath();
    ctx.moveTo(cxb.x, cxb.y);
    ctx.lineTo(stemEndX, stemEndY);
    ctx.stroke();

    // Tapa en T al final del tallo
    ctx.beginPath();
    ctx.moveTo(stemEndX - dx * capW, stemEndY - dy * capW);
    ctx.lineTo(stemEndX + dx * capW, stemEndY + dy * capW);
    ctx.stroke();
    return true;
  }
  if (accType === 'valvGlobo') {
    const circR = rad * 0.55;
    const stem = rad * 1.5;
    const capW = rad * 0.7;

    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    // Círculo relleno centrado en el punto final
    ctx.beginPath();
    ctx.arc(c.x, c.y, circR, 0, Math.PI * 2);
    ctx.fill();

    // Tallo desde el centro, perpendicular al ramal
    const stemEndX = c.x + px * stem;
    const stemEndY = c.y + py * stem;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(stemEndX, stemEndY);
    ctx.stroke();

    // Tapa en T al final del tallo
    ctx.beginPath();
    ctx.moveTo(stemEndX - dx * capW, stemEndY - dy * capW);
    ctx.lineTo(stemEndX + dx * capW, stemEndY + dy * capW);
    ctx.stroke();
    return true;
  }
  if (accType === 'valvCheque') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.beginPath();
    ctx.arc(c.x, c.y, rad * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    const tipX = c.x + dx * rad * 0.65;
    const tipY = c.y + dy * rad * 0.65;
    const baseX = c.x - dx * rad * 0.4;
    const baseY = c.y - dy * rad * 0.4;
    const perpX = px * rad * 0.3;
    const perpY = py * rad * 0.3;
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(baseX - perpX, baseY - perpY);
    ctx.lineTo(baseX + perpX, baseY + perpY);
    ctx.closePath();
    ctx.fill();
    return true;
  }
  if (accType === 'valvAngulo') {
    const perX = -outY;
    const perY = outX;

    const vRad = rad * 1.35;
    const capW = vRad * 0.4;
    const L1 = vRad * 0.55;
    const triH = vRad * 0.65;
    const triW = vRad * 0.35;
    const L2 = vRad * 0.65;
    const L3 = vRad * 0.8;

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    // 1. Tapa en T en el punto de conexión c
    ctx.beginPath();
    ctx.moveTo(c.x + perX * capW, c.y + perY * capW);
    ctx.lineTo(c.x - perX * capW, c.y - perY * capW);
    ctx.stroke();

    // 2. Línea vertical de c a la unión P
    const pX = c.x + outX * L1;
    const pY = c.y + outY * L1;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(pX, pY);
    ctx.stroke();

    // 3. Triángulo vertical (apuntando abajo a lo largo de out)
    const v1X = pX + outX * triH + perX * triW;
    const v1Y = pY + outY * triH + perY * triW;
    const v2X = pX + outX * triH - perX * triW;
    const v2Y = pY + outY * triH - perY * triW;

    ctx.beginPath();
    ctx.moveTo(pX, pY);
    ctx.lineTo(v1X, v1Y);
    ctx.lineTo(v2X, v2Y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 4. Línea debajo del triángulo vertical
    const baseVertX = pX + outX * triH;
    const baseVertY = pY + outY * triH;
    ctx.beginPath();
    ctx.moveTo(baseVertX, baseVertY);
    ctx.lineTo(baseVertX + outX * L2, baseVertY + outY * L2);
    ctx.stroke();

    // 5. Triángulo horizontal (apuntando a la derecha a lo largo de per)
    const h1X = pX + perX * triH + outX * triW;
    const h1Y = pY + perY * triH + outY * triW;
    const h2X = pX + perX * triH - outX * triW;
    const h2Y = pY + perY * triH - outY * triW;

    ctx.beginPath();
    ctx.moveTo(pX, pY);
    ctx.lineTo(h1X, h1Y);
    ctx.lineTo(h2X, h2Y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 6. Línea extendiéndose del triángulo horizontal
    const baseHorizX = pX + perX * triH;
    const baseHorizY = pY + perY * triH;
    ctx.beginPath();
    ctx.moveTo(baseHorizX, baseHorizY);
    ctx.lineTo(baseHorizX + perX * L3, baseHorizY + perY * L3);
    ctx.stroke();
    return true;
  }
  if (accType === 'llaveTerminal') {
    // Referencia: un arco semicircular ANCHO y SIMÉTRICO — ambos pies al mismo alto de línea
    // base — con un tallo corto rematado en T subiendo de su ápice. Un pie es el punto de
    // conexión `c` mismo (la línea real del ramal, dibujada en otro lado, termina exactamente
    // ahí — ese es el "segmento más largo" que debe tocar el ramal); el otro pie es libre, el
    // arco solo termina ahí sin nada más allá.
    const domeR = rad * 0.9;
    const stemLen = rad * 0.5;
    const capHalf = rad * 0.5;
    const capTick = rad * 0.12;

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    // Tope recto largo empezando exactamente donde termina el ramal (c) y continuando hacia
    // adelante, alejándose del ramal (`out`) — hacia espacio vacío, nunca de vuelta sobre el
    // propio trazo del ramal. Dibujado explícitamente como parte del símbolo (según la imagen
    // de referencia) en vez de asumir que la polilínea del ramal subyacente ya alcanza lo
    // suficiente para leerse como conectada.
    const stubLen = domeR * 1.6;
    const stubEndX = c.x + outX * stubLen;
    const stubEndY = c.y + outY * stubLen;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(stubEndX, stubEndY);
    ctx.stroke();

    // El centro del domo queda un radio más afuera del final del tope, así su pie cercano
    // aterriza exactamente ahí, y el pie lejano (2*domeR más adelante a lo largo de `out`)
    // flota libre.
    const domeCX = stubEndX + outX * domeR;
    const domeCY = stubEndY + outY * domeR;

    // Domo (semicírculo) a horcajadas sobre la dirección del ramal, abultando hacia el tallo
    const domeAngle = Math.atan2(py, px);
    ctx.beginPath();
    ctx.arc(domeCX, domeCY, domeR, domeAngle - Math.PI / 2, domeAngle + Math.PI / 2);
    ctx.stroke();

    // Tallo desde el ápice del domo hacia afuera
    const apexX = domeCX + px * domeR;
    const apexY = domeCY + py * domeR;
    const stemEndX = apexX + px * stemLen;
    const stemEndY = apexY + py * stemLen;
    ctx.beginPath();
    ctx.moveTo(apexX, apexY);
    ctx.lineTo(stemEndX, stemEndY);
    ctx.stroke();

    // Tapa en T, con una marca pequeña en cada extremo (marcas de manija).
    const capLX = stemEndX - outX * capHalf,
      capLY = stemEndY - outY * capHalf;
    const capRX = stemEndX + outX * capHalf,
      capRY = stemEndY + outY * capHalf;
    ctx.beginPath();
    ctx.moveTo(capLX, capLY);
    ctx.lineTo(capRX, capRY);
    ctx.moveTo(capLX, capLY);
    ctx.lineTo(capLX + px * capTick, capLY + py * capTick);
    ctx.moveTo(capRX, capRY);
    ctx.lineTo(capRX + px * capTick, capRY + py * capTick);
    ctx.stroke();
    return true;
  }
  /* 'VM' = la mariposa del catálogo de especiales: mismo glifo bowtie que valvMariposa. */
  if (accType === 'valvMariposa' || accType === 'VM') {
    // Válvula mariposa (estático del modal NFPA 13, dropdown de cuerpo rci): dos triángulos
    // base contra base a lo largo del trazo + vástago perpendicular con palanca. Misma
    // geometría que el glifo provisional del ramal final (accDerivacion.ts).
    const semi = rad * 0.85;
    const baseW = rad * 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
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
    const capW = rad * 0.55;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x + px * stem, c.y + py * stem);
    ctx.moveTo(c.x + px * stem - dx * capW, c.y + py * stem - dy * capW);
    ctx.lineTo(c.x + px * stem + dx * capW, c.y + py * stem + dy * capW);
    ctx.stroke();
    return true;
  }
  return false;
}
