import { useMemo } from 'react';
import type { Tramo } from '../../context/tramosReducer';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { ApsItem } from '../../context/ApparatusContext.tsx';
import { descargaDeAparato, resolverUcBase } from '../../utils/componentHelpers.tsx';
import { computeNetworkLoads, pickRootKey } from '../../utils/waterRows/loads.ts';
import { indicePorId } from '../../utils/indices';
import { buildAdjacency } from '../../utils/waterRows/connectivity.ts';

/** Grafo de conectividad de la red (af (Agua Fria)/ac (Agua Caliente)) leído de todos los planos:
 *  enlaces ramal→bajante/ramal, puentes de montantes, poda de ciclos y empalmes. La construcción
 *  del grafo es la misma que usa el snapshot de memorias (waterRows/connectivity.ts) — aquí solo
 *  se derivan la raíz de presión, los padres y el caudal probable sobre esa adyacencia. */
export function useWaterNetworkGraph({
  plans,
  tramos,
  networkType,
  ucIds,
  ucField,
  aps,
  pais,
}: {
  plans: PlanItem[];
  tramos: Tramo[];
  networkType: 'af' | 'ac';
  ucIds: string[];
  ucField: 'uc_af' | 'uc_ac';
  /** Catálogo del proyecto (ucaf/ucac editados): la MISMA base que memorias y conexiones. */
  aps: ApsItem[];
  pais?: string;
}) {
  const AP = useMemo(
    () =>
      resolverUcBase(ucIds, aps).map((a) => ({
        id: a.id,
        uc: a[ucField],
        descarga: descargaDeAparato(a.id, aps),
      })),
    [ucIds, ucField, aps],
  );

  const tramoPorClave = useMemo(() => indicePorId(tramos, (t) => t._key || t.id || null), [tramos]);
  const [conexionesDisplay, componentTotalMap, tramoParentOf, rootKey, qpropMap] = useMemo(() => {
    const { adj, otrosDisplay } = buildAdjacency(networkType, tramos, plans);

    // "Otros ramales" = TODOS los participantes del empalme menos la propia fila
    // (anfitrión + entrantes + co-salidas; el fallback geométrico aporta las uniones sin split).
    const displayMap: Record<string, string[]> = {};
    for (const [k, list] of Object.entries(otrosDisplay)) {
      const visibles = list.filter((key) => {
        const tr = tramoPorClave.get(key);
        return tr && tr.tipo !== 'tributario' && !tr.esBajante;
      });
      if (visibles.length) displayMap[k] = visibles;
    }

    const rootKey = pickRootKey(tramos, adj);
    const { componentTotalMap, tramoParentOf, qpropMap } = computeNetworkLoads(
      tramos,
      adj,
      rootKey,
      AP,
      pais,
      networkType,
    );

    return [displayMap, componentTotalMap, tramoParentOf, rootKey, qpropMap] as const;
  }, [plans, tramos, networkType, AP, tramoPorClave, pais]);

  return {
    AP,
    conexionesDisplay,
    componentTotalMap,
    tramoParentOf,
    pressureRootKey: rootKey,
    qpropMap,
  };
}
