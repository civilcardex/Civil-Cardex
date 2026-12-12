// Contexto del menú contextual del visor (click derecho sobre un elemento): estado del
// menú, motor, pisos y estilos compartidos por todas las secciones del menú.
import './contextMenu.css';
import { createContext, useContext } from 'react';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type {
  PlanoElement,
  PlanoBajante,
  PlanoRamal,
  TipoNodoPuntual,
} from '../../../lib/PlanoEngine/PlanoState.ts';
import type { Piso } from '../../../lib/shared/projectTypes.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import type { MaterialItem } from '../../../context/ProjectContext.tsx';
import type { UcMoveModalState } from '../UcMoveModal.tsx';

/**
 * Sonda estructural de la unión PlanoElement: permite al código inspeccionar `tipo`/`pts`
 * (presentes en algunos tipos de elemento y ausentes en otros) igual que hace el dispatch
 * en tiempo de ejecución del engine, sin tener que estrechar el tipo con los guards
 * exportados en cada punto de acceso.
 */
export type ProbedElement = PlanoElement & {
  tipo?: TipoNodoPuntual | 'ramal' | 'tributario';
  pts?: number[][];
};

/** Qué se pinchó con clic derecho: el elemento, dónde abrir el menú y el contexto del golpe
 *  (fantasma entrepisos, un extremo del ramal o el cuerpo a mitad de segmento). */
export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  element: PlanoElement;
  opener?: HTMLButtonElement;
  /** El clic fue sobre la PROYECCIÓN fantasma de un bajante de otro piso (XFG). */
  isGhostClick?: boolean;
  /** El clic fue sobre un EXTREMO del ramal (p. ej. para conectar/desconectar). */
  ramalEndpoint?: { idx: number; x: number; y: number } | null;
  /** El clic fue sobre el CUERPO del ramal (p. ej. accesorio a mitad de tramo). */
  midRamalHit?: { segmentIdx: number; x: number; y: number } | null;
}

/** Bajantes de un piso vecino (candidatos para la herencia entrepisos): su plano, su npt
 *  (nivel de piso topografico — decide si hereda hacia abajo o arriba) y si es el piso actual. */
export interface LowerFloorRamales {
  planId: string | number;
  planName: string;
  npt: number | string;
  bajantes: PlanoBajante[];
  isCurrent: boolean;
}

export interface SharedMenuProps {
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  selectedNivel: number | null;
  pisos: Piso[];
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  lowerFloorsRamales: LowerFloorRamales[];
  upperFloorGroup: LowerFloorRamales | null;
  planosCtx: { plans: PlanItem[] };
  mats: Record<string, MaterialItem[]>;
  activeNet: string;
  setDiamSel: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  /** El motor es el canal COMPARTIDO con el lienzo: cada sección del menú escribe con los mismos
   *  métodos que usa el canvas (updateElementById para mutar, triggerAlert para avisar) — nunca
   *  sobre copias locales. El espejo tablas↔dibujo lo añade el selector de diámetro vía
   *  writeBajantePropToDrawing: elegir Ø100 en el menú desplaza también la fila de la tabla. */
  triggerConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string,
  ) => void;
}

/** Lo que el menú contextual (y sus submenús) necesitan del raíz del visor: estado del menú,
 *  pisos/plans/materiales para sus selects, y las acciones que viven portaleadas (modal UC,
 *  inversión de dirección). */
export interface DrawingElementContextMenuContextValue extends SharedMenuProps {
  contextMenuState: ContextMenuState;
  /** Pantalla táctil (tablet): el menú scrollea por dentro si no cabe en pantalla. */
  tablet: boolean;
  element: PlanoElement;
  /** Abre el modal "Cambio de dirección de flujo" y CIERRA el menú contextual (el modal vive
   *  portaleado a body, fuera del menú — el plano queda visible y el modal movible). */
  openUcMove: (state: UcMoveModalState) => void;
  /** Doble inversión de dirección con posible traslado de UC (Unidades de Consumo) — vive en el raíz porque el modal puede confirmarse con el menú ya cerrado. */
  doInvert: (ramal: PlanoRamal, targetId: string | null) => void;
  /** Lee las UC (Unidades de Consumo) asignadas de un ramal (para decidir si el modal de reasignación es necesario). */
  readUcInfo: (ramal: PlanoRamal) => { planId: string | number | null; total: number };
}

const DrawingElementContextMenuCtx = createContext<DrawingElementContextMenuContextValue | null>(
  null,
);

/** Hook de acceso al menú contextual; lanza si se usa fuera del provider (error de ensamblaje, no silencio). */
export function useDrawingElementContextMenu(): DrawingElementContextMenuContextValue {
  const ctx = useContext(DrawingElementContextMenuCtx);
  if (!ctx)
    throw new Error(
      'useDrawingElementContextMenu must be used within DrawingElementContextMenuProvider',
    );
  return ctx;
}

export { DrawingElementContextMenuCtx };
