import { sameNetGroup } from './drawingAngles.ts';
import { REDES_PRESION } from './nodos.ts';
import type { PlanoRamal } from './PlanoState.ts';
import { proyectarEnSegmento } from '../shared/geometry.ts';

type TuboTee = Pick<PlanoRamal, 'id' | 'net' | 'pts' | 'tipo'> & Partial<Pick<PlanoRamal, 'piso'>>;

interface TeeDibujo {
  rama: TuboTee;
  tronco: TuboTee;
  punto: number[];
  /** Vértice interior ya existente; si no, segmento que contiene la unión. */
  vertice: number | null;
  segmento: number;
}

/** Tolerancia de dibujo (px): la misma de junctionAutoSplit para extremos coincidentes. */
const TOL_TEE = 0.5;

/** Distancia (px) entre dos puntos del plano, para las comparaciones de unión. */
const cercaTee = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < TOL_TEE;

/** Un vértice recto cuenta como cuerpo del ramal. Ej: el punto medio de tres puntos colineales. */
function verticeRecto(pts: number[][], indice: number): boolean {
  const prev = pts[indice - 1];
  const actual = pts[indice];
  const next = pts[indice + 1];
  if (!prev || !next) return false;
  const px = actual[0] - prev[0];
  const py = actual[1] - prev[1];
  const dx = next[0] - actual[0];
  const dy = next[1] - actual[1];
  return px * dx + py * dy > 0.99 * Math.hypot(dx, dy) * Math.hypot(px, py);
}

/** Detecta una tee de presión: extremo libre contra dos brazos colineales, en el plano cargado. */
export function clasificarTeeDibujo(
  nuevo: TuboTee,
  ramales: readonly TuboTee[],
  dentroDeCaja: (p: number[]) => boolean,
): { tee: TeeDibujo | null; ambigua: boolean } {
  if (!REDES_PRESION.has(nuevo.net) || nuevo.pts.length < 2) return { tee: null, ambigua: false };
  const candidatos = candidatosTeeDibujo(nuevo, ramales, dentroDeCaja);
  const tee = candidatos[0];
  if (!tee) return { tee: null, ambigua: false };
  const hayOtroBrazo = localesEnPunto(ramales, tee, nuevo).length > 0;
  return candidatos.length > 1 || hayOtroBrazo
    ? { tee: null, ambigua: true }
    : { tee, ambigua: false };
}

/** Los ramales de la misma red/piso que tocan el punto de la tee sin ser su par (rama/tronco):
 *  un brazo extra en el mismo punto vuelve la unión ambigua. */
function localesEnPunto(ramales: readonly TuboTee[], tee: TeeDibujo, nuevo: TuboTee): TuboTee[] {
  return ramales.filter(
    (r) =>
      r.id !== tee.rama.id &&
      r.id !== tee.tronco.id &&
      r.id !== nuevo.id &&
      r.net === nuevo.net &&
      (!r.piso || !nuevo.piso || r.piso === nuevo.piso) &&
      r.pts.some((a, i) => {
        const b = r.pts[i + 1];
        if (!b) return false;
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < TOL_TEE) return cercaTee(a, tee.punto);
        const pr = proyectarEnSegmento(tee.punto, a, b)!;
        return cercaTee(tee.punto, [pr.x, pr.y]);
      }),
  );
}

/** Todos los emparejamientos tee (rama, tronco) del trazo nuevo contra la red, EN AMBOS ÓRDENES
 *  (extremo del nuevo contra cuerpo del viejo, y extremo del viejo contra cuerpo del nuevo). */
export function candidatosTeeDibujo(
  nuevo: TuboTee,
  ramales: readonly TuboTee[],
  dentroDeCaja: (p: number[]) => boolean,
  tolPunto = 0.5,
): TeeDibujo[] {
  if (!REDES_PRESION.has(nuevo.net) || nuevo.pts.length < 2) return [];
  const tol = tolPunto;
  const cerca = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
  const candidatos: TeeDibujo[] = [];
  const examinar = (rama: TuboTee, tronco: TuboTee) => {
    if (rama.tipo === 'ramal' && tronco.tipo === 'tributario') return;
    const fin = rama.pts.length - 1;
    for (const e of [0, fin]) {
      const p = rama.pts[e],
        q = rama.pts[e === 0 ? 1 : fin - 1];
      if (cerca(p, q) || dentroDeCaja(p)) continue;
      if (cerca(p, tronco.pts[0]) || cerca(p, tronco.pts.at(-1)!)) continue;
      for (let i = 0; i < tronco.pts.length - 1; i++) {
        const a = tronco.pts[i],
          b = tronco.pts[i + 1];
        const dx = b[0] - a[0],
          dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len < tol) continue;
        const v = i > 0 && cerca(a, p) ? i : null;
        if (i + 1 < tronco.pts.length - 1 && cerca(b, p)) continue; // lo evalúa el segmento siguiente
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len);
        if (
          v === null &&
          (t <= tol / len ||
            t >= 1 - tol / len ||
            Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) >= tol)
        )
          continue;
        if (v !== null && !verticeRecto(tronco.pts, v)) continue;
        const rx = q[0] - p[0],
          ry = q[1] - p[1];
        if (Math.abs(dx * rx + dy * ry) >= 0.15 * len * Math.hypot(rx, ry)) continue;
        candidatos.push({ rama, tronco, punto: p, vertice: v, segmento: i });
      }
    }
  };
  const locales = ramales.filter(
    (r) =>
      r.id !== nuevo.id &&
      r.net === nuevo.net &&
      r.pts.length >= 2 &&
      (!r.piso || !nuevo.piso || r.piso === nuevo.piso),
  );
  for (const r of locales) {
    examinar(nuevo, r);
    examinar(r, nuevo);
  }
  return candidatos;
}

/** Dirección unitaria que sale del punto por el ramal (hacia su vértice vecino), o null si el
 *  ramal no toca el punto. Sirve para reconocer los DOS brazos colineales de una tee completa. */
function direccionRamaEnPunto(rama: TuboTee, punto: number[]): [number, number] | null {
  const idx = rama.pts.findIndex((p) => cercaTee(p, punto));
  if (idx < 0) return null;
  const vecino = rama.pts[idx === 0 ? 1 : idx - 1];
  if (!vecino) return null;
  const dx = vecino[0] - punto[0],
    dy = vecino[1] - punto[1];
  const len = Math.hypot(dx, dy);
  return len < TOL_TEE ? null : [dx / len, dy / len];
}

/** Una unión RCI (Red Contra Incendio) agrupada por punto: varios emparejamientos tee pueden
 *  caer en el MISMO punto (decisión del usuario) o en puntos distintos (uniones independientes,
 *  cada una se evalúa una sola vez al terminar el trazo). Ej: un conector entre dos ramales
 *  paralelos produce 2 uniones claras, no una ambigua. */
export interface UnionRci {
  /** Punto de la unión (px del plano), representante del grupo con TOL de dibujo. */
  punto: number[];
  /** Emparejamientos posibles (rama que aterriza, tronco a partir) en ese punto. */
  candidatos: TeeDibujo[];
  /** true = el motor la forma sin preguntar (1 emparejamiento, o los 2 colineales de una tee). */
  clara: boolean;
  /** true = unión clara de DOS ramas colineales sobre el MISMO tronco: se unen AMBAS, sin
   *  diálogo. El primer split crea el vértice del tronco; la otra rama ya llega a ese vértice. */
  unirTodas?: boolean;
}

/** Clasifica TODAS las uniones del trazo nuevo con la red rci (Red Contra Incendio), agrupando
 *  los EXTREMOS coincidentes por la tolerancia de dibujo (0,5 px) y evaluando cada unión UNA
 *  sola vez:
 *  - 1 emparejamiento y sin brazo extra → unión clara (el split se aplica solo).
 *  - 2 emparejamientos sobre el MISMO tronco con las ramas COLINEALES en el punto → tee completa:
 *    unión clara (`unirTodas`), se unen ambas sin diálogo (ped. usuario 2026-12-04: primero el
 *    codo de 2 brazos, y al dibujarse el extremo hacia el otro lado, la tee en el sentido real).
 *  - cualquier otro grupo de 2+ emparejamientos (o brazo extra) → unión ambigua: una única
 *    decisión al terminar el trazo (diálogo A/B/no conectar), sin alertas encadenadas.
 *  Ej: el tronco dibujado después y que pasa por el extremo del ramal y el ramal dibujado
 *  después y que llega al cuerpo del tronco producen la MISMA unión clara (1 símbolo). */
export function clasificarUnionesRci(
  nuevo: TuboTee,
  ramales: readonly TuboTee[],
  dentroDeCaja: (p: number[]) => boolean,
  tolPunto = 0.5,
): UnionRci[] {
  if (nuevo.net !== 'rci' || nuevo.pts.length < 2) return [];
  const candidatos = candidatosTeeDibujo(nuevo, ramales, dentroDeCaja, tolPunto);
  const grupos: UnionRci[] = [];
  for (const c of candidatos) {
    const g = grupos.find(
      (u) => Math.hypot(u.punto[0] - c.punto[0], u.punto[1] - c.punto[1]) < TOL_TEE,
    );
    if (g) g.candidatos.push(c);
    else grupos.push({ punto: [...c.punto], candidatos: [c], clara: true });
  }
  for (const g of grupos) {
    const parIds = new Set<string>();
    for (const c of g.candidatos) {
      parIds.add(c.rama.id);
      parIds.add(c.tronco.id);
    }
    // Brazo extra: un TERCER trazo tocando el punto sin ser parte de ningún emparejamiento.
    const terceros = ramales.filter(
      (r) =>
        !parIds.has(r.id) &&
        r.net === nuevo.net &&
        (!r.piso || !nuevo.piso || r.piso === nuevo.piso) &&
        r.pts.some((a, i) => {
          const b = r.pts[i + 1];
          if (!b) return false;
          const dx = b[0] - a[0],
            dy = b[1] - a[1],
            len = Math.hypot(dx, dy);
          if (len < TOL_TEE) return cercaTee(a, g.punto);
          const t = Math.max(
            0,
            Math.min(1, ((g.punto[0] - a[0]) * dx + (g.punto[1] - a[1]) * dy) / len ** 2),
          );
          return cercaTee([g.punto[0], g.punto[1]], [a[0] + t * dx, a[1] + t * dy]);
        }),
    );
    // Dos ramas colineales que llegan al MISMO punto desde lados opuestos y sobre el MISMO
    // tronco son una tee completa (no una decisión): el tronco ya quedó partido en dos piezas
    // por el primer emparejamiento y la segunda rama aterriza en ese vértice.
    const mismoTronco = g.candidatos.every((c) => c.tronco.id === g.candidatos[0].tronco.id);
    const dirs = mismoTronco ? g.candidatos.map((c) => direccionRamaEnPunto(c.rama, g.punto)) : [];
    const doblesColineales =
      g.candidatos.length === 2 &&
      dirs.length === 2 &&
      !!dirs[0] &&
      !!dirs[1] &&
      dirs[0]![0] * dirs[1]![0] + dirs[0]![1] * dirs[1]![1] < -0.9;
    g.unirTodas = doblesColineales;
    g.clara = (g.candidatos.length === 1 || doblesColineales) && terceros.length === 0;
  }
  return grupos;
}

/** Re-ancla un emparejamiento tee contra los pts VIVOS del tronco (el tronco pudo haber sido
 *  partido por un split anterior en el mismo cierre de trazo). Devuelve vértice/segmento
 *  actualizados, o null si el punto ya no cae en su cuerpo (nada que dividir). */
export function anclaTeeEnTronco(
  tronco: { pts: number[][] },
  punto: number[],
  tolPunto = TOL_TEE,
): { vertice: number | null; segmento: number } | null {
  const tol = tolPunto;
  const cerca = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
  for (let i = 0; i < tronco.pts.length - 1; i++) {
    const a = tronco.pts[i],
      b = tronco.pts[i + 1];
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < tol) continue;
    const v = i > 0 && cerca(a, punto) ? i : null;
    if (i + 1 < tronco.pts.length - 1 && cerca(b, punto)) continue; // lo evalúa el segmento siguiente
    const t = ((punto[0] - a[0]) * dx + (punto[1] - a[1]) * dy) / (len * len);
    if (
      v === null &&
      (t <= tol / len ||
        t >= 1 - tol / len ||
        Math.hypot(punto[0] - a[0] - t * dx, punto[1] - a[1] - t * dy) >= tol)
    )
      continue;
    if (v !== null && !verticeRecto(tronco.pts, v)) continue;
    return { vertice: v, segmento: i };
  }
  return null;
}

/**
 * Recorte de un trazo nuevo en su primera intersección real con otro ramal de la misma red.
 *
 * POR QUÉ: al dibujar un ramal o tributario que se pasa del punto de unión, el motor rechazaba
 * el trazo entero ("un tributario no puede cruzar un ramal") o lo dejaba atravesando el otro
 * sin dividir nada. Lo correcto es cortar el excedente justo en el cruce: el sobrante
 * desaparece y la unión en T se forma en ese punto.
 * Ej: tributario que termina 30 px después del tronco → se corta en el tronco (queda a 90°/45°)
 * y `autoSplitJunctionAndSumFlow` divide el tronco en la unión.
 */

/** Punto donde el trazo nuevo corta el cuerpo de un ramal existente. */
interface CruceRecorte {
  /** Coordenadas del corte (sobre el cuerpo del ramal existente). */
  punto: [number, number];
  /** Ramal existente que corta. */
  ramalId: string;
  /** Índice del segmento del trazo nuevo donde cae el corte (0 = primer segmento). */
  segmento: number;
}

/** Ajustes del recorte: qué ramales ignorar y las tolerancias que distinguen un cruce real del aterrizaje normal en la punta. */
interface OpcionesRecorte {
  /** Ids que no cuentan como host (el propio trazo, o el ramal del que se desvía). */
  ignorarIds?: Array<string | null | undefined>;
  piso?: string;
  /** Distancia mínima (px) desde el inicio del trazo para considerar un corte. Evita cortar el
   *  arranque del trazo, que siempre "toca" el ramal del que sale. Por defecto 2. */
  minDesdeInicio?: number;
  /** Distancia (px) bajo la cual un corte se considera el aterrizaje normal en la punta. 0.5. */
  omitirCercaDelFinal?: number;
  /** ¿El punto cae dentro del cuadro de una caja? Entrar a la misma caja no es cruzar (el motor
   *  ya lo exime en el chequeo en vivo y en el de ángulos): ahí no se recorta. */
  dentroDeCaja?: (p: [number, number]) => boolean;
}

/** Intersección con el cuerpo del anfitrión, incluidos sus vértices rectos intermedios. */
function corteCuerpo(
  a1: number[],
  a2: number[],
  ptsHost: number[][],
  segmentoHost: number,
): { x: number; y: number; t: number } | null {
  const b1 = ptsHost[segmentoHost];
  const b2 = ptsHost[segmentoHost + 1];
  const rx = a2[0] - a1[0];
  const ry = a2[1] - a1[1];
  const sx = b2[0] - b1[0];
  const sy = b2[1] - b1[1];
  const lr = Math.hypot(rx, ry);
  const ls = Math.hypot(sx, sy);
  if (lr < 1e-6 || ls < 1e-6) return null;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null; // colineal: no hay un corte único
  const t = ((b1[0] - a1[0]) * sy - (b1[1] - a1[1]) * sx) / den;
  const u = ((b1[0] - a1[0]) * ry - (b1[1] - a1[1]) * rx) / den;
  if (t < 0 || t > 1 || u < -1e-9 || u > 1 + 1e-9) return null;
  // Medio píxel de margen en extremos y esquinas. Un vértice recto sigue siendo cuerpo.
  const epsU = 0.5 / ls;
  if (u <= epsU && !verticeRecto(ptsHost, segmentoHost)) return null;
  if (u >= 1 - epsU && !verticeRecto(ptsHost, segmentoHost + 1)) return null;
  return { x: a1[0] + t * rx, y: a1[1] + t * ry, t };
}

/** Primer cruce real del trazo con otro ramal de su red, medido desde su inicio. */
export function primerCruceEstricto(
  pts: number[][],
  ramales: Array<{ id: string; net?: string; pts?: number[][]; piso?: string }>,
  net: string,
  opts: OpcionesRecorte = {},
): CruceRecorte | null {
  if (!pts || pts.length < 2) return null;
  const ignorar = new Set((opts.ignorarIds || []).filter((x): x is string => !!x));
  const minInicio = opts.minDesdeInicio ?? 2;
  const omitirFinal = opts.omitirCercaDelFinal ?? 0.5;
  const fin = pts[pts.length - 1];
  let mejor: { cruce: CruceRecorte; dist: number } | null = null;
  let acumulado = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const r of ramales) {
      if (ignorar.has(r.id) || !r.pts || r.pts.length < 2) continue;
      if (opts.piso && r.piso && r.piso !== opts.piso) continue;
      if (!sameNetGroup(String(r.net || ''), net)) continue;
      for (let j = 0; j < r.pts.length - 1; j++) {
        const hit = corteCuerpo(a, b, r.pts, j);
        if (!hit) continue;
        // La punta del trazo aterrizando sobre el host NO es un cruce: es la unión.
        if (Math.hypot(hit.x - fin[0], hit.y - fin[1]) < omitirFinal) continue;
        if (opts.dentroDeCaja && opts.dentroDeCaja([hit.x, hit.y])) continue;
        const dist = acumulado + hit.t * largo;
        if (dist < minInicio) continue;
        if (!mejor || dist < mejor.dist) {
          mejor = {
            dist,
            cruce: { punto: [hit.x, hit.y], ramalId: r.id, segmento: i },
          };
        }
      }
    }
    acumulado += largo;
  }
  return mejor?.cruce ?? null;
}

/** Resultado del recorte: los puntos finales, si se cortó algo y en qué cruce (invalido=true = el corte dejó el trazo demasiado corto para existir). */
interface ResultadoRecorte {
  /** Puntos resultantes (recortados o los originales). */
  pts: [number, number][];
  /** ¿Se cortó el excedente? */
  cortado: boolean;
  /** Cruce donde se cortó (null si no hubo). */
  cruce: CruceRecorte | null;
  /** El corte dejó menos de 2 puntos: el trazo no se puede crear. */
  invalido: boolean;
}

/** Corta el trazo en su primer cruce con otro ramal de la red y devuelve los puntos finales. */
export function recortarEnPrimerCruce(
  pts: number[][],
  ramales: Array<{ id: string; net?: string; pts?: number[][]; piso?: string }>,
  net: string,
  opts: OpcionesRecorte = {},
): ResultadoRecorte {
  const original = (pts || []).map((p) => [p[0], p[1]] as [number, number]);
  const cruce = primerCruceEstricto(pts, ramales, net, opts);
  if (!cruce) return { pts: original, cortado: false, cruce: null, invalido: false };
  const out: [number, number][] = [];
  for (let i = 0; i <= cruce.segmento; i++) out.push([pts[i][0], pts[i][1]]);
  const ultimo = out[out.length - 1];
  if (Math.hypot(ultimo[0] - cruce.punto[0], ultimo[1] - cruce.punto[1]) < 0.5) {
    out[out.length - 1] = cruce.punto;
  } else {
    out.push(cruce.punto);
  }
  if (out.length < 2) return { pts: original, cortado: false, cruce, invalido: true };
  return { pts: out, cortado: true, cruce, invalido: false };
}
