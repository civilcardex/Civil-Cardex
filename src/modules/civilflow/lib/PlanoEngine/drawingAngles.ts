import { pointToSegmentDist } from './HitTester.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';
import { proyectarEnSegmento } from '../shared/geometry.ts';

/** Ángulos legales de las tuberías por red, imanes de 45°/90° y detección de uniones (tee/codo/yee). Es la policía geométrica de lo que se puede dibujar. */

/** ¿Son estas dos redes la misma a la hora de buscar uniones? La sanitaria y la ventilación cuentan
 *  como una sola: comparten nodos y un codo en una unión afecta a las dos.
 *  Ej: sameNetGroup('san','vent') es true; ('san','ll') es false. */
export function sameNetGroup(a: string, b: string): boolean {
  return a === b || ((a === 'san' || a === 'vent') && (b === 'san' || b === 'vent'));
}

/** Margen en grados para no rechazar un ángulo por decimales: el ajuste a 45°/90° del dibujo ya
 *  sale exacto, así que ±0.5° solo absorbe error de coma flotante, no dibujo libre. */
export const ANGLE_EPS = 0.5;

/** ¿El giro interno (180° − ángulo de giro) está entre los permitidos de la red, con ±0.5° de margen? san (Sanitaria)/ll (Lluvias): 180° o 135°. gas (Gas): 180° o 90°. af (Agua Fría)/ac (Agua Caliente): 180°, 135° o 90°.
 *  Ej: giro interno de 90° en san → false (esas redes no giran a 90° en el trazo); en af (Agua Fría) → true. */
function internalAngleOk(internalAngle: number, net: string): boolean {
  if (net === 'san' || net === 'll') {
    // Solo recto (180°) o giro de 45° (135°) — los giros de 90° y cualquier ángulo
    // intermedio quedan fuera.
    return Math.abs(internalAngle - 180) <= ANGLE_EPS || Math.abs(internalAngle - 135) <= ANGLE_EPS;
  }
  if (net === 'gas') {
    return Math.abs(internalAngle - 90) <= ANGLE_EPS || Math.abs(internalAngle - 180) <= ANGLE_EPS;
  }
  // af/ac: el giro interno debe ser múltiplo de 45° y ≥ 90° (recto 180°, giro 45° → 135°,
  // giro 90° → 90°) — exacto, sin tolerancias laxas.
  return (
    Math.abs(internalAngle - 180) <= ANGLE_EPS ||
    Math.abs(internalAngle - 135) <= ANGLE_EPS ||
    Math.abs(internalAngle - 90) <= ANGLE_EPS
  );
}

/** ¿El trazo quedó con dobleces legales? Cada red permite ciertos ángulos: san (Sanitaria) y ll
 *  (Lluvias) solo recto o giro de 45°; gas (Gas) y los ramalitos de af (Agua Fría)/ac (Agua
 *  Caliente) a 90°. Tolerancia ±0.5° (el imán del snap ya deja los ángulos casi exactos).
 *  @returns true si cumple y se puede quedar en el plano.
 *  @param snapOn snap activo; sin snap no valida af (Agua Fria), ac (Agua Caliente), gas (Gas). */
export function checkRamalAngles(
  pts: number[][],
  net: string,
  tipo?: string,
  snapOn: boolean = true,
): boolean {
  if (pts.length < 2) return true;
  if (!snapOn && (net === 'ac' || net === 'af' || net === 'gas')) return true;
  // Ítem 5: vent primer segmento sigue san, resto ruteo libre
  if (net === 'vent' && pts.length > 2) {
    // Solo validar primer segmento (45°) y no los siguientes
    const [x1, y1] = pts[0];
    const [x2, y2] = pts[1];
    const dx = x2 - x1,
      dy = y2 - y1;
    if (Math.hypot(dx, dy) >= 0.1) {
      const deg = Math.round(((((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360);
      const rem = deg % 45;
      if (rem > ANGLE_EPS && rem < 45 - ANGLE_EPS) return false;
    }
    return true;
  }
  const isSanOrLl = net === 'san' || net === 'll';
  const isGas = net === 'gas';
  const isTributarioAcAf = (net === 'af' || net === 'ac') && tipo === 'tributario';

  if (!isSanOrLl) {
    const requiredStep = isTributarioAcAf || isGas ? 90 : 45;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const dx = x2 - x1,
        dy = y2 - y1;
      if (Math.hypot(dx, dy) < 0.1) continue;
      const deg = Math.round(((((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360);
      const rem = deg % requiredStep;
      if (rem > ANGLE_EPS && rem < requiredStep - ANGLE_EPS) {
        return false;
      }
    }
  }

  for (let i = 0; i < pts.length - 2; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[i + 2];

    const dx1 = x2 - x1,
      dy1 = y2 - y1;
    const dx2 = x3 - x2,
      dy2 = y3 - y2;
    if (Math.hypot(dx1, dy1) < 0.1 || Math.hypot(dx2, dy2) < 0.1) continue;

    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    const dot = dx1 * dx2 + dy1 * dy2;
    const cosVal = dot / (len1 * len2);
    const turnAngle = (Math.acos(Math.max(-1, Math.min(1, cosVal))) * 180) / Math.PI;
    const internalAngle = 180 - turnAngle;

    if (!internalAngleOk(internalAngle, isGas ? 'gas' : net)) {
      return false;
    }
  }

  return true;
}

/** Tolerancia (px de plano) para considerar que la intersección cae en una PUNTA: el trazo
 *  que solo toca el extremo de otro no es un cruce (misma tolerancia de contacto del extractor). */
const TOL_PUNTA_PX = 0.5;

/** Punto donde dos tramos se CRUZAN de verdad (no donde se tocan en una punta), o null si no se cruzan; la tolerancia de punta es 0,5 px (un contacto de 0,2 px por redondeo sigue siendo toque).
 * Ej: trazo que termina sobre el cuerpo de otro → null; cruce que pasa de largo → punto.
 */
export function segmentIntersectionPoint(
  a1: number[],
  a2: number[],
  b1: number[],
  b2: number[],
): [number, number] | null {
  const [x1, y1] = a1,
    [x2, y2] = a2,
    [x3, y3] = b1,
    [x4, y4] = b2;
  const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(d) < 1e-10) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / d;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  const ix = x1 + t * (x2 - x1);
  const iy = y1 + t * (y2 - y1);
  const dA1 = Math.hypot(ix - x1, iy - y1);
  const dA2 = Math.hypot(ix - x2, iy - y2);
  const dB1 = Math.hypot(ix - x3, iy - y3);
  const dB2 = Math.hypot(ix - x4, iy - y4);
  if (dA1 < TOL_PUNTA_PX || dA2 < TOL_PUNTA_PX || dB1 < TOL_PUNTA_PX || dB2 < TOL_PUNTA_PX)
    return null;
  return [ix, iy];
}

/** La inclinación del primer tramo del ramal (entre -90° y 90°): con ella se gira la etiqueta
 *  para que quede a lo largo de la tubería. */
export function _firstSegmentAngle(pts: number[][]): number {
  if (pts.length < 2) return 0;
  const dx = pts[1][0] - pts[0][0];
  const dy = pts[1][1] - pts[0][1];
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  return Math.round(angle);
}

/** Ángulo del tramo que cae en la MITAD del recorrido de la tubería, en grados y redondeado.
 *  Ej: en una L de 2 m + 1 m devuelve 0°, porque la mitad cae dentro del primer tramo. */
export function angleAtHalfLength(pts: number[][]): number {
  if (pts.length < 2) return 0;
  let total = 0;
  const lens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    lens.push(l);
    total += l;
  }
  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < lens.length; i++) {
    if (acc + lens[i] >= half) {
      const dx = pts[i + 1][0] - pts[i][0];
      const dy = pts[i + 1][1] - pts[i][1];
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      return Math.round(angle);
    }
    acc += lens[i];
  }
  return _firstSegmentAngle(pts);
}

/** Índice del tramo más cercano a (x, y) por distancia a segmento; 0 si la polilínea tiene <2 puntos. Ej: punto junto al 2.º tramo de 3 → devuelve 1. */
function segmentIndexAtPosition(pts: number[][], x: number, y: number): number {
  if (pts.length < 2) return 0;
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const pr = proyectarEnSegmento([x, y], pts[i], pts[i + 1]);
    if (!pr) continue;
    const d = pr.dist;
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Ángulo del tramo más cercano a un punto dado, en grados y redondeado. Ej: para saber hacia
 *  dónde corre la tubería que pasa bajo el cursor. */
export function angleAtPosition(pts: number[][], x: number, y: number): number {
  if (pts.length < 2) return 0;
  const idx = segmentIndexAtPosition(pts, x, y);
  const dx = pts[idx + 1][0] - pts[idx][0];
  const dy = pts[idx + 1][1] - pts[idx][1];
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  return Math.round(angle);
}

/** Qué tramo de la tubería está más cerca de un punto, con su dirección ya en unidades del plano;
 *  null si el trazo tiene menos de dos puntos. Ej: orienta lo que se dibuja desde ese punto. */
export function segmentAtPosition(
  pts: number[][],
  x: number,
  y: number,
): { idx: number; dx: number; dy: number } | null {
  if (pts.length < 2) return null;
  const idx = segmentIndexAtPosition(pts, x, y);
  return { idx, dx: pts[idx + 1][0] - pts[idx][0], dy: pts[idx + 1][1] - pts[idx][1] };
}

/** Cuando dibujas un ramalito que cuelga de otro (tributario), el cursor se pega a los puntos del
 *  ramal principal desde donde puede salir a 45°.
 *  @returns el punto de enganche o null si no hay ninguno cerca. */
export function snapTributaryToPadre45Deg(
  cursorX: number,
  cursorY: number,
  lastX: number,
  lastY: number,
  pts: number[][],
  threshold: number,
): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let minD = Infinity;

  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dx = x2 - x1,
      dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) continue;
    const len = Math.sqrt(lenSq);
    const ux = dx / len,
      uy = dy / len;

    const tLast = ((lastX - x1) * dx + (lastY - y1) * dy) / lenSq;
    const projX = x1 + tLast * dx;
    const projY = y1 + tLast * dy;

    const perpDist = Math.hypot(lastX - projX, lastY - projY);

    const q1x = projX + ux * perpDist;
    const q1y = projY + uy * perpDist;
    const q2x = projX - ux * perpDist;
    const q2y = projY - uy * perpDist;

    const checkPoint = (qx: number, qy: number) => {
      const t = ((qx - x1) * dx + (qy - y1) * dy) / lenSq;
      if (t >= 0 && t <= 1) {
        const d = Math.hypot(cursorX - qx, cursorY - qy);
        if (d < minD && d <= threshold) {
          minD = d;
          best = { x: qx, y: qy };
        }
      }
    };
    checkPoint(q1x, q1y);
    checkPoint(q2x, q2y);
    checkPoint(projX, projY);
  }
  return best;
}

// Detecta un codo formado donde el extremo de ESTE ramal se encuentra con el extremo de OTRO
// ramal en (aproximadamente) el mismo punto — a diferencia del chequeo de vértice interno
// (puntos consecutivos del MISMO ramal), esto cubre dos ramales dibujados por separado que se
// unen extremo con extremo, o un arrastre que alinea el extremo de un ramal con el de otro.
/** Dos tuberías dibujadas por separado se tocan punta con punta y forman un codo: ¿a qué ángulo
 *  queda (45° o 90°) y con qué ramal? Es lo que dispara el modal para elegir el accesorio.
 *  @returns ángulo e id del otro ramal, o null. */
function detectJunctionAccesorio(
  engine: IPlanoEngineCore,
  ramalId: string,
  epIdx: number,
): { angleDeg: number; otherRamalId: string } | null {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return null;
  const ep = r.pts[epIdx];
  const otherIdxInR = epIdx === 0 ? 1 : r.pts.length - 2;
  const awayRx = r.pts[otherIdxInR][0] - ep[0],
    awayRy = r.pts[otherIdxInR][1] - ep[1];
  const lenR = Math.hypot(awayRx, awayRy);
  if (lenR < 0.001) return null;

  const TOL = 0.5;
  for (const r2 of engine.ramales) {
    if (r2.id === r.id || !sameNetGroup(r2.net, r.net)) continue;
    if (!r2.pts || r2.pts.length < 2) continue;
    for (const j of [0, r2.pts.length - 1]) {
      const p2 = r2.pts[j];
      if (Math.hypot(p2[0] - ep[0], p2[1] - ep[1]) >= TOL) continue;
      const otherIdxInR2 = j === 0 ? 1 : r2.pts.length - 2;
      const awayR2x = r2.pts[otherIdxInR2][0] - p2[0],
        awayR2y = r2.pts[otherIdxInR2][1] - p2[1];
      const lenR2 = Math.hypot(awayR2x, awayR2y);
      if (lenR2 < 0.001) continue;
      const dot = (awayRx * awayR2x + awayRy * awayR2y) / (lenR * lenR2);
      const rawAngle = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
      const turnAngle = 180 - rawAngle;
      if (Math.abs(turnAngle - 45) <= ANGLE_EPS || Math.abs(turnAngle - 90) <= ANGLE_EPS) {
        const snapped = Math.abs(turnAngle - 45) < Math.abs(turnAngle - 90) ? 45 : 90;
        return { angleDeg: snapped, otherRamalId: r2.id };
      }
    }
  }
  return null;
}

/** Una unión que todavía necesita que el usuario diga qué accesorio lleva (tee, codo o yee), con
 *  el punto exacto donde pasó y si quedó en T.
 *  Ej: al terminar RAF1 sobre el cuerpo de RAF2, salta el modal con estos datos. */
interface AccesorioTrigger {
  ramalId: string;
  angleDeg: number;
  junctionIndex: number;
  point: number[];
  net: string;
  isTee: boolean;
}

// Fuente única de verdad para "¿este ramal necesita el modal de selección de accesorio ahora
// mismo?" — se usa tanto justo después de dibujar un ramal como al terminar un arrastre, porque
// una unión puede crearse de cualquiera de las dos formas (dos ramales unidos al dibujar, o
// arrastrando uno hasta otro). Se salta una unión que ya tiene accesorio/aparato resuelto para
// no molestar en cada arrastre posterior una vez que el usuario ya respondió.
/** ¿Hay que preguntar qué accesorio (tee/codo/yee) lleva alguna unión de este ramal? Solo
 *  pregunta si la unión quedó sin resolver, para no molestar en cada arrastre.
 *  @returns info del disparador o null. */
export function detectAccesorioTrigger(
  engine: IPlanoEngineCore,
  ramalId: string,
): AccesorioTrigger | null {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return null;

  const lastIdx = r.pts.length - 1;
  const endpointResolved = (idx: number) =>
    idx === 0 ? !!(r.accesorioInicio || r.aparatoInicio) : !!(r.accesorioFin || r.aparatoFin);

  for (const epIdx of [0, lastIdx]) {
    if (endpointResolved(epIdx)) continue;
    const ep = r.pts[epIdx];
    const tee = isTeeAtEndpoint(ep, engine, r.id, r.net);
    if (tee.isTee && tee.throughRamalId) {
      const TOL = 0.5;
      // N6: si el punto ya tiene un codo (Q90) y ahora se forma una T (3 brazos), eliminar
      // ÚNICAMENTE el codo para dejar paso a la T — no bloquear el modal de T.
      // Se detecta por id que contiene 'codo' (cubre todos los codos de cualquier red).
      for (const rr of engine.ramales) {
        if (!sameNetGroup(rr.net, r.net) || !rr.pts) continue;
        const isCodo = (v: string | undefined) => !!v && v.toLowerCase().includes('codo');
        if (
          rr.accesorioInicio &&
          isCodo(rr.accesorioInicio) &&
          Math.hypot(rr.pts[0][0] - ep[0], rr.pts[0][1] - ep[1]) < TOL
        ) {
          rr.accesorioInicio = '';
        }
        const li = rr.pts.length - 1;
        if (
          rr.accesorioFin &&
          isCodo(rr.accesorioFin) &&
          Math.hypot(rr.pts[li][0] - ep[0], rr.pts[li][1] - ep[1]) < TOL
        ) {
          rr.accesorioFin = '';
        }
        if (rr.accMed) {
          for (const k of Object.keys(rr.accMed)) {
            const m = k.match(/^accMed(\d+)$/);
            if (!m) continue;
            const v = rr.accMed[k];
            if (!v || !isCodo(v)) continue;
            const p = rr.pts[parseInt(m[1], 10)];
            if (p && Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL) delete rr.accMed[k];
          }
        }
      }
      // Tee ya resuelta: si CUALQUIER ramal en esta unión ya tiene accesorio TEE (no codo) colocado,
      // no volver a disparar el popup. Los codos ya fueron limpiados arriba, así que no bloquean.
      let alreadyResolved = false;
      for (const rr of engine.ramales) {
        if (!sameNetGroup(rr.net, r.net) || !rr.pts || rr.id === r.id) continue;
        const isCodo = (v: string) => v.toLowerCase().includes('codo');
        if (
          rr.accesorioInicio &&
          !isCodo(rr.accesorioInicio) &&
          Math.hypot(rr.pts[0][0] - ep[0], rr.pts[0][1] - ep[1]) < TOL
        ) {
          alreadyResolved = true;
          break;
        }
        if (
          rr.accesorioFin &&
          !isCodo(rr.accesorioFin) &&
          Math.hypot(rr.pts[rr.pts.length - 1][0] - ep[0], rr.pts[rr.pts.length - 1][1] - ep[1]) <
            TOL
        ) {
          alreadyResolved = true;
          break;
        }
        if (rr.accMed) {
          for (const [k, v] of Object.entries(rr.accMed)) {
            const m = k.match(/^accMed(\d+)$/);
            if (!m || !v || isCodo(v)) continue;
            const p = rr.pts[parseInt(m[1], 10)];
            if (p && Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL) {
              alreadyResolved = true;
              break;
            }
          }
          if (alreadyResolved) break;
        }
      }
      if (alreadyResolved) continue;
      return {
        ramalId: tee.throughRamalId,
        angleDeg: 90,
        junctionIndex: -1,
        point: ep,
        net: r.net,
        isTee: true,
      };
    }
  }

  const isGas = r.net === 'gas';
  for (const epIdx of [0, lastIdx]) {
    if (endpointResolved(epIdx)) continue;
    const ep = r.pts[epIdx];
    // Si algún OTRO ramal en este extremo ya lleva un accesorio, la unión está resuelta — no
    // abrir el modal otra vez solo porque aquí también exista un ángulo de codo.
    let epAlreadyResolved = false;
    {
      const TOL = 0.5;
      for (const rr of engine.ramales) {
        if (!sameNetGroup(rr.net, r.net) || !rr.pts || rr.id === r.id) continue;
        if (rr.accesorioInicio && Math.hypot(rr.pts[0][0] - ep[0], rr.pts[0][1] - ep[1]) < TOL) {
          epAlreadyResolved = true;
          break;
        }
        if (
          rr.accesorioFin &&
          Math.hypot(rr.pts[rr.pts.length - 1][0] - ep[0], rr.pts[rr.pts.length - 1][1] - ep[1]) <
            TOL
        ) {
          epAlreadyResolved = true;
          break;
        }
        if (rr.accMed) {
          for (const [k, v] of Object.entries(rr.accMed)) {
            const m = k.match(/^accMed(\d+)$/);
            if (!m || !v) continue;
            const p = rr.pts[parseInt(m[1], 10)];
            if (p && Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL) {
              epAlreadyResolved = true;
              break;
            }
          }
          if (epAlreadyResolved) break;
        }
      }
    }
    if (epAlreadyResolved) continue;
    const junction = detectJunctionAccesorio(engine, r.id, epIdx);
    if (junction) {
      return {
        ramalId: junction.otherRamalId,
        angleDeg: junction.angleDeg,
        junctionIndex: -1,
        point: r.pts[epIdx],
        net: r.net,
        isTee: isGas ? true : false,
      };
    }
  }

  if (r.pts.length >= 3) {
    // Tributarios creados desde LÍNEA GUÍA (_sinAccMedInterior): sus dobleces son parte del
    // trazo dibujado por el usuario — sin glifos de accesorio interiores ni modales por ellos.
    if ((r as unknown as { _sinAccMedInterior?: boolean })._sinAccMedInterior) {
      return null;
    }
    for (let i = 1; i < lastIdx; i++) {
      // accMed es un mapa anidado con llaves 'accMed<i>' en PlanoRamal (PlanoState.ts:245) — la
      // lectura plana anterior r['accMed<i>'] nunca coincidía en silencio, así que los vértices
      // que ya tenían accesorio podían volver a disparar el modal. Leer la llave anidada.
      if (r.accMed?.[`accMed${i}`]) continue;
      const prev = r.pts[i - 1];
      const curr = r.pts[i];
      const next = r.pts[i + 1];
      const d1x = curr[0] - prev[0],
        d1y = curr[1] - prev[1];
      const d2x = next[0] - curr[0],
        d2y = next[1] - curr[1];
      const len1 = Math.hypot(d1x, d1y),
        len2 = Math.hypot(d2x, d2y);
      if (len1 < 0.001 || len2 < 0.001) continue;
      const dot = (d1x * d2x + d1y * d2y) / (len1 * len2);
      const cosVal = Math.max(-1, Math.min(1, dot));
      const angleDeg = (Math.acos(cosVal) * 180) / Math.PI;
      if (Math.abs(angleDeg - 45) <= ANGLE_EPS || Math.abs(angleDeg - 90) <= ANGLE_EPS) {
        const snapped = Math.abs(angleDeg - 45) < Math.abs(angleDeg - 90) ? 45 : 90;
        // 45° interior se resuelve solo (única opción). Para 90° en AC/AF/gas, mostrar modal
        // con las 3 variantes por radio (corto/medio/largo) en lugar de auto-asignar "medio".
        if (snapped === 90 && (r.net === 'ac' || r.net === 'af' || r.net === 'gas')) {
          return {
            ramalId: r.id,
            angleDeg: 90,
            junctionIndex: i,
            point: curr,
            net: r.net,
            isTee: false,
          };
        }
        if (!r.accMed) r.accMed = {};
        r.accMed[`accMed${i}`] =
          r.net === 'gas'
            ? 'codos_90_std'
            : snapped === 45
              ? 'codo45rc'
              : r.net === 'san' || r.net === 'll' || r.net === 'vent'
                ? 'codo90rc'
                : 'codo90rm';
        engine._markDirty();
        return null;
      }
    }
  }

  return null;
}

/** ¿Se puede poner aquí un codo de cambio de nivel (sube/baja)? En las uniones en T no: allí el
 *  accesorio es la propia tee y un codo de nivel no tendría sentido físico.
 *  Ej: donde se juntan tres tramos, la respuesta es false. */
export function codoNivelPermitidoEn(
  engine: IPlanoEngineCore,
  ramalId: string,
  point: number[],
): boolean {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.net) return true;
  const tee = isTeeAtEndpoint(point, engine, ramalId, r.net);
  return !tee.isTee;
}

// Devuelve a qué ramal EXISTENTE (no el recién dibujado/arrastrado, `currentRamalId`) debe
// asignarse la tee — el accesorio siempre pertenece al ramal que ya estaba, nunca al que se
// acaba de crear. Prefiere el ramal sobre cuyo CUERPO (mitad de segmento, no uno de sus propios
// extremos) cae el punto de la unión — ese es sin ambigüedad "el ramal al que se le hace la
// tee" — y si los tres segmentos se encuentran exactamente extremo con extremo (ningún cuerpo
// es el "pasante"), cae a cualquier otro ramal que comparta el punto.
/** ¿En este punto se juntan 3 o más tramos de tubería (una T)? Devuelve también sobre qué ramal
 *  cae la unión: la tee se le asigna al trazo que pasa de largo, nunca al recién creado.
 *  @returns bandera isTee y el id del ramal pasante. */
function isTeeAtEndpoint(
  ep: number[],
  engine: IPlanoEngineCore,
  currentRamalId: string,
  net: string,
): { isTee: boolean; throughRamalId: string | null } {
  const TOL = 0.5;
  let segmentCount = 0;
  let throughRamalId: string | null = null;
  let anyOtherRamalId: string | null = null;
  for (const r of engine.ramales) {
    if (!sameNetGroup(r.net, net)) continue;
    if (!r.pts || r.pts.length < 2) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const p1 = r.pts[i];
      const p2 = r.pts[i + 1];
      const dist = pointToSegmentDist(ep[0], ep[1], p1[0], p1[1], p2[0], p2[1]);
      if (dist < TOL) {
        const atP1 = Math.hypot(ep[0] - p1[0], ep[1] - p1[1]) < TOL;
        const atP2 = Math.hypot(ep[0] - p2[0], ep[1] - p2[1]) < TOL;
        if (atP1 || atP2) {
          segmentCount++;
          if (r.id !== currentRamalId) {
            // Preferir un ramal que NO fue creado automáticamente por una división (sin
            // mergesFrom) sobre el tramo posterior que sí lo fue — el accesorio debe ir en el
            // ramal existente real.
            if (
              !anyOtherRamalId ||
              (!r.mergesFrom && engine.ramales.find((x) => x.id === anyOtherRamalId)?.mergesFrom)
            ) {
              anyOtherRamalId = r.id;
            }
          }
        } else {
          segmentCount += 2;
          if (r.id !== currentRamalId) {
            // Misma regla que anyOtherRamalId: preferir un ramal que NO fue creado por una
            // división (sin mergesFrom) — el accesorio debe aterrizar en el ramal existente
            // real, no en el tramo posterior que creó la división.
            if (
              !throughRamalId ||
              (!r.mergesFrom && engine.ramales.find((x) => x.id === throughRamalId)?.mergesFrom)
            ) {
              throughRamalId = r.id;
            }
          }
        }
      }
    }
  }
  return { isTee: segmentCount >= 3, throughRamalId: throughRamalId ?? anyOtherRamalId };
}
