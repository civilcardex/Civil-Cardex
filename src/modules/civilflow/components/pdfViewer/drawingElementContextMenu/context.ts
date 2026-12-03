// Contexto del menú contextual del visor (click derecho sobre un elemento): estado del
// menú, motor, pisos y estilos compartidos por todas las secciones del menú.
import './contextMenu.css';
import { createContext, useContext } from 'react';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type {
  PlanoElement,
  PlanoBajante,
  PlanoRamal,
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
export type ProbedElement = PlanoElement & { tipo?: string; pts?: number[][] };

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

/** Lo que el menú contextual (y sus submenús) necesitan del raíz del visor: estado del menú,
 *  pisos/plans/materiales para sus selects, y las acciones que viven portaleadas (modal UC,
 *  inversión de dirección). */
export interface DrawingElementContextMenuContextValue {
  contextMenuState: ContextMenuState;
  /** Pantalla táctil (tablet): el menú scrollea por dentro si no cabe en pantalla. */
  tablet: boolean;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  element: PlanoElement;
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

// ── Estilos del menú (select, botones de dirección, grids de checkboxes y botones de
// acción) — look único del menú contextual.
// @deprecated (2026-11-13): el menú migró a clases en contextMenu.css (.dcm-*). Estas
// constantes quedan SOLO mientras los dos archivos en WIP del refactor RCI (ramalMenu y
// midRamalAccessorySelector) las sigan importando — al cerrar ese refactor se borran todas.
// NO uses estas constantes en archivos nuevos.

/** Select del menú contextual (clic derecho sobre un elemento): elegir material, Ø o piso sin salir del plano. Ej: cambiar el Ø en el menú del ramal. */
export const MENU_SELECT_STYLE: React.CSSProperties = {
  width: '100%',
  padding: '4px 6px',
  background: '#1e2024',
  border: '1px solid #3a494a',
  borderRadius: 3,
  color: '#e2e2e8',
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  cursor: 'pointer',
};
/** Botón de dirección de flujo (↔) de las secciones del menú: fila compacta con elipsis si el texto no cabe. */

/** Fila-botón de la sección fantasma entrepisos (XFG (fantasma entrepisos)): ancha, con separador superior. */

/** Grid de casillas del menú en 2 columnas con scroll (tope 120 px). Ej: marcar qué canales recibe el bajante (associatedChannels). */

/** Fila de casilla del menú (checkbox + etiqueta a 11 px, un paso menor que el editor lateral). Ej: 'Canal C3' en la lista de canales asociados. */

/** Grid de casillas más alto (tope 160 px) para listas largas. Ej: los aparatos de la sección del ramal (ramalMenu). */

/** Botón de acción del menú con borde punteado celeste: resalta la operación principal de la sección. Ej: conectar/desconectar en el panel de conexión del bajante. */

// ponytail: mismo estilo de fila-checkbox que tramoEditor — una sola definición.
export { CHECK_ROW_STYLE as MENU_CHECK_ROW_STYLE } from '../tramoEditor/context.ts';
/** La caja flotante del menú contextual: se posiciona donde cae el clic derecho (ancho 170-320 px) y contiene todas las secciones. */
/** Variante más ancha solo para menús de bajante/montante (más filas y selects largos). */

/** Título de sección del menú en MAYÚSCULAS (12 px, gris). Ej: 'MATERIAL' sobre el selector de material. */

/** Misma etiqueta de sección pero como fila propia con margen inferior de 4 px: la variante que usan casi todas las secciones. Ej: 'DIRECCIÓN' sobre los botones de dirección. */
export const MENU_SECTION_LABEL_ROW_STYLE: React.CSSProperties = {
  fontSize: 12,
  color: '#849495',
  fontFamily: "'Geist',monospace",
  marginBottom: 4,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
};
