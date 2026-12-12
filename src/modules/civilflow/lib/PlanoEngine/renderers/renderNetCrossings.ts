import { NETS } from '../PlanoState.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { celdasDeSegmento } from './frameIndex.ts';

/** Cruces entre redes distintas: un arco diminuto en la tubería que "salta" sobre la otra (que se re-traza recta e intacta por el mismo tramo, sin importar el ángulo). */

const NET_ORDER: Record<string, number> = {};
NETS.forEach((n, i) => {
  NET_ORDER[n.id] = i;
});

interface Hit {
  x: number;
  y: number;
}

/** Punto de cruce entre los segmentos A→B y C→D, o `null`. Solo cruce real: un acierto a ≤3% de cualquier extremo (EPS=0.03 de la longitud) es un vértice coincidente, no un cruce — sin salto dibujado. Ej: dos tuberías en X cruzándose al centro → el punto del cruce; extremo contra cuerpo → `null`. */
function segCrossing(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): Hit | null {
  const r1x = bx - ax,
    r1y = by - ay;
  const r2x = dx - cx,
    r2y = dy - cy;
  const denom = r1x * r2y - r1y * r2x;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((cx - ax) * r2y - (cy - ay) * r2x) / denom;
  const u = ((cx - ax) * r1y - (cy - ay) * r1x) / denom;
  const EPS = 0.03;
  if (t <= EPS || t >= 1 - EPS || u <= EPS || u >= 1 - EPS) return null;
  return { x: ax + t * r1x, y: ay + t * r1y };
}

/** Par de segmentos que comparten al menos una celda de 32 px: único par que puede cruzarse. */
interface ParSegmentos {
  i: number;
  j: number;
  a: number;
  b: number;
}

interface CachePares {
  rev: number;
  /** Nivel del dibujo: los puntos de bajante desplazados dependen de él y `syncEngine` cambia
   *  `nivelActual` sin avanzar la revisión. */
  lvl: string;
  ramales: PlanoRamal[];
  pares: ParSegmentos[];
  /** Cruces ya resueltos para esta revisión (el pase corre en cada fotograma; la cámara no los
   *  cambia). No mutar: es la misma lista que devuelven las llamadas siguientes. */
  cruces?: CruceRed[];
}

/** Pares candidatos por MOTOR y revisión: el barrido de todos los pares O(R²·Sa·Sb) se hacía
 *  en CADA fotograma; la geometría sólo cambia cuando sube `_revFrame` (markDirty/invalidar). */
const cachePares = new WeakMap<object, CachePares>();

const revDe = (engine: IPlanoEngineCore) =>
  (engine as IPlanoEngineCore & { _revFrame?: number })._revFrame ?? -1;

/** Ramales que el pase de cruces dibuja: mismas condiciones que el barrido original. */
function ramalesVisibles(engine: IPlanoEngineCore): PlanoRamal[] {
  return engine.ramales.filter(
    (r) =>
      (r.tipo === 'ramal' || r.tipo === 'tributario') &&
      r.pts &&
      r.pts.length >= 2 &&
      !engine._hiddenNets.has(r.net),
  );
}

/** Pares de segmentos que comparten celda, ordenados como el barrido ingenuo (i, j, a, b).
 *  Un cruce real está en la intersección de ambos segmentos, así que ambos visitan esa celda:
 *  filtrar por celda no pierde ningún cruce. Se cachea hasta la próxima revisión. */
function paresCandidatos(engine: IPlanoEngineCore): CachePares {
  const rev = revDe(engine);
  const lvl = engine.nivelActual?.label ?? '';
  const previo = cachePares.get(engine as object);
  if (previo && previo.rev === rev && previo.lvl === lvl) return previo;

  const ramales = ramalesVisibles(engine);
  const pares: ParSegmentos[] = [];
  if (ramales.length >= 2) {
    const celdas = new Map<string, { i: number; a: number }[]>();
    for (let i = 0; i < ramales.length; i++) {
      const pts = ramales[i].pts;
      for (let a = 0; a < pts.length - 1; a++) {
        celdasDeSegmento(pts[a][0], pts[a][1], pts[a + 1][0], pts[a + 1][1], (cx, cy) => {
          const k = `${cx},${cy}`;
          const lista = celdas.get(k);
          if (lista) lista.push({ i, a });
          else celdas.set(k, [{ i, a }]);
        });
      }
    }
    const vistos = new Set<string>();
    for (const lista of celdas.values()) {
      for (let m = 0; m < lista.length; m++) {
        for (let n = m + 1; n < lista.length; n++) {
          const p = lista[m];
          const q = lista[n];
          if (p.i === q.i) continue; // un ramal no cruza consigo mismo
          const i = Math.min(p.i, q.i);
          const j = Math.max(p.i, q.i);
          const a = p.i < q.i ? p.a : q.a;
          const b = p.i < q.i ? q.a : p.a;
          const k = `${i}:${a}:${j}:${b}`;
          if (vistos.has(k)) continue;
          vistos.add(k);
          pares.push({ i, j, a, b });
        }
      }
    }
    // Mismo orden que el doble barrido: el primero que encuentra un cruce gana el `seen`.
    pares.sort((x, y) => x.i - y.i || x.j - y.j || x.a - y.a || x.b - y.b);
  }
  const cache: CachePares = { rev, lvl, ramales, pares };
  cachePares.set(engine as object, cache);
  return cache;
}

/** Un cruce entre dos redes distintas, con los segmentos que se cruzaron. */
export interface CruceRed {
  x: number;
  y: number;
  ra: PlanoRamal;
  rb: PlanoRamal;
  a: number;
  b: number;
}

/** Cruces detectados, en el MISMO orden que el barrido ingenuo de todos los pares de ramales
 *  (misma deduplicación por punto y mismo filtro de cercanía a bajantes). La lista se cachea
 *  por revisión: pintar de nuevo el mismo plano no repite el cálculo. No mutar el resultado. */
export function crucesEntreRedes(engine: IPlanoEngineCore): CruceRed[] {
  const cache = paresCandidatos(engine);
  if (cache.cruces) return cache.cruces;
  const { ramales, pares } = cache;
  if (ramales.length < 2) {
    cache.cruces = [];
    return cache.cruces;
  }

  const seen = new Set<string>();

  // Saltar el render de saltos cerca de posiciones de bajante (reales + fantasmas entre pisos)
  const bajantePts: [number, number][] = [];
  for (const b of engine.bajantes) {
    if (engine._hiddenNets.has(b.net)) continue;
    const lvl = engine.nivelActual?.label ?? '';
    const disp = b.desplazamientos?.[lvl];
    const bx = b.x + (disp?.dx || 0);
    const by = b.y + (disp?.dy || 0);
    bajantePts.push([bx, by]);
  }
  for (const g of engine.crossFloorGhosts) {
    if (engine._hiddenNets.has(g.net)) continue;
    bajantePts.push([g.x, g.y]);
  }
  const nearBajante = (x: number, y: number) =>
    bajantePts.some(([bx, by]) => Math.hypot(bx - x, by - y) < 10);

  const out: CruceRed[] = [];
  for (const par of pares) {
    const ra = ramales[par.i];
    const rb = ramales[par.j];
    if (ra.net === rb.net) continue;
    const hit = segCrossing(
      ra.pts[par.a][0],
      ra.pts[par.a][1],
      ra.pts[par.a + 1][0],
      ra.pts[par.a + 1][1],
      rb.pts[par.b][0],
      rb.pts[par.b][1],
      rb.pts[par.b + 1][0],
      rb.pts[par.b + 1][1],
    );
    if (!hit) continue;

    const key = `${hit.x.toFixed(1)},${hit.y.toFixed(1)}`;
    if (seen.has(key)) continue;
    if (nearBajante(hit.x, hit.y)) continue;
    seen.add(key);
    out.push({ x: hit.x, y: hit.y, ra, rb, a: par.a, b: par.b });
  }
  cache.cruces = out;
  return out;
}

/** Corte-y-salto donde dos ramales de redes DISTINTAS se cruzan sin conectarse (sistemas de fluidos distintos jamás comparten unión): borra una cápsula corta de la línea que salta y la redibuja como arco, re-trazando la otra red recta e intacta. Pase aditivo después de renderRamales. */
export function renderNetCrossings(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  const cruces = crucesEntreRedes(engine);
  if (cruces.length === 0) return;

  const gapR = engine.realMmToCanvasPx(7);

  for (const cruce of cruces) {
    const { ra, rb, a, b } = cruce;

    // Determinista: la red que aparece más tarde en NETS salta sobre la anterior.
    const raIsJumper = (NET_ORDER[ra.net] ?? 99) > (NET_ORDER[rb.net] ?? 99);
    const jumper = raIsJumper ? ra : rb;
    const other = raIsJumper ? rb : ra;
    const jSeg: [number[], number[]] = raIsJumper
      ? [ra.pts[a], ra.pts[a + 1]]
      : [rb.pts[b], rb.pts[b + 1]];
    const oSeg: [number[], number[]] = raIsJumper
      ? [rb.pts[b], rb.pts[b + 1]]
      : [ra.pts[a], ra.pts[a + 1]];

    const jumperNet = NETS.find((n) => n.id === jumper.net);
    const otherNet = NETS.find((n) => n.id === other.net);
    const jCol = jumperNet ? jumperNet.col : '#e2e2e8';
    const oCol = otherNet ? otherNet.col : '#e2e2e8';

    const c = engine.toCvs(cruce.x, cruce.y);
    const p1 = engine.toCvs(jSeg[0][0], jSeg[0][1]);
    const p2 = engine.toCvs(jSeg[1][0], jSeg[1][1]);
    const jDx = p2.x - p1.x,
      jDy = p2.y - p1.y;
    const jLen = Math.hypot(jDx, jDy);
    if (jLen < 1) continue;
    const jux = jDx / jLen,
      juy = jDy / jLen;
    const jperpx = -juy,
      jperpy = jux;
    const r = Math.min(gapR, jLen * 0.4);

    const q1 = engine.toCvs(oSeg[0][0], oSeg[0][1]);
    const q2 = engine.toCvs(oSeg[1][0], oSeg[1][1]);
    const oDx = q2.x - q1.x,
      oDy = q2.y - q1.y;
    const oLen = Math.hypot(oDx, oDy);
    if (oLen < 1) continue;
    const oux = oDx / oLen,
      ouy = oDy / oLen;
    const oR = Math.min(gapR * 1.4, oLen * 0.4);

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = 3 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(c.x - jux * r, c.y - juy * r);
    ctx.lineTo(c.x + jux * r, c.y + juy * r);
    ctx.stroke();
    ctx.restore();

    // Re-trazar la red que pasa recta por el mismo tramo para que el borrado de arriba nunca
    // deje una muesca visible, sea cual sea el ángulo en que se cruzan las dos líneas.
    ctx.save();
    ctx.strokeStyle = oCol;
    ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x - oux * oR, c.y - ouy * oR);
    ctx.lineTo(c.x + oux * oR, c.y + ouy * oR);
    ctx.stroke();
    ctx.restore();

    // El pequeño salto de la red que salta sobre el cruce.
    ctx.save();
    ctx.strokeStyle = jCol;
    ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.lineCap = 'round';
    const bumpAngle = Math.atan2(jperpy, jperpx);
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, bumpAngle - Math.PI / 2, bumpAngle + Math.PI / 2);
    ctx.stroke();
    ctx.restore();
  }
}
