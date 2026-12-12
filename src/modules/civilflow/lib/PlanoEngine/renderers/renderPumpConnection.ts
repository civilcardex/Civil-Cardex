import { NETS, type IPlanoEngineCore, type PlanoBajante } from '../PlanoState.ts';

/** Línea punteada bomba→caja de origen: guía visual de centro a centro, sin crear ramales ni
 * afectar topología o cantidades. Ej: bomba BOMAN-S1 a 2 m de su caja de origen → línea punteada
 * entre ambos centros, nada más. */
export function renderConexionBombaCaja(
  ctx: CanvasRenderingContext2D,
  engine: IPlanoEngineCore,
  centro: { x: number; y: number },
  cajaOrigenId: string,
  porId: Map<string, PlanoBajante>,
): void {
  // PUNTO 3 (orig. usuario): relación GRÁFICA bomba→caja de origen — línea punteada de
  // centro a centro. Exclusivamente visual: NO crea ramal/tributario, NO suma UD, NO entra
  // en tablas ni topología (es pincelada del render; el vínculo vive en `cajaOrigenId`).
  const caja = porId.get(cajaOrigenId);
  if (caja && caja.x != null && caja.y != null) {
    const cc = engine.toCvs(caja.x, caja.y);
    ctx.save();
    ctx.strokeStyle = '#0ECC7A';
    ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.setLineDash([4 * engine.zoom, 4 * engine.zoom]);
    ctx.beginPath();
    ctx.moveTo(centro.x, centro.y);
    ctx.lineTo(cc.x, cc.y);
    ctx.stroke();
    ctx.restore();
  }
}

/** Glifo de bomba centrífuga en coordenadas locales: voluta (el círculo de la bomba), centro y dos
 * boquillas verticales con brida. Ej: bomba de 35 cm → voluta de radio ≈8,75 cm (35/4),
 * boquillas arriba-izquierda y abajo-derecha. */
export function dibujaGlifoBomba(
  ctx: CanvasRenderingContext2D,
  engine: IPlanoEngineCore,
  b: PlanoBajante,
  sel: boolean,
): void {
  // Bomba centrífuga (BOMAN-nivel, orig. usuario, imagen de referencia): volute + centro
  // + DOS boquillas VERTICALES con brida — arriba-IZQUIERDA (sube) y abajo-DERECHA (baja),
  // como el ícono. R = 1/4 del tamaño original (35cm → ~8.75cm de radio de volute).
  // Los brazos NACEN conectados EN el borde del círculo (no entran a él) y la volute se
  // interrumpe en las bocas (orig. usuario).
  const netObj = NETS.find((n) => n.id === b.net);
  const col = netObj ? netObj.col : '#e2e2e8';
  const R = engine.realMmToCanvasPx(350) / 4;
  const lw = (sel ? 2.5 : 1.4) * engine.zoom * (engine.lineWidthScale || 1);
  ctx.strokeStyle = sel ? '#FFEB3B' : col;
  ctx.lineWidth = lw;
  // Boquilla VERTICAL: dos líneas paralelas desde el BORDE de la volute hacia afuera +
  // brida rectangular (outline) en la boca. x0 = ±0.45R (izq arriba / der abajo). Cada
  // línea arranca EN su intersección con el círculo (al ras, sin entrar ni flotar); la
  // volute se interrumpe justo en el filo exterior de cada línea (medio grosor).
  const w = R * 0.5;
  const fh = R * 0.22;
  const fw = w * 1.7;
  // Un poco más de círculo: los arcos se estiran hasta el CENTRO de cada línea de
  // boquilla (un grosor de línea) para que el empalme quede conectado, sin morder.
  const extAng = lw / R;
  const TAU = Math.PI * 2;
  const normAng = (a: number): number => {
    let n = a % TAU;
    if (n < 0) n += TAU;
    return n;
  };
  const edgeY = (xs: number, dir: number): number => {
    const xc = Math.max(-R * 0.999, Math.min(R * 0.999, xs));
    return dir * Math.sqrt(R * R - xc * xc);
  };
  // Intervalo angular de la boca sobre la volute: hasta el filo EXTERIOR de cada línea
  // (medio grosor de línea) para quedar al ras, sin hueco ni traslape visible.
  const gaps: Array<[number, number]> = [];
  const nozzleV = (x0: number, dir: number) => {
    const yEnd = dir * (R * 0.72 + R * 0.55);
    const sides = [x0 - w / 2, x0 + w / 2];
    ctx.beginPath();
    for (const xs of sides) {
      ctx.moveTo(xs, edgeY(xs, dir));
      ctx.lineTo(xs, yEnd);
    }
    ctx.stroke();
    // Brida: rectángulo outline cruzando la boca (fuera del extremo de las líneas).
    const fy = dir < 0 ? yEnd - fh : yEnd;
    ctx.strokeRect(x0 - fw / 2, fy, fw, fh);
    const pad = lw / R / 2;
    const angs = sides.map((xs) => {
      const xc = Math.max(-R * 0.999, Math.min(R * 0.999, xs));
      return normAng(Math.atan2(edgeY(xs, dir), xc));
    });
    gaps.push([Math.min(...angs) - pad, Math.max(...angs) + pad]);
  };
  // Volute + centro.
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  nozzleV(-R * 0.45, -1); // arriba-izquierda
  nozzleV(R * 0.45, 1); // abajo-derecha
  // Volute: arcos complementarios a las bocas (sin el pedazo de círculo que tapaban),
  // estirados hasta el centro de cada línea para un empalme conectado y al ras.
  gaps.sort((a, b) => a[0] - b[0]);
  const flat = gaps.flat();
  for (let i = 0; i < flat.length; i += 2) {
    const a = flat[i + 1] - extAng;
    const b = flat[(i + 2) % flat.length] + (i + 2 >= flat.length ? TAU : 0) + extAng;
    if (b - a > 1e-6) {
      ctx.beginPath();
      ctx.arc(0, 0, R, a, b);
      ctx.stroke();
    }
  }
}
