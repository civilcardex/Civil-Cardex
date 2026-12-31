/** Curvas de canvas del módulo RCI (Red Contra Incendio): rectángulo de fuego desde el dibujo
 *  (NFPA 13) y curva de la bomba (NFPA 20), con colores resueltos (temaResuelto()). Ej:
 *  dibujaRectFuegoDibujo(ctx, w, h, rect, temaResuelto()). */
import type { BombaResult } from '../../lib/rci/types';
import { puntoEnORectangulo } from '../../lib/shared/geometry.ts';
import { COL_RCI, fmtNum, niceStep, type TemaRci } from './RCISvgTheme.tsx';
/* ---------------- Canvas: rectángulo de fuego y curva de la bomba ---------------- */

/** Límites del proyecto que el gráfico de la bomba puede dibujar como referencias. */
export interface LimitesCurva {
  /** Presión límite de los componentes (psi): línea horizontal discontinua. */
  Pcomp?: number | null;
  /** Presión máxima del sistema (psi): etiqueta informativa. */
  Pmaxsis?: number | null;
}

/** Curva de la bomba (NFPA 20) sobre canvas: rejilla, líneas 100 %/150 % del caudal, churn,
 *  puntos nominal y 150 %, límite de componentes y la parábola P = a·Q² + b·Q + churn; las
 *  demandas D1/D2 se marcan con su porcentaje y margen firmado. Sin demanda o con succión
 *  inválida queda un aviso centrado que lo explica. Ej:
 *  dibujaCurvaBomba(ctx, cv.clientWidth, 360, R.bomba, temaResuelto(), { Pcomp: 175 }). */
export function dibujaCurvaBomba(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bomba: Pick<BombaResult, 'Qnom' | 'Pnom' | 'Pchurn' | 'ca' | 'cb' | 'D1' | 'D2'>,
  tema: TemaRci = COL_RCI,
  limites: LimitesCurva = {},
): void {
  const g = ctx;
  const b = bomba;
  const pad = { l: 64, r: 18, t: 18, b: 40 };
  const pComp = Number.isFinite(limites.Pcomp ?? NaN) ? (limites.Pcomp as number) : null;
  const pMaxSis = Number.isFinite(limites.Pmaxsis ?? NaN) ? (limites.Pmaxsis as number) : null;
  const qMax = Math.max(1.6 * b.Qnom, b.D1.Q * 1.1, b.D2 ? b.D2.Q * 1.1 : 0, 10) || 10;
  const pMax =
    Math.max(b.Pchurn, b.D1.P, b.D2 ? b.D2.P : 0, b.Pnom * 1.05, pComp ?? 0, 10) * 1.12 || 10;
  const X = (q: number) => pad.l + (q / qMax) * (w - pad.l - pad.r),
    Y = (p: number) => h - pad.b - (p / pMax) * (h - pad.t - pad.b);
  /* Guardia NaN: con succión inválida ca/cb/Pchurn pueden ser NaN y el trazo salía invisible
   * sin mensaje; aquí solo se dibuja si todo es finito (el aviso de abajo cubre el resto). */
  const curvaOk =
    Number.isFinite(b.Qnom) &&
    b.Qnom > 0 &&
    Number.isFinite(b.ca) &&
    Number.isFinite(b.cb) &&
    Number.isFinite(b.Pchurn);
  const pDe = (q: number): number => b.ca * q * q + b.cb * q + b.Pchurn;
  g.clearRect(0, 0, w, h);
  g.font = `11.5px ${tema.font}`;
  g.strokeStyle = tema.line;
  g.fillStyle = tema.muted;
  g.lineWidth = 1;
  g.textAlign = 'right';
  const stepP = niceStep(pMax / 4),
    stepQ = niceStep(qMax / 6);
  for (let p = 0; p <= pMax; p += stepP) {
    g.beginPath();
    g.moveTo(pad.l, Y(p));
    g.lineTo(w - pad.r, Y(p));
    g.stroke();
    g.fillText(fmtNum(p, 0), pad.l - 6, Y(p) + 4);
  }
  g.textAlign = 'center';
  for (let q = 0; q <= qMax; q += stepQ) {
    g.beginPath();
    g.moveTo(X(q), h - pad.b);
    g.lineTo(X(q), pad.t);
    g.stroke();
    g.fillText(fmtNum(q, 0), X(q), h - pad.b + 15);
  }
  g.fillText('Caudal (gpm)', (w + pad.l) / 2, h - 6);
  g.save();
  g.translate(14, (h - pad.b + pad.t) / 2);
  g.rotate(-Math.PI / 2);
  g.fillText('Presión neta (psi)', 0, 0);
  g.restore();
  (
    [
      [b.Qnom, '100 %'],
      [1.5 * b.Qnom, '150 %'],
    ] as [number, string][]
  ).forEach(([q, t]) => {
    g.setLineDash([4, 4]);
    g.strokeStyle = tema.lineStrong;
    g.beginPath();
    g.moveTo(X(q), Y(0));
    g.lineTo(X(q), pad.t);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = tema.muted;
    g.fillText(t, X(q), pad.t + 10);
  });
  /* Límite de componentes (línea horizontal) y máxima presión del sistema (etiqueta). */
  if (pComp !== null) {
    g.setLineDash([6, 4]);
    g.strokeStyle = tema.fire;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(pad.l, Y(pComp));
    g.lineTo(w - pad.r, Y(pComp));
    g.stroke();
    g.setLineDash([]);
    g.textAlign = 'left';
    g.fillStyle = tema.fire;
    g.fillText(`Límite de componentes ${fmtNum(pComp, 0)} psi`, pad.l + 4, Y(pComp) - 5);
  }
  if (pMaxSis !== null) {
    /* Arriba a la izquierda: la derecha la ocupan las líneas 100 %/150 %. */
    g.textAlign = 'left';
    g.fillStyle = tema.muted;
    g.fillText(`Máx. sistema ${fmtNum(pMaxSis, 1)} psi`, pad.l + 4, pad.t + 2);
  }
  if (curvaOk) {
    g.strokeStyle = tema.ink;
    g.lineWidth = 2.2;
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const q = (1.5 * b.Qnom * i) / 60,
        p = pDe(q);
      if (i) g.lineTo(X(q), Y(p));
      else g.moveTo(X(q), Y(p));
    }
    g.stroke();
    const marca = (
      q: number,
      p: number,
      t: string,
      alineado: CanvasTextAlign = 'center',
      dy = -8,
    ) => {
      if (!Number.isFinite(q) || !Number.isFinite(p)) return;
      g.fillStyle = tema.ink;
      g.beginPath();
      g.arc(X(q), Y(p), 3.5, 0, Math.PI * 2);
      g.fill();
      g.textAlign = alineado;
      g.fillText(t, X(q) + (alineado === 'left' ? 6 : alineado === 'right' ? -6 : 0), Y(p) + dy);
    };
    marca(b.Qnom, b.Pnom, 'Nominal', b.Qnom > qMax * 0.7 ? 'right' : 'left');
    const q150 = 1.5 * b.Qnom;
    /* El dato del 150 % va DEBAJO del punto (ped. usuario): arriba se pisaba con la curva. */
    marca(
      q150,
      pDe(q150),
      `150 % · ${fmtNum(q150, 0)} gpm @ ${fmtNum(pDe(q150), 1)} psi`,
      'right',
      20,
    );
  }
  const pt = (d: { Q: number; P: number } | null, col: string, lab: string, dyLbl: number) => {
    if (!d || !Number.isFinite(d.Q) || !Number.isFinite(d.P)) return;
    const pb = curvaOk ? pDe(d.Q) : NaN;
    const margen = Number.isFinite(pb) ? pb - d.P : NaN;
    const pct = b.Qnom > 0 ? (d.Q / b.Qnom) * 100 : NaN;
    const fuera = Number.isFinite(pct) && pct > 150;
    /* Margen disponible: vertical entre la demanda y la curva de la bomba. */
    if (Number.isFinite(pb)) {
      g.strokeStyle = col;
      g.lineWidth = 1.4;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.moveTo(X(d.Q), Y(d.P));
      g.lineTo(X(d.Q), Y(pb));
      g.stroke();
      g.setLineDash([]);
    }
    g.fillStyle = col;
    g.beginPath();
    g.arc(X(d.Q), Y(d.P), 6, 0, Math.PI * 2);
    g.fill();
    /* Etiquetas a un solo lado del punto y separadas en vertical (D1 arriba, D2 abajo):
     * dos líneas cada una, sin pisarse con las marcas de la curva. */
    g.textAlign = 'left';
    g.fillStyle = tema.ink;
    g.fillText(
      `${lab} ${fmtNum(d.Q, 0)} gpm @ ${fmtNum(d.P, 1)} psi${Number.isFinite(pct) ? ` (${fmtNum(pct, 0)} %)` : ''}${fuera ? ' · fuera de rango' : ''}`,
      X(d.Q) + 9,
      Y(d.P) + dyLbl,
    );
    g.fillStyle = Number.isFinite(margen) && margen < 0 ? tema.fire : tema.muted;
    g.fillText(
      Number.isFinite(margen)
        ? `${margen >= 0 ? 'Margen' : 'Exceso'} ${fmtNum(Math.abs(margen), 1)} psi`
        : 'Margen: sin curva',
      X(d.Q) + 9,
      Y(d.P) + dyLbl + 13,
    );
  };
  pt(b.D1, tema.fire, 'D1', -18);
  /* D2 más abajo: su etiqueta no debe confundirse con la curva. */
  pt(b.D2, tema.steel, 'D2', 32);
  if (!(b.Pnom > 0)) {
    g.textAlign = 'center';
    g.fillStyle = tema.muted;
    g.fillText(
      'Sin demanda calculada: complete la red de rociadores y la ruta del cuarto de bombas',
      (w + pad.l) / 2,
      (h - pad.b + pad.t) / 2,
    );
  } else if (!curvaOk) {
    g.textAlign = 'center';
    g.fillStyle = tema.muted;
    g.fillText(
      'Datos de succión/bomba incompletos: revise la succión (NPSH) y la red',
      (w + pad.l) / 2,
      (h - pad.b + pad.t) / 2,
    );
  }
}

/** Geometría del rectángulo de fuego DEFINIDO en el dibujo (lo arma RCIDesign del doc de
 *  trazos del piso activo): polígono del área marcada, polilíneas de ramales y posiciones de
 *  rociadores — todo en METROS. Ej: { ptsM, ramPtsM, rocPts }. */
export interface RectFuegoDibujo {
  ptsM: number[][];
  ramPtsM: number[][][];
  rocPts: number[][];
}

/** Rectángulo de fuego desde el DIBUJO REAL: ramales en gris, el polígono del área en rojo, los
 *  rociadores dentro en verde y fuera en gris, a escala fit al bbox. Ej:
 *  dibujaRectFuegoDibujo(g, w, h, { ptsM, ramPtsM, rocPts }, temaResuelto()). */
export function dibujaRectFuegoDibujo(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rect: RectFuegoDibujo,
  tema: TemaRci = COL_RCI,
): void {
  const g = ctx;
  g.clearRect(0, 0, w, h);
  g.font = `12px ${tema.font}`;
  const todos = [...rect.ptsM, ...rect.rocPts, ...rect.ramPtsM.flat()];
  if (!todos.length) return;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const [x, y] of todos) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const margen = Math.max((maxX - minX) * 0.08, (maxY - minY) * 0.08, 0.5);
  minX -= margen;
  minY -= margen;
  maxX += margen;
  maxY += margen;
  const pad = { l: 20, r: 16, t: 30, b: 20 };
  const sc = Math.min((w - pad.l - pad.r) / (maxX - minX), (h - pad.t - pad.b) / (maxY - minY));
  const ox = pad.l + (w - pad.l - pad.r - sc * (maxX - minX)) / 2;
  const oy = pad.t + (h - pad.t - pad.b - sc * (maxY - minY)) / 2; // Y hacia abajo: oy ancla ARRIBA
  const X = (x: number) => ox + (x - minX) * sc;
  const Y = (y: number) => oy + (y - minY) * sc; // MISMA orientación que el dibujo (Y hacia abajo)

  /* Ramales del dibujo (gris fino). */
  g.strokeStyle = tema.lineStrong;
  g.lineWidth = 1.2;
  for (const pts of rect.ramPtsM) {
    if (pts.length < 2) continue;
    g.beginPath();
    g.moveTo(X(pts[0][0]), Y(pts[0][1]));
    for (let i = 1; i < pts.length; i++) g.lineTo(X(pts[i][0]), Y(pts[i][1]));
    g.stroke();
  }

  /* Polígono del rectángulo DEFINIDO: rojo sólido + RELLENO verde translúcido — tal cual se
   * ve en el dibujo de diseño de redes (ped. usuario). */
  g.strokeStyle = tema.fire;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(X(rect.ptsM[0][0]), Y(rect.ptsM[0][1]));
  for (let i = 1; i < rect.ptsM.length; i++) g.lineTo(X(rect.ptsM[i][0]), Y(rect.ptsM[i][1]));
  g.closePath();
  g.fillStyle = 'rgba(93,187,131,.14)';
  g.fill();
  g.stroke();

  /* Envolvente de los rociadores DENTRO del área (gris claro). */
  const dentro = rect.rocPts.filter((p) => puntoEnORectangulo(p, rect.ptsM));
  if (dentro.length > 1) {
    let bMinX = Infinity,
      bMinY = Infinity,
      bMaxX = -Infinity,
      bMaxY = -Infinity;
    for (const [x, y] of dentro) {
      if (x < bMinX) bMinX = x;
      if (x > bMaxX) bMaxX = x;
      if (y < bMinY) bMinY = y;
      if (y > bMaxY) bMaxY = y;
    }
    g.strokeStyle = tema.line;
    g.lineWidth = 1.5;
    g.strokeRect(X(bMinX), Y(bMinY), (bMaxX - bMinX) * sc, (bMaxY - bMinY) * sc);
  }

  /* Roociadores del dibujo: verde = dentro del rectángulo, gris = fuera. */
  for (const p of rect.rocPts) {
    const adentro = puntoEnORectangulo(p, rect.ptsM);
    g.beginPath();
    g.arc(X(p[0]), Y(p[1]), 5, 0, Math.PI * 2);
    g.fillStyle = adentro ? tema.ok : tema.muted;
    g.fill();
    g.strokeStyle = tema.surf;
    g.lineWidth = 1.5;
    g.stroke();
  }

  g.fillStyle = tema.muted;
  g.fillText(
    `${rect.rocPts.length} rociadores que fluyen · ${dentro.length} en operación`,
    pad.l,
    18,
  );
}
