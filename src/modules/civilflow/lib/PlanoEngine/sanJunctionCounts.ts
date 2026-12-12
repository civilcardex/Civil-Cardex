import type { SanJunctionCtx } from './sanJunctionGeometry.ts';
import type { SanJunctionResult } from './sanJunctionDetect.ts';

/** Regla del usuario (definición fija): Yee doble SOLO cuando las DOS derivaciones caen en el MISMO punto (4 direcciones = 2 laterales en un glifo); dos uniones separadas —aunque pegadas— son SIEMPRE yees simples.
 * La bandera [P,P] persistida preserva la identidad a través del render y un lateral tapiado mantiene la doble viva. Ej: yeeCounts["RS1"] = {simple: 2, doble: 1}.
 */
export function contarYeesYTees(
  ctx: SanJunctionCtx,
  junction: SanJunctionResult,
): {
  yeeCounts: Record<string, { simple: number; doble: number }>;
  teeCounts: Record<string, number>;
} {
  const yeeCounts: Record<string, { simple: number; doble: number }> = {};
  for (let i = 0; i < junction.junctionPositions.length; i++) {
    const id = junction.junctionRamalIds[i];
    if (!yeeCounts[id]) yeeCounts[id] = { simple: 0, doble: 0 };
    const P = junction.junctionPositions[i];
    const pt = [P.x, P.y];
    const pair = ctx.pairOf(pt);
    const branches = ctx.dirsAt(pt) - 2;
    const isDoble =
      !!pair &&
      (branches >= 2 ||
        ctx.taponAnchoredAt(pt) ||
        ctx.taponAnchoredAt(pair.a) ||
        ctx.taponAnchoredAt(pair.b));
    if (isDoble) yeeCounts[id].doble += 1;
    else yeeCounts[id].simple += 1;
  }
  const teeCounts: Record<string, number> = {};
  for (const id of junction.teeRamalIds) {
    if (!teeCounts[id]) teeCounts[id] = 0;
    teeCounts[id]++;
  }
  return { yeeCounts, teeCounts };
}
