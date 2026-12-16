import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { distToPolyline, proyectarEnSegmento } from '../shared/geometry';

// El diámetro se guarda como el valor completo del dropdown, p.ej. `1-1/2" — 42.7 mm` (ver el
// selector "Diámetro de ramal" en DrawingElementContextMenu.tsx, que a su vez tiene que
// hacer `.split(' — ')[0]` antes de mostrarlo). Pasar esa cadena completa a diamPulgFromLabel
// dispara su propio manejo de em-dash, que lee la cifra en *mm* después del guion como si
// fueran pulgadas (42.7 en vez de 1.5) — comparar dos números así de inflados y esencialmente
// aleatorios hacía que la elección del "diámetro padre mayor" se viera arbitraria/mal.
/** Parte en pulgadas de una etiqueta de diámetro completa: `1-1/2" — 42.7 mm` → `1-1/2"`. Comparar la etiqueta completa confundía los mm con pulgadas. */
export function inchPartOfDiametro(d: string): string {
  const q = d.indexOf('"');
  return q > 0 ? d.slice(0, q) : d;
}

/** El mayor de dos diámetros comparados por sus pulgadas reales, para elegir
 *  el tubo más ancho sin que los mm de la etiqueta lo confundan.
 *  Ej: maxDiametroLabel('2"', '3"') → '3"'. */
export function maxDiametroLabel(a: string, b: string): string {
  const va = diamPulgFromLabel(inchPartOfDiametro(a || ''));
  const vb = diamPulgFromLabel(inchPartOfDiametro(b || ''));
  if (!va) return b || a;
  if (!vb) return a || b;
  return vb > va ? b : a;
}

/** Diámetro que debe quedar en un bajante/montante al conectársele ramales: el
 *  más ancho, nunca baja, porque el hueco debe igualar al tubo más grueso que llega.
 *  Ej: bajante 2" que recibe uno de 3" → '3"'.
 *  @returns nuevo dNominal o null. */
export function bumpBajanteToMaxRamal(
  ramales: Array<{ id: string; diametro?: string }>,
  recibeDeIds: string[] | undefined,
  curDNominal: string,
): string | null {
  let maxRam = '';
  for (const rid of recibeDeIds || []) {
    const rr = ramales.find((x) => x.id === rid);
    if (rr?.diametro) maxRam = maxDiametroLabel(maxRam, rr.diametro);
  }
  if (maxRam && diamPulgFromLabel(maxRam) > diamPulgFromLabel(curDNominal || '')) return maxRam;
  return null;
}

/** Al cambiar el diámetro de UN ramal, acomoda el bajante al nuevo máximo de sus conectados: sigue al máximo anterior o sube si el nuevo lo supera, y conserva un ancho mayor puesto a mano.
 *  Ej: otros en 2", cambio 3"→4" y bajante en 3" → '4"'.
 *  @returns nuevo dNominal o null. */
export function followBajanteToMaxRamal(
  ramales: Array<{ id: string; diametro?: string }>,
  recibeDeIds: string[] | undefined,
  curDNominal: string,
  changedId: string,
  oldLabel: string,
  newLabel: string,
): string | null {
  let maxOthers = '';
  for (const rid of recibeDeIds || []) {
    if (rid === changedId) continue;
    const rr = ramales.find((x) => x.id === rid);
    if (rr?.diametro) maxOthers = maxDiametroLabel(maxOthers, rr.diametro);
  }
  const newMax = maxDiametroLabel(maxOthers, newLabel);
  const oldMax = maxDiametroLabel(maxOthers, oldLabel);
  const curIn = diamPulgFromLabel(curDNominal || '');
  const newIn = diamPulgFromLabel(newMax);
  const oldIn = diamPulgFromLabel(oldMax);
  if (!newIn) return null;
  if (curIn === oldIn) return newIn === curIn ? null : newMax;
  if (newIn > curIn) return newMax;
  return null;
}

// Ítems 5+6: el ramal receptor toma el MAYOR diámetro de los ramales que llegan a él, y cada
// cambio de diámetro re-dispara el cálculo aguas abajo (suba o baje). Única fuente de la
// regla — la llaman updateElementById (menú, panel, aparatos), finishRamal (creación ya lo
// hace en su herencia) y el path tabla→dibujo. Mutación directa sin snapshots por nodo: el
// caller emite UN snapshot para toda la operación.
/** Extremo de descarga según flujo, para calcular receptores desde el sitio correcto: en san (Sanitaria), ll (Lluvias) y vent (Ventilacion) con _tribReversed (flag de flujo invertido en tributario) manda el primer punto; si no, el último.
 *  Ej: tributario invertido [[0,0],[10,0]] → [0,0]. */
export function ramalDischargeEnd(r: {
  net?: string;
  pts?: number[][];
  _tribReversed?: boolean;
}): number[] | null {
  if (!r.pts || r.pts.length < 2) return null;
  if ((r.net === 'san' || r.net === 'll' || r.net === 'vent') && r._tribReversed) return r.pts[0];
  return r.pts[r.pts.length - 1];
}

/** Avisa si el ramal sigue aguas abajo del punto consultado (tolerancia 2.0
 *  por defecto), para no marcar como receptor un tramo que entrega justo ahí.
 *  Ej: punto sobre una línea de 20 a 5 del inicio → true. */
export function ramalContinuesPast(
  r: {
    net?: string;
    pts?: number[][];
    _tribReversed?: boolean;
  },
  q: number[],
  tol = 2.0,
): boolean {
  if (!r.pts || r.pts.length < 2) return false;
  const reversed = (r.net === 'san' || r.net === 'll' || r.net === 'vent') && r._tribReversed;
  const seq = reversed ? r.pts.toReversed() : r.pts;
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < seq.length - 1; i++) {
    const l = Math.hypot(seq[i + 1][0] - seq[i][0], seq[i + 1][1] - seq[i][1]);
    segLens.push(l);
    total += l;
  }
  if (total < 1e-9) return false;
  let sMax = -Infinity;
  let acc = 0;
  for (let i = 0; i < seq.length - 1; i++) {
    const pr = proyectarEnSegmento(q, seq[i], seq[i + 1]);
    if (pr && pr.dist < tol) sMax = Math.max(sMax, acc + pr.t * segLens[i]);
    acc += segLens[i];
  }
  return sMax >= 0 && total - sMax > tol;
}
/** Recalcula receptores como el mayor de sus alimentadores actuales, hasta punto fijo.
 *  Ej: un colector que recibe ramales de 3" y 2" sube a 3"; si su receptor entra en cadena,
 *  el siguiente también se revisa (hasta 20 pasadas o estabilidad). */
export function recomputeDownstreamDiameters(
  ramales: Array<{
    id: string;
    net: string;
    pts?: number[][];
    diametro?: string;
    mergesFrom?: string[];
    _tribReversed?: boolean;
  }>,
  _changedId: string,
): void {
  const TOL = 2.0;
  const byId = new Map(ramales.map((r) => [r.id, r]));
  // Pares hermanos de un mismo split: no son alimentador/receptor entre sí.
  const mergeSiblingPairs = new Set<string>();
  for (const r of ramales) {
    if (r.mergesFrom) mergeSiblingPairs.add(r.mergesFrom.toSorted().join('|'));
  }
  const dischargeEnd = (r: (typeof ramales)[number]): number[] | null => ramalDischargeEnd(r);
  // ¿R continúa aguas abajo del punto Q (en su dirección de flujo)? Sin esto, un tributario
  // que descarga justo en el extremo FINAL de un tramo lo marcaría como receptor y el tramo
  // aguas arriba subiría de diámetro con un caudal que en realidad sigue por otro lado.
  const continuesPast = (r: (typeof ramales)[number], q: number[]): boolean =>
    ramalContinuesPast(r, q, TOL);
  // Alimentadores geométricos de R: ramales cuya descarga toca el cuerpo de R en un punto
  // desde el cual R TODAVÍA continúa aguas abajo (redes de recolección san/ll/vent — en
  // presión manda mergesFrom + guards de nodo).
  const geometricFeedersOf = (r: (typeof ramales)[number]): Array<(typeof ramales)[number]> => {
    if (r.net !== 'san' && r.net !== 'll' && r.net !== 'vent') return [];
    if (!r.pts || r.pts.length < 2) return [];
    const out: Array<(typeof ramales)[number]> = [];
    for (const f of ramales) {
      if (f.id === r.id || f.net !== r.net) continue;
      if (!f.diametro) continue;
      if (mergeSiblingPairs.has([f.id, r.id].sort().join('|'))) continue;
      const end = dischargeEnd(f);
      if (!end) continue;
      if (distToPolyline(end, r.pts) < TOL && continuesPast(r, end)) out.push(f);
    }
    return out;
  };
  for (let pass = 0; pass < 20; pass++) {
    let touched = false;
    for (const r of ramales) {
      if (!r.pts || r.pts.length < 2) continue;
      let want = '';
      if (r.mergesFrom) {
        for (const pid of r.mergesFrom) {
          const p = byId.get(pid);
          if (p?.diametro) want = maxDiametroLabel(want, p.diametro);
        }
      } else {
        for (const f of geometricFeedersOf(r)) want = maxDiametroLabel(want, f.diametro || '');
      }
      if (want && want !== (r.diametro || '')) {
        r.diametro = want;
        touched = true;
      }
    }
    if (!touched) break;
  }
}
