/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { usePlans } from '../context/PlansContext.tsx';

/** Mantiene el plano elegido y la vista previa aunque lleguen otros planos en segundo plano. */
export function useWorkAreaPlanSelection(plans: ReturnType<typeof usePlans>['plans']) {
  const [planDrag, setPlanDrag] = useState<boolean>(false);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || null,
    [plans, selectedPlanId],
  );
  const [selectedPlanUrl, setSelectedPlanUrl] = useState<string | null>(null);
  const pendingPlanos = useMemo(() => plans.filter((p) => p.status === 'pending'), [plans]);
  const confirmedPlanos = useMemo(() => plans.filter((p) => p.status === 'confirmed'), [plans]);

  useEffect(() => {
    if (selectedPlan) {
      const pdfFile =
        selectedPlan.file.type === 'application/pdf'
          ? selectedPlan.file
          : new File([selectedPlan.file], selectedPlan.file.name, { type: 'application/pdf' });
      const url = URL.createObjectURL(pdfFile);
      setSelectedPlanUrl(url);
      return () => {
        URL.revokeObjectURL(url);
        setSelectedPlanUrl(null);
      };
    } else {
      setSelectedPlanUrl(null);
    }
  }, [selectedPlan]);

  // Ítem 9/10: al crecer `plans` por la precarga silenciosa en paralelo (ProfilePage/PlansContext
  // publican PDFs conforme llegan), NO re-seleccionar el último plan — eso descartaba el plano que
  // el usuario acababa de abrir y forzaba una reinicialización del visor. Solo se auto-selecciona
  // cuando la selección actual no existe (o nunca hubo): en ese caso se toma el primero disponible.
  // Un plan agregado manualmente (addPlans) no cambia la selección a menos que no haya ninguna.
  useEffect(() => {
    const len = plans.length;
    if (len === 0) {
      setSelectedPlanId(null);
    } else if (!plans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(plans[0].id);
    }
    // Deliberadamente depende de plans.length y selectedPlanId: cuando la precarga agrega planes,
    // length cambia pero selectedPlanId ya apunta a uno válido → no se toca. Solo se re-sincroniza
    // si la selección quedó inválida.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans.length, selectedPlanId]);

  const fileRef = useRef<HTMLInputElement>(null);

  return {
    planDrag,
    setPlanDrag,
    selectedPlanId,
    setSelectedPlanId,
    selectedPlan,
    selectedPlanUrl,
    pendingPlanos,
    confirmedPlanos,
    fileRef,
  };
}
