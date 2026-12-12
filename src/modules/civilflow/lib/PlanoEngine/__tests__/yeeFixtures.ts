import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { deleteSelected } from '../deleteSelected.ts';
import { ramalConPendiente as R } from './ramalFixtures.ts';
import { junctionEngine } from './sanJunctionFixtures.ts';

export function makeEngine(ramales: PlanoRamal[]) {
  const engine = junctionEngine(ramales, 5);
  engine.deleteSelected = function (ids, opts) {
    deleteSelected(engine, ids, opts);
  };
  return engine;
}

/** Crea una yee doble con dos tributarios a 45° en el mismo punto. Por ejemplo, al borrar uno queda un tapón en la unión. */
export function yeeSetup() {
  const tronco = R({
    id: 'RS1',
    label: 'RS1',
    pts: [
      [0, 0],
      [50, 0],
      [100, 0],
    ],
  });
  const lat1 = R({
    id: 'T1RS1',
    tipo: 'tributario',
    pts: [
      [35.9, -14.1],
      [50, 0],
    ],
  });
  const lat2 = R({
    id: 'T2RS1',
    tipo: 'tributario',
    pts: [
      [64.1, -14.1],
      [50, 0],
    ],
  });
  for (const r of [tronco, lat1, lat2])
    r.yeeDobleAt = [
      [50, 0],
      [50, 0],
    ];
  return { tronco, lat1, lat2 };
}
export const taponCount = (eng: IPlanoEngineCore) =>
  eng.ramales.reduce((n, r) => {
    let k = (r.accesorioInicio === 'tapon' ? 1 : 0) + (r.accesorioFin === 'tapon' ? 1 : 0);
    if (r.accMed) k += Object.values(r.accMed).filter((v) => v === 'tapon').length;
    return n + k;
  }, 0);
