import { proyectarEnSegmento } from '../shared/geometry.ts';

/** Reglas geométricas del dibujo por red: ángulos legales, imanes de 45°/90° y detección de uniones
 * (tee/codo/yee). Ej: un giro de 90° en san (Sanitaria) se rechaza; en af (Agua Fría) se acepta. */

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

/** ¿El trazo quedó con dobleces legales para su red (±0,5°)? san (Sanitaria)/ll (Lluvias): recto o
 * giro de 45°; gas (Gas): recto o 90°; af (Agua Fría)/ac (Agua Caliente): giros de 45° o 90°
 * (sus tributarios, solo 90°); vent (Ventilación) con 3+ puntos: solo el primer tramo, a
 * múltiplo de 45°. Ej: giro de 90° en san → false; en af → true. Sin snap no valida af/ac/gas. */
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

/** Inclinación del primer tramo en grados, redondeada y normalizada entre −90° y 90°; con ella se
 * gira la etiqueta a lo largo de la tubería. Ej: primer tramo horizontal → 0°; vertical → 90° o
 * −90° según el sentido. */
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

/** Para un ramalito (tributario) que cuelga de otro, busca el punto del ramal principal desde el
 * que puede salir a 45° y está a ≤ threshold (unidades de plano) del cursor. Ej: cursor a 15
 * unidades del punto de salida a 45° más cercano, con threshold=20 → devuelve ese punto; sin
 * ninguno cerca, null. */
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
