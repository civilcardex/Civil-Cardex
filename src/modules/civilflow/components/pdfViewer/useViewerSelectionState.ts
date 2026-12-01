/** Sincroniza la selección del plano con los controles del visor: diámetro de la red activa,
 *  pendiente mostrada, repintado y lista de elementos. La pendiente del ramal seleccionado NO
 *  cambia el valor por defecto de los ramales nuevos. Ej: seleccionar uno al 3 % muestra 3 %. */
import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { ElementItem } from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { ProbedElement } from './tramoEditor/context.ts';
import { DEFAULT_PENDIENTE_PCT } from '../../constants';

interface ViewerSelectionStateParams {
  engineRef: RefObject<PlanoEngine | null>;
  activeNet: string;
  selElement: ProbedElement | null;
  /** Pendiente por defecto para ramales nuevos, por red (no se escribe desde la selección). */
  pendSel: Record<string, number>;
  setDiamSel: Dispatch<SetStateAction<Record<string, string>>>;
  setPendInput: Dispatch<SetStateAction<string>>;
  setDrawnElements: Dispatch<SetStateAction<ElementItem[]>>;
}

/** Mantiene los tres efectos en el orden del orquestador: controles → render → listado. */
export function useViewerSelectionState({
  engineRef,
  activeNet,
  selElement,
  pendSel,
  setDiamSel,
  setPendInput,
  setDrawnElements,
}: ViewerSelectionStateParams): void {
  const prevSelId = useRef(selElement?.id);
  const prevActiveNetForDiam = useRef(activeNet);
  useEffect(() => {
    if (selElement?.id === prevSelId.current && activeNet === prevActiveNetForDiam.current) return;
    prevSelId.current = selElement?.id;
    prevActiveNetForDiam.current = activeNet;
    if (engineRef.current && selElement && selElement.net === activeNet) {
      const diametro = selElement.diametro;
      if (diametro) setDiamSel((prev) => ({ ...prev, [activeNet]: diametro }));
      const pendiente = selElement.pendiente;
      if (pendiente !== undefined) {
        // Solo el INPUT de display: pendSel conserva el default de ramales nuevos (2 % en
        // san/ll), para que un ramal viejo al 3 % no contamine los siguientes.
        setPendInput(pendiente > 0 ? String(pendiente) : '');
      }
    } else if (!selElement) {
      setDiamSel((prev) => (prev[activeNet] ? { ...prev, [activeNet]: '' } : prev));
      // Espejo del default real usado al crear el ramal (setRamalDefaults / syncEngine).
      const fallback =
        activeNet === 'san' || activeNet === 'll' ? DEFAULT_PENDIENTE_PCT : undefined;
      const p = pendSel[activeNet] !== undefined ? pendSel[activeNet] : fallback;
      setPendInput(p !== undefined && p > 0 ? String(p) : '');
    }
  }, [activeNet, engineRef, pendSel, selElement, setDiamSel, setPendInput]);

  const prevSelIdForRender = useRef(selElement?.id);
  useEffect(() => {
    if (selElement?.id === prevSelIdForRender.current) return;
    prevSelIdForRender.current = selElement?.id;
    engineRef.current?.scheduleRender();
  }, [engineRef, selElement?.id]);

  const prevSelForDrawn = useRef(selElement);
  const prevActiveForDrawn = useRef(activeNet);
  useEffect(() => {
    if (selElement === prevSelForDrawn.current && activeNet === prevActiveForDrawn.current) return;
    prevSelForDrawn.current = selElement;
    prevActiveForDrawn.current = activeNet;
    if (engineRef.current) setDrawnElements(engineRef.current.getElementsByNet(activeNet));
  }, [activeNet, engineRef, selElement, setDrawnElements]);
}
