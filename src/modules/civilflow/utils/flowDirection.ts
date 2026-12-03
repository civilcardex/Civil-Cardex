import type { PlanoRamal } from '../lib/PlanoEngine/PlanoState.ts';

/** Ramal que muestra el total UC (Unidades de Consumo) en un split af (Agua Fria)/ac (Agua Caliente)/gas (Gas) (el que discrepa en flujo).
 *  @param jc - punto de unión.
 *  @param existing - ramal pre-división.
 *  @param downstream - ramal autocreado que continúa.
 *  @param incoming - ramal que aterrizó en el cuerpo.
 *  @param tol - tolerancia en px (default 2.0).
 *  @returns id del ramal que muestra el total. */
export function resolveJunctionEntrant(
  jc: number[],
  existing: { id: string; pts?: number[][]; _tribReversed?: boolean },
  downstream: { id: string; pts?: number[][]; _tribReversed?: boolean },
  incoming: { id: string; pts?: number[][]; _tribReversed?: boolean } | undefined,
  tol = 2.0,
): string {
  if (!existing.pts || existing.pts.length < 2) return existing.id;
  if (!downstream.pts || downstream.pts.length < 2) return existing.id;
  if (!incoming || !incoming.pts || incoming.pts.length < 2) return existing.id;
  const flowsOutOfJc = (ram: { pts: number[][]; _tribReversed?: boolean }) => {
    const origin = ram._tribReversed ? ram.pts[ram.pts.length - 1] : ram.pts[0];
    return Math.hypot(origin[0] - jc[0], origin[1] - jc[1]) < tol;
  };
  const candidates = [
    { id: existing.id, pts: existing.pts, _tribReversed: existing._tribReversed },
    { id: downstream.id, pts: downstream.pts, _tribReversed: downstream._tribReversed },
    { id: incoming.id, pts: incoming.pts, _tribReversed: incoming._tribReversed },
  ];
  const flags = candidates.map(flowsOutOfJc);
  const outCount = flags.filter(Boolean).length;
  if (outCount === 1) return candidates[flags.indexOf(true)].id;
  if (outCount === 2) return candidates[flags.indexOf(false)].id;
  return existing.id;
}

/** Clasificador de contacto COMPARTIDO (H ponytail 2026-12-01): para cada ramal de la red,
 *  cómo toca al punto — atOrigin/atDest sobre sus extremos de flujo (según _tribReversed (flag de flujo invertido en tributario)),
 *  y bodyTouch en el cuerpo. Ej: ramal cuyo origen cae en pt → `{ touching: true, atOrigin: true, atDest: false, bodyTouch: false }`. */
function clasificarContacto(
  ramales: Pick<PlanoRamal, 'net' | 'pts' | '_tribReversed'>[],
  net: string,
  pt: number[],
  tol: number,
): Array<{ touching: boolean; atOrigin: boolean; atDest: boolean; bodyTouch: boolean }> {
  const out: Array<{ touching: boolean; atOrigin: boolean; atDest: boolean; bodyTouch: boolean }> =
    [];
  for (const r of ramales) {
    if (r.net !== net || !r.pts || r.pts.length < 2) continue;
    const p0 = r.pts[0];
    const p1 = r.pts[r.pts.length - 1];
    const originPt = r._tribReversed ? p1 : p0;
    const destPt = r._tribReversed ? p0 : p1;
    const atOrigin = Math.hypot(originPt[0] - pt[0], originPt[1] - pt[1]) < tol;
    const atDest = Math.hypot(destPt[0] - pt[0], destPt[1] - pt[1]) < tol;
    let bodyTouch = false;
    if (!atOrigin && !atDest) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, ay] = r.pts[i];
        const [bx, by] = r.pts[i + 1];
        const dx = bx - ax;
        const dy = by - ay;
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 0.0001) continue;
        const t = ((pt[0] - ax) * dx + (pt[1] - ay) * dy) / lenSq;
        if (t < 0 || t > 1) continue;
        const px = ax + t * dx;
        const py = ay + t * dy;
        if (Math.hypot(pt[0] - px, pt[1] - py) < tol) {
          bodyTouch = true;
          break;
        }
      }
    }
    if (!atOrigin && !atDest && !bodyTouch) continue;
    out.push({ touching: true, atOrigin, atDest, bodyTouch });
  }
  return out;
}

/** ¿La unión tiene al menos una SALIDA de flujo? (clasificador compartido, menos de 2
 *  contactos = la regla aún no aplica). */
function junctionFlows(
  ramales: Pick<PlanoRamal, 'net' | 'pts' | '_tribReversed'>[],
  net: string,
  pt: number[],
  tol: number,
): { hasOutgoing: boolean; hasIncoming: boolean; touching: number } {
  const contactos = clasificarContacto(ramales, net, pt, tol);
  const touching = contactos.length;
  if (touching < 2) return { hasOutgoing: true, hasIncoming: true, touching };
  return {
    hasOutgoing: contactos.some((c) => c.atOrigin || c.bodyTouch),
    hasIncoming: contactos.some((c) => c.atDest || c.bodyTouch),
    touching,
  };
}

/** Ramales vecinos DIRECTOS de uno dado: misma red y con un extremo tocando un extremo del ramal.
 *  @param ramales todos los ramales del plano.
 *  @param ramal el ramal cuyo vecindario se busca.
 *  @param tol tolerancia de contacto en px.
 *  @returns los ramales que comparten extremo con él (sin contarlo). */
export function directNeighborRamales(
  ramales: Pick<PlanoRamal, 'id' | 'net' | 'pts'>[],
  ramal: Pick<PlanoRamal, 'id' | 'net' | 'pts'>,
  tol = 0.5,
): Pick<PlanoRamal, 'id' | 'net' | 'pts'>[] {
  if (!ramal.pts || ramal.pts.length < 2) return [];
  const a0 = ramal.pts[0];
  const a1 = ramal.pts[ramal.pts.length - 1];
  const touch = (ep: number[]) =>
    Math.hypot(a0[0] - ep[0], a0[1] - ep[1]) < tol ||
    Math.hypot(a1[0] - ep[0], a1[1] - ep[1]) < tol;
  return ramales.filter(
    (r) =>
      r.id !== ramal.id &&
      r.net === ramal.net &&
      r.pts &&
      r.pts.length >= 2 &&
      (touch(r.pts[0]) || touch(r.pts[r.pts.length - 1])),
  );
}

/**
 * ¿La unión tiene al menos una pierna SALIENTE (flujo que sale del punto)?
 * Un ramal cuyo origen de flujo (o cuyo cuerpo que pasa de largo) cae en `pt` cuenta como salida.
 * Ej: T con 3 ramales y 2 destinos de flujo en `pt` → `true` (queda 1 salida).
 * @param ramales - Ramales de la misma red.
 * @param net - Código de red ('af', 'ac', 'gas'...).
 * @param pt - Punto de la unión (px del lienzo).
 * @param tol - Tolerancia de contacto en px (default 0.5).
 * @returns `true` si hay salida o si tocan menos de 2 ramales (la regla aún no aplica).
 */
export function junctionHasOutgoingFlow(
  ramales: Pick<PlanoRamal, 'net' | 'pts' | '_tribReversed'>[],
  net: string,
  pt: number[],
  tol = 0.5,
): boolean {
  return junctionFlows(ramales, net, pt, tol).hasOutgoing;
}

/**
 * ¿La unión tiene al menos una pierna ENTRANTE (flujo que llega al punto)?
 * Espejo de `junctionHasOutgoingFlow`: cuenta destinos de flujo o cuerpos que atraviesan `pt`.
 * Ej: 2 ramales que nacen en `pt` (sin entrada ni cuerpo continuo) → `false`.
 * @param ramales - Ramales de la misma red.
 * @param net - Código de red ('af', 'ac', 'gas'...).
 * @param pt - Punto de la unión (px del lienzo).
 * @param tol - Tolerancia de contacto en px (default 0.5).
 * @returns `true` si hay entrada o si tocan menos de 2 ramales (la regla aún no aplica).
 */
export function junctionHasIncomingFlow(
  ramales: Pick<PlanoRamal, 'net' | 'pts' | '_tribReversed'>[],
  net: string,
  pt: number[],
  tol = 0.5,
): boolean {
  return junctionFlows(ramales, net, pt, tol).hasIncoming;
}

/**
 * Valida la dirección de flujo en una unión de af (Agua Fria)/ac (Agua Caliente)/gas (Gas) con
 * posible tributario: si hay tributario, pasa con exactamente 1 entrada o cuando existe al menos
 * una salida real (`junctionHasOutgoingFlow`); con `< 2` ramales tocando `pt` devuelve `true`.
 * Ej: 2 entradas + 0 salidas con tributario → `false`; 2 entradas + 1 salida → `true`.
 * @param ramales - Ramales de la misma red.
 * @param net - Código de red.
 * @param pt - Punto de la unión (px del lienzo).
 * @param tol - Tolerancia de contacto en px (default 0.5).
 * @returns `true` si la unión respeta la dirección de flujo (o no aplica).
 */
export function junctionRespectsTributarioDirection(
  ramales: Pick<PlanoRamal, 'net' | 'pts' | '_tribReversed' | 'tipo'>[],
  net: string,
  pt: number[],
  tol = 0.5,
): boolean {
  let touching = 0;
  let hasTributario = false;
  let entradas = 0;
  for (const r of ramales) {
    if (r.net !== net || !r.pts || r.pts.length < 2) continue;
    const p0 = r.pts[0];
    const p1 = r.pts[r.pts.length - 1];
    const originPt = r._tribReversed ? p1 : p0;
    const destPt = r._tribReversed ? p0 : p1;
    const atOrigin = Math.hypot(originPt[0] - pt[0], originPt[1] - pt[1]) < tol;
    const atDest = Math.hypot(destPt[0] - pt[0], destPt[1] - pt[1]) < tol;
    if (!atOrigin && !atDest) continue;
    touching++;
    if (r.tipo === 'tributario') hasTributario = true;
    if (atDest && !atOrigin) entradas++;
  }
  if (touching < 2) return true;
  if (!hasTributario) return junctionHasOutgoingFlow(ramales, net, pt, tol);
  // 'entradas === 1' era más estricto que el mensaje de la alerta ("al menos un ramal
  // saliendo") y daba falso positivo con salida real + 2 entradas. La salida manda.
  if (entradas === 1) return true;
  return junctionHasOutgoingFlow(ramales, net, pt, tol);
}
