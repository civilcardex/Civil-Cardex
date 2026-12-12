import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { indiceFrame } from './frameIndex.ts';

/** El cuerpo de una tubería en el plano: trazo con esquinas recortadas (arco en codos, inglete en 45°) y marcas de tangencia para los accesorios que van encima. */

const PLAN_CODO_TYPES = [
  'codo90rc',
  'codo90rm',
  'codo90rl',
  'codos_90_std',
  'codos_90_rl',
  'codo45',
  'codo45rc',
  'codos_45',
];

/** Esquina en L con codo de plano en un EXTREMO compartido: las 2 direcciones de salida (hacia el cuerpo de cada tubería) si exactamente dos ramales terminan ahí en ángulo y alguno lleva codo de plano. Sirve para recortar los cuerpos hasta los puntos de tangencia del arco.
 *  `requiereCodo = false` devuelve la esquina aunque ningún ramal tenga el accesorio: el
 *  dibujo del arco no depende de que el flag se haya estampado. */
export function planCodoCornerAt(
  engine: IPlanoEngineCore,
  pt: number[],
  requiereCodo = true,
): { arms: [{ x: number; y: number }, { x: number; y: number }]; actualRad: number } | null {
  const TOL = 0.5;
  const arms: { x: number; y: number }[] = [];
  const dirs: Array<{ d: { x: number; y: number }; cvsLen: number }> = [];
  let hasPlanCodo = false;
  // Recolectar longitudes en cvs para actualRad
  const baseRad = engine.mm2cvs(1.5);
  let minLen = Infinity;
  // Candidatos: SOLO los ramales con un extremo en `pt` (antes se barría `engine.ramales`
  // completo por cada quiebre de cada trazo: O(n²) por frame, el grueso del "trabado").
  const idx = indiceFrame(engine);
  const vistos = new Set<PlanoRamal>();
  const cands: Array<{ o: PlanoRamal; i: number }> = [];
  for (const ref of idx.tocan(pt[0], pt[1])) {
    const o = ref.r;
    if (vistos.has(o) || !o.pts || o.pts.length < 2) continue;
    const li = o.pts.length - 1;
    if (ref.i !== 0 && ref.i !== li) continue;
    vistos.add(o);
    // El extremo INICIAL manda si los dos caen en el punto (mismo criterio del original).
    const i = Math.hypot(o.pts[0][0] - pt[0], o.pts[0][1] - pt[1]) < TOL ? 0 : li;
    cands.push({ o, i });
  }
  cands.sort((a, b) => idx.orden(a.o) - idx.orden(b.o));
  for (const { o, i } of cands) {
    if (engine._hiddenNets.has(o.net)) continue;
    const li = o.pts.length - 1;
    let d: { x: number; y: number } | null = null;
    let cvsLen = Infinity;
    if (i === 0) {
      const dx = o.pts[1][0] - o.pts[0][0],
        dy = o.pts[1][1] - o.pts[0][1];
      const l = Math.hypot(dx, dy);
      if (l > 0.1) d = { x: dx / l, y: dy / l };
      if (o.accesorioInicio && PLAN_CODO_TYPES.includes(o.accesorioInicio)) hasPlanCodo = true;
      const cvs0 = engine.toCvs(pt[0], pt[1]);
      const cvs1 = engine.toCvs(o.pts[1][0], o.pts[1][1]);
      cvsLen = Math.hypot(cvs1.x - cvs0.x, cvs1.y - cvs0.y);
    } else {
      const dx = o.pts[li - 1][0] - o.pts[li][0],
        dy = o.pts[li - 1][1] - o.pts[li][1];
      const l = Math.hypot(dx, dy);
      if (l > 0.1) d = { x: dx / l, y: dy / l };
      if (o.accesorioFin && PLAN_CODO_TYPES.includes(o.accesorioFin)) hasPlanCodo = true;
      const cvs0 = engine.toCvs(pt[0], pt[1]);
      const cvs1 = engine.toCvs(o.pts[li - 1][0], o.pts[li - 1][1]);
      cvsLen = Math.hypot(cvs1.x - cvs0.x, cvs1.y - cvs0.y);
    }
    if (!d) continue;
    dirs.push({ d, cvsLen });
  }
  // Dos direcciones opuestas son DOS brazos: el punto es una tee (o un paso recto), no una
  // esquina. Tratar opuestos como uno solo hacía que una tee con codo persistido dibujara
  // dos arcos de codo encima del símbolo de tee.
  const mismoBrazo = (a: { x: number; y: number }, b: { x: number; y: number }): boolean =>
    a.x * b.x + a.y * b.y >= 0.98;
  for (const { d, cvsLen } of dirs) {
    if (!arms.some((a) => mismoBrazo(a, d))) arms.push(d);
    minLen = Math.min(minLen, cvsLen);
  }
  if (
    (requiereCodo && !hasPlanCodo) ||
    arms.length !== 2 ||
    Math.abs(arms[0].x * arms[1].x + arms[0].y * arms[1].y) >= 0.98
  )
    return null;
  let actualRad = baseRad;
  if (minLen !== Infinity) actualRad = Math.min(actualRad, minLen * 0.8);
  if (actualRad < 0.1) actualRad = baseRad;
  return { arms: [arms[0], arms[1]], actualRad };
}

/** Datos de un quiebre recortado: puntos de tangencia (T_A/T_C) y perpendiculares, para que el glifo del accesorio tape exactamente el arco. */
interface ElbowInfo {
  T_A: { x: number; y: number };
  T_C: { x: number; y: number };
  perp_u: { x: number; y: number };
  perp_v: { x: number; y: number };
}

/** Opciones del trazo: marksOnly=true redibuja SOLO las marcas de codo (para restaurar el quiebre que un glifo blanco de accesorio tapó), sin el cuerpo. */
interface DrawRamalPathOpts {
  // Solo redibuja las marcas de codo de los quiebres interiores (arco/inglete + marcas T_A/T_C),
  // sin trazar el cuerpo de la tubería. Se usa para restaurar el símbolo de un quiebre que el
  // glifo blanco de un accesorio de extremo (p. ej. codo90rmSube/Baja, un disco relleno) tapa
  // cuando extremo y quiebre quedan cerca — el glifo va en un pase posterior al path.
  marksOnly?: boolean;
}

/** Traza el cuerpo de la tubería (pts en px de plano) con esquinas redondeadas en codos, recorte en cajas y marcas de tangencia; devuelve los quiebres para los pintores de accesorios. */
export function drawRamalPath(
  ctx: CanvasRenderingContext2D,
  pts: number[][],
  engine: IPlanoEngineCore,
  _col: string,
  opts?: DrawRamalPathOpts,
): ElbowInfo[] {
  if (pts.length < 2) return [];
  const marksOnly = opts?.marksOnly ?? false;

  const cvsPts = pts.map((pt) => engine.toCvs(pt[0], pt[1]));
  const elbows: ElbowInfo[] = [];

  const activeRamal = engine.activeRamal;
  const idx = indiceFrame(engine);
  const r = idx.porPts(pts) || (activeRamal?.pts === pts ? activeRamal : null);

  // PUNTO 1 (orig. usuario): ramal conectado a una CAJA — el extremo que SALE del cuadro se
  // RECORTA AL BORDE, siguiendo la dirección del trazo dibujado (jamás al punto medio del
  // lado). ENTRADA (fin): el trazo que termina DENTRO de la caja se deja completo (orig.
  // usuario 2026-09-18) — solo se recorta si SOBRESALE por el otro lado. El modelo también
  // recorta al asociar (asociarRamalABajantes, rama sale).
  if (r && 'ini' in r && pts.length >= 2 && engine.bajantes?.length) {
    const rr = r as PlanoRamal;
    const half = engine.cmToPlanePx(100) / 2;
    const esCajaCode = (code?: string) =>
      !!code &&
      engine.bajantes.some(
        (b) =>
          (b.code === code || b.id === code) && (b.tipo === 'caja_san' || b.tipo === 'caja_ll'),
      );
    /** Recorta SOLO la copia de dibujo del extremo `idx` al borde del cuadro (mitad de 100 cm) de la caja san/ll (Sanitaria/Lluvias) que nombran `ini`/`fin`; sin caja, no toca nada. Con `soloSiSale` (el `fin`) un extremo ya DENTRO del cuadro se respeta tal cual (entrada sin salida); si sobresale, se recorta por el borde que cruza. El extremo que sale (`ini`) siempre se recorta al borde. */
    const clipToEdge = (idx: number, code?: string, soloSiSale = false) => {
      if (!esCajaCode(code)) return;
      const caja = engine.bajantes.find(
        (b) =>
          (b.code === code || b.id === code) && (b.tipo === 'caja_san' || b.tipo === 'caja_ll'),
      );
      if (!caja || caja.x == null || caja.y == null) return;
      const other = pts[idx === 0 ? 1 : pts.length - 2];
      if (soloSiSale) {
        // ENTRADA sin salida (orig. usuario 2026-09-18): extremo DENTRO del cuadro → el trazo
        // se dibuja hasta donde el usuario lo dejó (la caja es solo trazo, se ve a través).
        // Si SOBRESALE (entra y sale del cuadro), el extremo se recorta al borde por donde
        // cruza, a lo largo del propio segmento. El extremo que SALE de la caja (pts[0], ini)
        // sigue recortándose siempre (PUNTO 1).
        const e = pts[idx];
        if (Math.abs(e[0] - caja.x) <= half && Math.abs(e[1] - caja.y) <= half) return;
        const oLen = Math.hypot(e[0] - other[0], e[1] - other[1]);
        if (oLen < 0.001) return;
        const ux = (e[0] - other[0]) / oLen;
        const uy = (e[1] - other[1]) / oLen;
        let sExit = Infinity;
        if (Math.abs(ux) > 1e-9) {
          const s = (caja.x + Math.sign(ux) * half - other[0]) / ux;
          const py = other[1] + uy * s;
          if (s > 0.01 && s < oLen && Math.abs(py - caja.y) <= half + 0.01) sExit = s;
        }
        if (Math.abs(uy) > 1e-9) {
          const s = (caja.y + Math.sign(uy) * half - other[1]) / uy;
          const px = other[0] + ux * s;
          if (s > 0.01 && s < oLen && Math.abs(px - caja.x) <= half + 0.01 && s < sExit) sExit = s;
        }
        if (!isFinite(sExit)) return;
        pts[idx] = [other[0] + ux * sExit, other[1] + uy * sExit];
        return;
      }
      const dx = other[0] - caja.x;
      const dy = other[1] - caja.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.001) return;
      const t = half / Math.max(Math.abs(dx) / len, Math.abs(dy) / len);
      pts[idx] = [caja.x + (dx / len) * t, caja.y + (dy / len) * t];
    };
    clipToEdge(0, rr.ini || undefined);
    clipToEdge(pts.length - 1, rr.fin || undefined, true);
  }

  // Gabinete GABn: el trazo se detiene en el borde del rectángulo (60×33 cm) por donde llega,
  // mutando SOLO cvsPts (copia de dibujo, jamás el modelo).
  if (pts.length >= 2 && engine.bajantes?.some((b) => b.tipo === 'gabinete')) {
    const w = engine.realMmToCanvasPx(600);
    const hw = w / 2;
    const hh = (w * 0.55) / 2;
    /** Recorta el extremo `i` (a <0.5 del centro del gabinete) al borde del rectángulo venga por donde venga el punto previo `j`: dirección centro→previo hasta salir del rect. Ej: trazo que llegaba al centro → se detiene en el filo, sin tapar el glifo del gabinete. */
    const trimGab = (i: number, j: number): void => {
      const gab = engine.bajantes.find(
        (b) => b.tipo === 'gabinete' && Math.hypot(b.x - pts[i][0], b.y - pts[i][1]) < 0.5,
      );
      if (!gab) return;
      const c = engine.toCvs(gab.x, gab.y);
      const b2 = cvsPts[j];
      // Dirección DESDE el centro hacia el punto previo (hacia afuera, por donde llegó el trazo).
      const ox = b2.x - c.x;
      const oy = b2.y - c.y;
      const l = Math.hypot(ox, oy);
      if (l < 1e-6) return;
      const ux = ox / l;
      const uy = oy / l;
      // Distancia del centro al borde del rect a lo largo de esa dirección.
      const t = Math.min(hw / Math.max(Math.abs(ux), 1e-9), hh / Math.max(Math.abs(uy), 1e-9));
      if (l <= t) return;
      const a = cvsPts[i];
      a.x = c.x + ux * t;
      a.y = c.y + uy * t;
    };
    trimGab(0, 1);
    trimGab(pts.length - 1, pts.length - 2);
  }

  // Codo de plano en un extremo compartido: recortar el cuerpo hasta el punto de tangencia del
  // arco (mismo actualRad que drawCornerCodoArc).
  if (r && pts.length >= 2) {
    const trim = (i: number, j: number) => {
      // Mismo criterio que el auto-arco del extremo (ramalJunctions): si la geometría forma
      // esquina de 2 brazos, el cuerpo se recorta aunque no haya codo estampado.
      const corner = planCodoCornerAt(engine, pts[i], false);
      if (!corner) return;
      const actualRad = corner.actualRad;
      const a = cvsPts[i],
        b = cvsPts[j];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l <= actualRad) return;
      a.x += ((b.x - a.x) / l) * actualRad;
      a.y += ((b.y - a.y) / l) * actualRad;
    };
    trim(0, 1);
    trim(pts.length - 1, pts.length - 2);
  }
  const netId = r ? r.net : engine.activeNet;
  const redSanVent = netId === 'san' || netId === 'vent';
  const mismaRed = (otro: PlanoRamal) =>
    otro.net === netId || (redSanVent && (otro.net === 'san' || otro.net === 'vent'));

  ctx.beginPath();
  ctx.moveTo(cvsPts[0].x, cvsPts[0].y);

  for (let i = 1; i < cvsPts.length; i++) {
    const isCorner = i < cvsPts.length - 1;
    let drewArc = false;

    if (isCorner) {
      const cvsA = cvsPts[i - 1];
      const cvsB = cvsPts[i];
      const cvsC = cvsPts[i + 1];

      const ax = cvsB.x - cvsA.x,
        ay = cvsB.y - cvsA.y;
      const bx = cvsC.x - cvsB.x,
        by = cvsC.y - cvsB.y;
      const lenA = Math.hypot(ax, ay),
        lenB = Math.hypot(bx, by);

      if (lenA > 0 && lenB > 0) {
        const ux = -ax / lenA,
          uy = -ay / lenA;
        const vx = bx / lenB,
          vy = by / lenB;
        const cosAngle = ux * vx + uy * vy;

        const pt = pts[i];
        let isJunc = false;
        for (let k = 0; k < pts.length; k++) {
          if (k !== i && Math.hypot(pts[k][0] - pt[0], pts[k][1] - pt[1]) < 0.5) {
            isJunc = true;
            break;
          }
        }
        if (!isJunc) {
          const rr = idx.porPts(pts);
          if (rr) {
            const hasTrib = idx
              .hijosDe(rr.id)
              .some(
                (other) =>
                  other.pts.length >= 2 &&
                  Math.hypot(other.pts[0][0] - pt[0], other.pts[0][1] - pt[1]) < 0.5,
              );
            if (hasTrib) isJunc = true;
          }
        }
        // N2: codo en quiebre interior no debe dibujarse si hay otro ramal (misma red) tocando ese vértice (tee)
        if (!isJunc) {
          // Vértice a <0.5 (tocan) o cuerpo que pasa por el punto (cruzan): dos consultas al
          // índice del frame en vez del barrido de todos los ramales por cada codo.
          const toca = idx.tocan(pt[0], pt[1]);
          for (const ref of toca) {
            if (ref.r.pts === pts) continue;
            if (mismaRed(ref.r)) {
              isJunc = true;
              break;
            }
          }
          if (!isJunc) {
            for (const other of idx.cruzan(pt[0], pt[1])) {
              if (other.pts === pts) continue;
              if (mismaRed(other)) {
                isJunc = true;
                break;
              }
            }
          }
        }
        if (!isJunc) {
          // Supresión del arco de codo SOLO cuando un bajante ocupa REALMENTE la unión:
          // radio de contacto del símbolo (rimTol), no una banda fija de 10 unidades de plano
          // alrededor del vértice y de los segmentos adyacentes — en trazos largos, cualquier
          // bajante que pasaba cerca de la tubería (no de la unión) mataba el codo (orig.
          // usuario: la longitud del trazo no debe influir en los accesorios).
          isJunc = engine.bajantes.some((b) => {
            if (b.net !== netId) return false;
            const lvl = engine.nivelActual?.label ?? '';
            const disp = b.desplazamientos?.[lvl];
            const bx = b.x + (disp?.dx || 0);
            const by = b.y + (disp?.dy || 0);
            const rimTol = (b._circ?.r || 8 * engine.zoom) / (engine.zoom || 1) + 1;
            return Math.hypot(bx - pt[0], by - pt[1]) < rimTol;
          });
          if (!isJunc) {
            // Mismo criterio para fantasmas entre pisos: solo si el fantasma está EN el vértice.
            isJunc = engine.crossFloorGhosts.some((g) => {
              if (g.net !== netId) return false;
              const ghostTol =
                ((g as { _ghost?: { r?: number } })._ghost?.r || 8 * engine.zoom) /
                  (engine.zoom || 1) +
                1;
              return Math.hypot(g.x - pt[0], g.y - pt[1]) < ghostTol;
            });
          }
        }

        // Codo 45° (inglete) y codo 90° (arco): mismo preámbulo, mismo bloque de trazo —
        // solo difiere la geometría central (línea por B vs arco con centro/radio).
        const is45 = Math.abs(cosAngle + Math.cos(Math.PI / 4)) < 0.05;
        const es90 = Math.abs(cosAngle) < 0.05;
        if ((is45 || es90) && !isJunc) {
          const rad = engine.mm2cvs(1.5);
          const actualRad = Math.min(rad, lenA * 0.8, lenB * 0.8);

          if (actualRad > 0.1) {
            const T_A = { x: cvsB.x + actualRad * ux, y: cvsB.y + actualRad * uy };
            const T_C = { x: cvsB.x + actualRad * vx, y: cvsB.y + actualRad * vy };
            const perp_u = { x: -uy, y: ux };
            const perp_v = { x: -vy, y: vx };
            let ccx = 0,
              ccy = 0,
              angle_TA = 0,
              angle_TC = 0,
              counterclockwise = false;
            if (!is45) {
              ccx = cvsB.x + (ux + vx) * actualRad;
              ccy = cvsB.y + (uy + vy) * actualRad;
              angle_TA = Math.atan2(-vy, -vx);
              angle_TC = Math.atan2(-uy, -ux);
              counterclockwise = ux * vy - uy * vx > 0;
            }

            if (!marksOnly) {
              ctx.lineTo(T_A.x, T_A.y);
              ctx.stroke();
            }

            ctx.save();
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            // Hay que reiniciar el dash explícitamente — ctx.save() conserva el dash que el
            // llamador fijó para el cuerpo (p. ej. la línea discontinua de un tributario), así
            // que sin esto el propio símbolo de codo lo hereda y se dibuja también discontinuo.
            ctx.setLineDash([]);
            ctx.beginPath();
            if (is45) {
              ctx.moveTo(T_A.x, T_A.y);
              ctx.lineTo(cvsB.x, cvsB.y);
              ctx.lineTo(T_C.x, T_C.y);
            } else {
              ctx.arc(ccx, ccy, actualRad, angle_TA, angle_TC, counterclockwise);
            }
            // Mismo color y grosor del cuerpo: el codo es la CONTINUACIÓN del ramal, no un
            // glifo negro encima (el estilo lo dejó el llamador en ctx).
            ctx.stroke();
            // Encima, el SÍMBOLO del codo (negro): la continuación verde quita el ángulo
            // recto de la tubería, no el glifo.
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 1.2 * engine.zoom * (engine.lineWidthScale || 1);
            ctx.stroke();
            ctx.restore();

            if (!marksOnly) {
              ctx.beginPath();
              ctx.moveTo(T_C.x, T_C.y);
            }

            elbows.push({ T_A, T_C, perp_u, perp_v });
            drewArc = true;
          }
        }
      }
    }

    if (!drewArc && !marksOnly) {
      ctx.lineTo(cvsPts[i].x, cvsPts[i].y);
    }
  }

  if (!marksOnly) {
    ctx.stroke();
  }

  if (elbows.length > 0) {
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.setLineDash([]);
    const tickLen = engine.mm2cvs(1.2);
    // Trazos transversales del codo en los puntos de tangencia, extremo cuadrado.
    ctx.lineCap = 'square';
    ctx.lineWidth = 1 * engine.zoom * (engine.lineWidthScale || 1);
    elbows.forEach((elb) => {
      ctx.beginPath();
      ctx.moveTo(
        elb.T_A.x - (elb.perp_u.x * tickLen) / 2,
        elb.T_A.y - (elb.perp_u.y * tickLen) / 2,
      );
      ctx.lineTo(
        elb.T_A.x + (elb.perp_u.x * tickLen) / 2,
        elb.T_A.y + (elb.perp_u.y * tickLen) / 2,
      );
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(
        elb.T_C.x - (elb.perp_v.x * tickLen) / 2,
        elb.T_C.y - (elb.perp_v.y * tickLen) / 2,
      );
      ctx.lineTo(
        elb.T_C.x + (elb.perp_v.x * tickLen) / 2,
        elb.T_C.y + (elb.perp_v.y * tickLen) / 2,
      );
      ctx.stroke();
    });
    ctx.restore();
  }

  return marksOnly ? [] : elbows;
}
