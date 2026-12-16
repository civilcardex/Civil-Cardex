/** Selección de copia entre láminas: plano origen, redes y tipos ofrecidos, y qué está marcado.
 *  Ej: origen en Piso 1 con ramales af (Agua Fria) -> ofrece af (Agua Fria) con su casilla ramal. */
import { useCallback, useMemo, useState } from 'react';
import { loadFromStorage } from '../../services/storageService.ts';
import {
  alternarTipo,
  fijarSeleccionRed,
  nivelDePlano,
  otrosPlanes,
  parseSrcPlanData,
  redesDisponibles,
  tiposParaRed,
  type SrcPlanData,
} from '../../utils/copyPlan/copyPlanSelection.ts';
import type { PlanoNet } from '../../lib/PlanoEngine/PlanoState.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';

/** Tipos de elemento que la copia ofrece por red (id interno + etiqueta visible). */
export const NET_OPTIONS = [
  { id: 'ramal', label: 'Ramales' },
  { id: 'tributario', label: 'Tributarios' },
  { id: 'bajante', label: 'Bajantes' },
  { id: 'montante', label: 'Montantes' },
  { id: 'contador', label: 'Contadores' },
  { id: 'calentador', label: 'Calentadores' },
  { id: 'red_publica', label: 'Red pública' },
];

/** Entradas del hook: catálogo de planos, plano destino y redes visibles del visor. */
export interface UseCopySelectionInput {
  plans: PlanItem[];
  currentId: string | number | undefined;
  currentIdRef: React.MutableRefObject<string | number | undefined>;
  visibleNets: PlanoNet[];
}

/** Deriva opciones y selección conjunta por origen; cambiar de origen limpia la selección.
 *  Ej: marcar bajantes en san (Sanitaria) y cambiar de origen -> selección vacía, sin reutilizar marcas ajenas. */
export function useCopySelection({
  plans,
  currentId,
  currentIdRef,
  visibleNets,
}: UseCopySelectionInput) {
  const [srcPlanId, setSrcPlanId] = useState<string | null>(null);
  const [netSelections, setNetSelections] = useState<Record<string, Set<string>>>({});

  const currentNivel = useMemo(
    () => nivelDePlano(plans, currentId || currentIdRef.current),
    [plans, currentId, currentIdRef],
  );

  const otherPlans = useMemo(
    () => otrosPlanes(plans, currentId || currentIdRef.current, currentNivel),
    [plans, currentId, currentIdRef, currentNivel],
  );

  const srcPlan = useMemo(
    () => otherPlans.find((p) => String(p.id) === srcPlanId),
    [otherPlans, srcPlanId],
  );

  const srcPlanData = useMemo((): SrcPlanData | null => {
    if (!srcPlanId) return null;
    const raw = loadFromStorage(`trazos_${srcPlanId}`, null);
    if (!raw) return null;
    return parseSrcPlanData(raw);
  }, [srcPlanId]);

  const availableNets = useMemo(
    () => redesDisponibles(srcPlanData, visibleNets),
    [srcPlanData, visibleNets],
  );

  const getTiposForNet = useCallback(
    (netId: string) => tiposParaRed(srcPlanData, netId),
    [srcPlanData],
  );

  const handleNetToggle = useCallback((netId: string, tipoId: string) => {
    setNetSelections((prev) => alternarTipo(prev, netId, tipoId));
  }, []);

  const handleToggleAllForNet = useCallback(
    (netId: string, checked: boolean) => {
      const tipos = checked ? getTiposForNet(netId) : new Set<string>();
      setNetSelections((prev) => fijarSeleccionRed(prev, netId, checked, tipos));
    },
    [getTiposForNet],
  );

  // Cambiar de origen: la selección anterior era del plano previo; se descarta entera.
  const selectOriginPlan = useCallback((planId: string | null) => {
    setSrcPlanId(planId);
    setNetSelections({});
  }, []);

  const hasSelection = Object.keys(netSelections).length > 0;

  return {
    srcPlanId,
    netSelections,
    otherPlans,
    srcPlan,
    srcPlanData,
    availableNets,
    hasSelection,
    getTiposForNet,
    handleNetToggle,
    handleToggleAllForNet,
    selectOriginPlan,
  };
}
