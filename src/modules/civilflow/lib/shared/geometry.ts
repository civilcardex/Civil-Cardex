/** Distancia mínima ramal↔muro (NFPA 13, RCI): un ramal no puede quedar pegado ni cruzar
 *  un muro. Única copia — la comparten el chequeo EN VIVO del visor y la verificación de
 *  tabla del módulo RCI (si difirieran, el mismo trazo pasaría en el dibujo y fallaría en
 *  la tabla). Ej: distSegSeg(muro, ramal) < MIN_MURO_M → violación. */
export const MIN_MURO_M = 0.1;

/** Distancia mínima entre dos segmentos AB y CD (en las unidades que vengan). Punto-a-
 *  segmento en ambos sentidos + test de cruce (se cruzan → 0). Ej: un muro que atraviesa el
 *  ramal queda a 0 m aunque sus extremos estén lejos (verificación ramales↔muros del RCI). */
export function distSegSeg(a: number[], b: number[], c: number[], d: number[]): number {
  const cross = (o: number[], p: number[], q: number[]): number =>
    (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0)))
    return 0;
  return Math.min(
    distToSegment(a, c, d),
    distToSegment(b, c, d),
    distToSegment(c, a, b),
    distToSegment(d, a, b),
  );
}

/** ¿El punto cae dentro del polígono (ray casting)? Los vértices deben estar en orden de
 *  recorrido (el polígono de un área dibujada lo es). Única copia — la usan el conteo de
 *  rociadores del rectángulo de fuego (RCIDesign), el canvas (RCISvgCanvas) y su banner.
 *  Ej: puntoEnPoligono([2,3], [[0,0],[10,0],[10,10],[0,10]]) → true. */
export function puntoEnPoligono(p: number[], poly: number[][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as [number, number];
    const [xj, yj] = poly[j] as [number, number];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi + 1e-12) + xi)
      c = !c;
  }
  return c;
}

/** ¿Los segmentos AB y CD se cortan de verdad (no solo comparten un extremo)? Se usa para
 *  separar el CRUCE tubería–muro de la distancia mínima rociador–muro (NFPA 13-2025 9.5.3).
 *  Ej: tubería horizontal en y=0 y muro vertical x=2 → true. */
export function segmentosSeCruzan(a: number[], b: number[], c: number[], d: number[]): boolean {
  const cross = (p: number[], q: number[], r: number[]): number =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const c1 = cross(a, b, c);
  const c2 = cross(a, b, d);
  const c3 = cross(c, d, a);
  const c4 = cross(c, d, b);
  const eps = 1e-9;
  if (Math.abs(c1) < eps && Math.abs(c2) < eps) {
    /* H-09 (remediación 2026-11-27): colineales — cruce solo con SOLAPE de longitud positiva
     * (el contacto en un punto, incluido compartir un extremo, NO cruza). Se mide el solape
     * sobre el eje dominante y por construcción es SIMÉTRICO al intercambiar los segmentos;
     * tramos degenerados (longitud 0) jamás cruzan. */
    const eje = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
    const lo1 = Math.min(a[eje], b[eje]);
    const hi1 = Math.max(a[eje], b[eje]);
    const lo2 = Math.min(c[eje], d[eje]);
    const hi2 = Math.max(c[eje], d[eje]);
    return Math.min(hi1, hi2) - Math.max(lo1, lo2) > 1e-9;
  }
  return c1 * c2 < -eps && c3 * c4 < -eps;
}

/** Centro del rociador dentro del rectángulo O sobre su borde (tolerancia numérica). El
 *  ray-casting puro excluye el borde, pero un rociador centrado en la línea sí está en operación.
 *  Ej: punto sobre el lado superior del área → true. */
export function puntoEnORectangulo(p: number[], poly: number[][]): boolean {
  return (
    puntoEnPoligono(p, poly) ||
    distToPolyline(p, poly) < 1e-9 ||
    (poly.length >= 3 && distToSegment(p, poly.at(-1)!, poly[0]) < 1e-9)
  );
}

/** Distancia del punto p al segmento a→b (px): la proyección se recorta al tramo, así que "más allá del extremo" mide hasta el extremo. Es la base de todos los hit-tests de tuberías. */
export function distToSegment(p: number[], a: number[], b: number[]): number {
  const pr = proyectarEnSegmento(p, a, b);
  return pr ? pr.dist : Math.hypot(p[0] - a[0], p[1] - a[1]);
}

/**
 * Proyección del punto p sobre el segmento a→b con el parámetro t recortado a [0,1]:
 * devuelve el punto proyectado, t y su distancia a p; `null` si el segmento es degenerado.
 * Ej: `proyectarEnSegmento([5, 3], [0, 0], [10, 0])` → `{ t: 0.5, x: 5, y: 0, dist: 3 }`.
 * @param p - Punto [x, y].
 * @param a - Inicio del segmento [x, y].
 * @param b - Fin del segmento [x, y].
 * @returns Proyección `{ t, x, y, dist }` o `null` si a y b coinciden.
 */
export function proyectarEnSegmento(
  p: number[],
  a: number[],
  b: number[],
): { t: number; x: number; y: number; dist: number } | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return null;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  const x = a[0] + t * dx;
  const y = a[1] + t * dy;
  return { t, x, y, dist: Math.hypot(p[0] - x, p[1] - y) };
}

/**
 * Distancia mínima del punto a una polilínea (el menor valor entre sus segmentos, en las mismas
 * unidades de entrada). Devuelve `Infinity` si la polilínea tiene menos de 2 vértices.
 * Ej: distToPolyline([5, 3], [[0, 0], [10, 0]]) → 3.
 * @param p - Punto [x, y].
 * @param pts - Lista ordenada de vértices [x, y].
 * @returns Distancia mínima (mismas unidades) o `Infinity` si hay < 2 puntos.
 */
export function distToPolyline(p: number[], pts: number[][]): number {
  let minDist = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(p, pts[i], pts[i + 1]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/**
 * Punto de origen del flujo de un trazo: primer vértice si es normal, o último si tiene
 * `_tribReversed` (flag de flujo invertido en tributario); devuelve `[]` con menos de 2 vértices.
 * Ej: `{ pts: [[0, 0], [10, 0]], _tribReversed: true }` → `[10, 0]`.
 * @param r - Trazo con lista de vértices `pts` y bandera opcional `_tribReversed`.
 * @returns Coordenadas `[x, y]` del origen de flujo, o `[]` si el trazo es inválido.
 */
export function origenDe(r: { pts?: number[][] | null; _tribReversed?: boolean }): number[] {
  const pts = r.pts || [];
  if (pts.length < 2) return [];
  return r._tribReversed ? (pts[pts.length - 1] as number[]) : (pts[0] as number[]);
}

/**
 * Colapsa vectores unitarios casi paralelos en el MISMO sentido (`u·v > 0.99`, ≈ 8°):
 * conserva el primero de cada dirección; opuestos (0°/180°, `u·v = -1`) quedan separados.
 * Ej: `[0°, 5°, 90°]` → 2 direcciones; `[0°, 180°, 90°]` → 3 direcciones.
 * @param vectors - Vectores normalizados `{ x, y }`.
 * @returns Subconjunto con un vector representativo por sentido único.
 */
export function uniqDirs<T extends { x: number; y: number }>(vectors: T[]): T[] {
  // Umbral único compartido por la detección de yees en san (Sanitaria) y rci (Red Contra Incendio).
  const uniq: T[] = [];
  for (const v of vectors) {
    if (!uniq.some((u) => u.x * v.x + u.y * v.y > 0.99)) uniq.push(v);
  }
  return uniq;
}

/**
 * Clave estable de un punto a 3 decimales, para agrupar vértices coincidentes.
 * Ej: `pointKey(1.0004, 2)` → `'1.000_2.000'`.
 * @param x - Coordenada x.
 * @param y - Coordenada y.
 * @returns Clave `'x_y'` redondeada a milésimas.
 */
export function pointKey(x: number, y: number): string {
  return `${x.toFixed(3)}_${y.toFixed(3)}`;
}
