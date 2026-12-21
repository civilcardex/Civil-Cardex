// Hop distance (BFS) from every resolved RCI (Red Contra Incendio) node key to the
// floor derivation node, used to tell which end of a manual connector is downstream.
// Extracted from connectedRows.ts (stage 9.x) with no behavior change.
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { ConectorResuelto } from './connectorWalk.ts';

/** Computes minimum graph hops from each node key to `letraDeriv` across tramos, ramales
 *  and manual connectors. Unreachable keys are omitted.
 *  Ej: A->B->D con `letraDeriv='D'` -> `{ D: 0, B: 1, A: 2 }`. */
export function calcularDistanciasADerivacion(
  letraDeriv: string,
  tramosRows: readonly TuberiaRow[],
  ramalesRows: readonly TuberiaRow[],
  conectores: readonly ConectorResuelto[],
): Map<string, number> {
  const adyDeriv = new Map<string, string[]>();
  const enlazarDeriv = (x: string, y: string): void => {
    if (!x || !y || x === y) return;
    (adyDeriv.get(x) || adyDeriv.set(x, []).get(x)!).push(y);
    (adyDeriv.get(y) || adyDeriv.set(y, []).get(y)!).push(x);
  };
  for (const r of tramosRows) enlazarDeriv(String(r.de || ''), String(r.a || ''));
  for (const r of ramalesRows) enlazarDeriv(String(r.nudoEntrada || ''), String(r.con || ''));
  for (const x of conectores) enlazarDeriv(x.de, x.a);
  const distDeriv = new Map<string, number>([[letraDeriv, 0]]);
  const colaDeriv = [letraDeriv];
  while (colaDeriv.length) {
    const cur = colaDeriv.shift()!;
    for (const nb of adyDeriv.get(cur) || []) {
      if (!distDeriv.has(nb)) {
        distDeriv.set(nb, distDeriv.get(cur)! + 1);
        colaDeriv.push(nb);
      }
    }
  }
  return distDeriv;
}
