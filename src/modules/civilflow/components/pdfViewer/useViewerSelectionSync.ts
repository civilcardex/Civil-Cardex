/** Sincronía de la selección del visor: nivel del piso cargado, limpieza al cambiar de red
 *  (una selección de otra red nunca se auto-selecciona en la nueva), edición del elemento
 *  seleccionado, accesorio elegido en su modal y paneles derivados de la selección.
 *  Ej: cambiar de af (Agua Fría) a san (Sanitaria) con un ramal de af seleccionado → la
 *  selección se limpia una sola vez y el sidebar queda sin elemento. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { ProbedElement } from './tramoEditor/context.ts';
import type { TeeDecisionState } from './useViewerDialogs.ts';
import { applyAccesorioPlacement } from './fittingPlacement.ts';
import { emitAparatosClear } from '../../utils/fixtureEvents.ts';

interface UseViewerSelectionSyncParams {
  engineRef: MutableRefObject<PlanoEngine | null>;
  loadingPlanRef: MutableRefObject<boolean>;
  activeNet: string;
  currentId: number | undefined;
  planos: PlanItem[];
  selectedNivel: number | null;
  setSelectedNivel: Dispatch<SetStateAction<number | null>>;
  selElement: ProbedElement | null;
  setSelElement: Dispatch<SetStateAction<ProbedElement | null>>;
  rejillasActive: boolean;
  onAlertHandler: (title: string, msg: string) => void;
  tool: string;
  drawCanvasRef: RefObject<HTMLCanvasElement | null>;
  setTeeDecision: Dispatch<SetStateAction<TeeDecisionState>>;
}

export function useViewerSelectionSync({
  engineRef,
  loadingPlanRef,
  activeNet,
  currentId,
  planos,
  selectedNivel,
  setSelectedNivel,
  selElement,
  setSelElement,
  rejillasActive,
  onAlertHandler,
  tool,
  drawCanvasRef,
  setTeeDecision,
}: UseViewerSelectionSyncParams) {
  const syncedNivelForIdRef = useRef<string | number | null>(null);
  useEffect(() => {
    if (currentId == null) return;
    if (syncedNivelForIdRef.current === currentId) return;
    syncedNivelForIdRef.current = currentId;
    const pl = planos.find((p) => p.id === currentId);
    if (pl && (pl.nivel ?? null) !== (selectedNivel ?? null)) {
      setSelectedNivel(pl.nivel ?? null);
    }
  }, [currentId, planos, selectedNivel, setSelectedNivel]);

  const prevActiveNetForSel = useRef(activeNet);
  useEffect(() => {
    if (activeNet === prevActiveNetForSel.current) return;
    prevActiveNetForSel.current = activeNet;
    if (engineRef.current && !loadingPlanRef.current) {
      // Al cambiar de red, una selección de OTRA red se limpia — nunca se auto-selecciona un
      // elemento de la red nueva (antes se precargaba el ÚLTIMO ramal de la red, que en AF era
      // el tramo auto-creado por el split de la tee: el sidebar mostraba ese ramal "seleccionado"
      // sin que el usuario tocara nada, y volvía a aparecer tras deseleccionar).
      const eng = engineRef.current;
      const sel = eng.getSelected() as { net?: string } | null;
      if (sel && sel.net !== activeNet) {
        eng.selId = null;
        eng._emitSelect(null);
        eng.scheduleRender();
      }
    }
  }, [activeNet, engineRef, loadingPlanRef]);

  const handleUpdateSel = useCallback(
    (field: string, value: unknown) => {
      if (!engineRef.current || !selElement) return;
      const fields = { [field]: value };
      engineRef.current.updateSelected(fields);
      setSelElement({ ...selElement, [field]: fields[field] });
      engineRef.current.render();
    },
    [engineRef, selElement, setSelElement],
  );

  // Handler de la selección en el modal de accesorios — actualiza el accesorio del ramal en el
  // motor + hidroData
  const onAccesorioSelected = useCallback(
    (ramalId: string, point: number[], _net: string, accId: string) => {
      const eng = engineRef.current;
      if (!eng) return;
      const updated = applyAccesorioPlacement(eng, ramalId, point, accId, onAlertHandler);
      if (updated && typeof window !== 'undefined') {
        // Refrescar la barra lateral
        emitAparatosClear();
        setSelElement({ ...updated } as never);
      }
    },
    [onAlertHandler, engineRef, setSelElement],
  );

  // Decisión ÚNICA de la unión rci (Red Contra Incendio) ambigua: resolverTeeRci aplica la
  // elección en el motor (parte el tronco elegido o deja sin conectar) y cierra el diálogo.
  const onTeeRciElegir = useCallback(
    (indice: number) => {
      engineRef.current?.resolverTeeRci(indice);
      setTeeDecision((prev) => ({ ...prev, isOpen: false }));
    },
    [engineRef, setTeeDecision],
  );

  // COTA seleccionada (orig. usuario): sin paneles — la cota no tiene datos hidráulicos
  // ni aparatos; se ocultan TramoEditor y AparatosPanel.
  const esCotaSel = (() => {
    const sel = selElement as { id?: string; tipo?: string } | null;
    return !!sel && !sel.tipo && String(sel.id ?? '').startsWith('D');
  })();
  // Área de sector del módulo Rejillas (NTC 3631): rejillas activa + área dibujada con la
  // pestaña Gas — habilita aparatos de gasodomésticos en el panel derecho.
  const esAreaRejillas =
    !!selElement &&
    rejillasActive &&
    !!selElement.id?.startsWith('AR') &&
    (selElement as { net?: string }).net === 'gas';
  const rightSidebarOpacity = useMemo(
    () => ({
      opacity: !selElement ? 0.35 : 1,
      pointerEvents: !selElement ? ('none' as const) : ('auto' as const),
      transition: 'opacity 0.2s',
    }),
    [selElement],
  );

  useEffect(() => {
    const c = drawCanvasRef.current;
    if (c) c.style.cursor = tool === 'pan' ? 'grab' : tool === 'sel' ? 'default' : 'crosshair';
  }, [tool, drawCanvasRef]);

  return {
    handleUpdateSel,
    onAccesorioSelected,
    onTeeRciElegir,
    esCotaSel,
    esAreaRejillas,
    rightSidebarOpacity,
  };
}
