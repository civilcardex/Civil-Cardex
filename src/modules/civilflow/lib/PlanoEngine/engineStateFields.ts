/** Campos de estado del motor (solo tipos): la clase PlanoEngine los fusiona vía
 *  `interface PlanoEngine extends EngineStateFields {}` y conserva en su cuerpo únicamente
 *  los campos con inicializador runtime (p. ej. `_needsRender = false`). Ej: `engine.ramales`
 *  se declara aquí; su valor inicial `[]` lo fija initEngineState en el constructor. */
import type {
  PlanoElement,
  PlanoRamal,
  PlanoArea,
  PlanoDimension,
  PlanoTextAnnotation,
  PlanoLevel,
  PlanoNetCounts,
  PlanoActiveRamal,
  PlanoActiveArea,
  PlanoRamalDefaults,
  PlanoGuideLine,
  MultiDragOrigData,
  Point,
  TramoType,
  SelectCallback,
  StatusCallback,
  UpdateCallback,
  DirtyCallback,
} from './PlanoState.ts';
import type { CrossFloorGhost } from '../../utils/associateBajanteAcrossFloors';
import type { ToolType } from './PlanoEngineDrawing.ts';
import type { PlanoHistory } from './PlanoHistory.ts';

/** Callback del texto libre pedido desde el canvas (coordina el modal de captura). */
export type RequestTextCallback = (x: number, y: number, cb: (text: string) => void) => void;
/** Callback del clic derecho/de contexto sobre un elemento del plano. */
export type ContextMenuCallback = (
  bajante: PlanoElement,
  x: number,
  y: number,
  isGhostClick?: boolean,
  ramalEndpoint?: { idx: number; x: number; y: number } | null,
  midRamalHit?: { segmentIdx: number; x: number; y: number } | null,
) => void;
/** Callback del modal para elegir el accesorio de una unión (tee/codo). */
export type AccesorioModalCallback = (data: {
  ramalId: string;
  angleDeg: number;
  junctionIndex: number;
  point: number[];
  net: string;
  isTee?: boolean;
}) => void;
/** Callback del diálogo de decisión única de una unión rci (Red Contra Incendio) ambigua. */
export type TeeDecisionCallback = (data: { punto: number[]; opciones: string[] }) => void;
/** Callback del modal de opciones del re-enraizamiento: devuelve la opción elegida o -1. */
export type OpcionesCallback = (title: string, msg: string, opciones: string[]) => Promise<number>;

/** Estado del motor sin valor inicial propio: lo asigna initEngineState (constructor) o los
 *  métodos delegantes. Fusionada con la clase vía declaration merging en PlanoEngine.ts. */
export interface EngineStateFields {
  cw: HTMLElement;
  pdfWrap: HTMLElement | null;
  canv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  zoom: number;
  offX: number;
  offY: number;
  lineWidthScale: number;
  dpr: number;
  tool: ToolType;
  activeNet: string;
  tipoTramo: TramoType;
  snapMode: boolean;
  gridMode: boolean;
  scaleM: number;
  definedScaleM: number;
  workVersion?: number;
  pageW: number;
  pageH: number;
  ramales: PlanoRamal[];
  dims: PlanoDimension[];
  textAnnots: PlanoTextAnnotation[];
  crossFloorGhosts: CrossFloorGhost[];
  guideLines: PlanoGuideLine[];
  areas: PlanoArea[];
  activeRamal: PlanoActiveRamal | null;
  padreTributario: string | null;
  _ventFirstSegDir?: { x: number; y: number } | null;
  activeArea: PlanoActiveArea | null;
  selId: string | null;
  selectedGhostId: string | null;
  areaDrag: { id: string; startX: number; startY: number } | null;
  areaPtDrag: { id: string; idx: number; offX: number; offY: number } | null;
  _areaClickCandidate: string | null;
  _dimPreviewPt: { x: number; y: number } | null;
  dimDrag: { id: string; startX: number; startY: number } | null;
  panning: boolean;
  panX0: number;
  panY0: number;
  mouseX: number;
  mouseY: number;
  ghostDrag: { id: string; startX: number; startY: number; baseDx: number; baseDy: number } | null;
  guideDrag: {
    id: string;
    startX: number;
    startY: number;
    origPts: [number, number][];
    endIdx?: number;
  } | null;
  lblDrag: {
    id: string;
    offX: number;
    offY: number;
    slot?: 'ini' | 'fin';
    extremo?: boolean;
  } | null;
  txtDrag: { id: string; startX: number; startY: number; origX: number; origY: number } | null;
  dimLblDrag: { id: string; offX: number; offY: number } | null;
  txtResize: {
    id: string;
    corner: 'tl' | 'tr' | 'bl' | 'br';
    anchorX: number;
    anchorY: number;
    startDist: number;
    origFontMm: number;
    origBoxWpx: number;
  } | null;
  bajDrag: { id: string; offX: number; offY: number } | null;
  canalResizeDrag: {
    id: string;
    corner: 'tl' | 'tr' | 'bl' | 'br';
    anchorLX: number;
    anchorLY: number;
    oX: number;
    oY: number;
    ang: number;
  } | null;
  ptDrag: {
    id: string;
    ptIdx: number;
    slideConstraint?: { otherId: string; segmentIdx: number };
  } | null;
  ramalDrag: {
    id: string;
    startX: number;
    startY: number;
    origPts: [number, number][];
    connBaj?: {
      id: string;
      origX: number;
      origY: number;
      origLblX: number;
      origLblY: number;
      atIdx: number;
    }[];
  } | null;
  _dimStart: Point | null;
  _guideStart: Point | null;
  _guidePts: [number, number][] | null;
  _canalStart: Point | null;
  _canalEje: { x1: number; y1: number; x2: number; y2: number } | null;
  nivelActual: PlanoLevel | null;
  nptLevels: PlanoLevel[];
  _hiddenNets: Set<string>;
  _lockedNets: Set<string>;
  activeNetworks: Set<string> | undefined;
  _touchStartHandler?: (e: TouchEvent) => void;
  _touchMoveHandler?: (e: TouchEvent) => void;
  _touchEndHandler?: (e: TouchEvent) => void;
  _loadedPlanId: string | number | null;
  planId?: string | number;
  _onDirtyCb: DirtyCallback | null;
  _lastMouseCvs: Point;
  _selPointCvs?: Point;
  _netCounts: Record<string, PlanoNetCounts>;
  MM: {
    lblName: number;
    lblInfo: number;
    lblCode: number;
    flowEmoji: number;
    coord: number;
  };
  panX: number;
  panY: number;
  _onDown: (e: MouseEvent | TouchEvent) => void;
  _onMove: (e: MouseEvent | TouchEvent) => void;
  _onUp: (e: MouseEvent | TouchEvent) => void;
  _onDblClick: (e: MouseEvent) => void;
  _onWheel: (e: WheelEvent) => void;
  _onKeyDown: (e: KeyboardEvent) => void;
  _onSelectCb: SelectCallback | null;
  _onStatusCb: StatusCallback | null;
  _onUpdateCb: UpdateCallback | null;
  _onRequestTextCb: RequestTextCallback | null;
  _onContextMenuCb: ContextMenuCallback | null;
  _onDeleteCb: ((ids: string[]) => void) | null;
  _onActiveNetChangeCb: ((net: string) => void) | null;
  _onAlertCb: ((title: string, msg: string) => void) | null;
  _onAccesorioModalCb: AccesorioModalCallback | null;
  _dirty: boolean;
  /** Input congelado (cambio de piso en vuelo): mousedown no dibuja ni arrastra. */
  _frozen: boolean;
  /** Acceso de solo lectura (H-03): teclas y clics de edición se ignoran. */
  _soloLectura?: boolean;
  _lastRightClickTime: number;
  _ramalDefaults: PlanoRamalDefaults | null;
  _history: PlanoHistory;
  _isGhostSel: boolean;
  _lblDragIsParent?: boolean;
  _debugSel?: { x: number; y: number; notes: string[]; final: string | null } | null;
  _yeeFlashKey: string | null;
  multiSel: string[];
  multiDrag: { startX: number; startY: number; origData: MultiDragOrigData } | null;
  marqueeRect: { x1: number; y1: number; x2: number; y2: number } | null;
  // Setters onX registrados en el prototipo por engineCallbacks.registrarCallbacks.
  onSelect(cb: SelectCallback): void;
  onStatus(cb: StatusCallback): void;
  onRequestText(cb: RequestTextCallback): void;
  onContextMenu(cb: ContextMenuCallback): void;
  onUpdate(cb: UpdateCallback): void;
  onDirty(cb: DirtyCallback): void;
  onDelete(cb: (ids: string[]) => void): void;
  onActiveNetChange(cb: (net: string) => void): void;
  onAlert(cb: (title: string, msg: string) => void): void;
  onAccesorioModal(cb: AccesorioModalCallback): void;
  onTeeDecision(cb: TeeDecisionCallback): void;
  onOpciones(cb: OpcionesCallback): void;
  // Grupo coords+viewport+historial registrado en el prototipo por engineLifecycle.
  setPageSize(w: number, h: number): void;
  resizeCanvas(w: number, h: number): void;
  toCvs(px: number, py: number): Point;
  toPlane(cx: number, cy: number): Point;
  pxToM(px: number): number;
  mm2cvs(mm: number): number;
  cmToPlanePx(cm: number): number;
  cmToCanvasPx(cm: number): number;
  realMmToCanvasPx(realRadiusMm: number): number;
  snapAngle(x0: number, y0: number, x1: number, y1: number, net?: string, tipo?: string): Point;
  snapToExisting(
    x: number,
    y: number,
    net?: string,
    tipo?: string,
    permitirBajantesLlenos?: boolean,
  ): Point | null;
  _snapToSegment(x: number, y: number, pts: number[][], threshold?: number): Point | null;
  snapPreviewToPadre(x: number, y: number): Point | null;
  _wrapTouch(fn: (e: TouchEvent) => void): (e: TouchEvent) => void;
  _getPos(e: MouseEvent | TouchEvent): Point;
  _cachedRect(): DOMRect;
  _midpoint(pts: number[][]): [number, number];
  _calcPolyArea(pts: number[][]): number;
  reEncuadrarContenido(): void;
  fitPage(): void;
  ensureCanvasSize(): void;
  watchContainerSize(): void;
  stopWatchingContainerSize(): void;
  scheduleRender(): void;
  zoomStep(factor: number): void;
  undoLast(): void;
  redoLast(): void;
  pauseHistory(): void;
  resumeHistory(): void;
  iniciarGrupoHistorial(): void;
  cerrarGrupoHistorial(cancelado?: boolean): void;
  clearAll(): void;
}
