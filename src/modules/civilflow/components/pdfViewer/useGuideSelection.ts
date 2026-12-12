/** Sincroniza la guía seleccionada con los controles del visor: la guía no cambia la red activa y seleccionarla no saca del modo guía. Ej: al dejar la guía para editar un ramal deben verse las opciones del ramal. */
import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { ProbedElement } from './tramoEditor/context.ts';
import type { useSessionVisorPrefs } from './useSessionViewerPrefs.ts';

interface GuideSelectionParams {
  selElement: ProbedElement | null;
  tool: ReturnType<typeof useSessionVisorPrefs>['tool'];
  setTool: ReturnType<typeof useSessionVisorPrefs>['setTool'];
  setActiveNet: Dispatch<SetStateAction<string>>;
  engineRef: RefObject<PlanoEngine | null>;
}

export function useGuideSelection({
  selElement,
  tool,
  setTool,
  setActiveNet,
  engineRef,
}: GuideSelectionParams): void {
  useEffect(() => {
    /* Las GUÍAS son anotaciones neutrales (ped. usuario): seleccionarlas NO cambia la red
     * activa — su menú resuelve la red en vivo según lo que cruzan (effectiveNet). Sin esto,
     * una guía dibujada con af activa mandaba el selector a af en cada selección.
     * Estructural: es guía si su id vive en engine.guideLines (no sniffing del prefijo del id). */
    const esGuia =
      !!selElement && !!engineRef.current?.guideLines.some((g) => g.id === selElement.id);
    if (selElement?.net && !esGuia) setActiveNet(selElement.net);
    if (selElement?.id) {
      // Seleccionar la propia línea guía (para su menú contextual de rotar/crear-ramal) no debe
      // sacar al usuario del modo guía — de lo contrario la barra lateral bloqueada reaparece en
      // cuanto interactúa con algo mientras la herramienta está activa.
      if (
        engineRef.current &&
        engineRef.current.tool !== 'sel' &&
        engineRef.current.tool !== 'guide'
      )
        engineRef.current.setTool('sel');
      if (tool !== 'sel' && tool !== 'guide') setTool('sel');
    }
    // setActiveNet es el setState del hook (identidad estable).
  }, [selElement, tool, setTool, setActiveNet, engineRef]);
}
