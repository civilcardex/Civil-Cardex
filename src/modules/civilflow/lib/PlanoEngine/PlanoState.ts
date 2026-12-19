import type { CrossFloorGhost } from '../shared/crossFloorGhostTypes.ts';
export type { LabelBoxCorners, CrossFloorGhost } from '../shared/crossFloorGhostTypes.ts';

export type { TipoNodoPuntual } from './nodeTypes.ts';

// Catálogo de redes + numeración: extraídos a planoNets/planoNumbering (desmonotilización).
// Re-exportados AQUÍ para que los ~60 consumidores y tests de PlanoState no cambien.
export {
  NETS,
  checkActiveNet,
  ensureActiveNet,
  initNetCounts,
  allocNetNumber,
  netsSnapLinked,
} from './planoNets.ts';
export type { PlanoNet, PlanoNetCounts } from './planoNets.ts';
export {
  uniqRamalId,
  allocTributaryNumber,
  nextFreeRamalId,
  relabelTribChain,
  rootTributarioLabel,
} from './planoNumbering.ts';

import type {
  PlanoArea,
  PlanoDimension,
  PlanoTextAnnotation,
  PlanoGuideLine,
  PlanoLevel,
  PlanoActiveArea,
} from './drawingGeometryTypes.ts';
export type {
  PlanoArea,
  PlanoDimension,
  PlanoTextAnnotation,
  PlanoGuideLine,
  PlanoLevel,
  PlanoActiveArea,
  Point,
} from './drawingGeometryTypes.ts';
import type {
  PlanoRamal,
  PlanoActiveRamal,
  PlanoRamalDefaults,
  TeeRciPendiente,
} from './ramalTypes.ts';
export type {
  PlanoRamal,
  PlanoActiveRamal,
  PlanoRamalDefaults,
  TeeRciCandidato,
  TeeRciPendiente,
} from './ramalTypes.ts';
import type { PlanoBajante } from './bajanteTypes.ts';
export type {
  PlanoNodoBase,
  BajanteVertical,
  MontantePlano,
  CajaRegistro,
  GabineteRci,
  CanalLluvias,
  BombaCaja,
  ContadorEquipo,
  CalentadorEquipo,
  RedPublicaEquipo,
  PlanoBajante,
} from './bajanteTypes.ts';

export function isRamal(el: PlanoElement | null): el is PlanoRamal {
  return el != null && 'pts' in el;
}
export function isTextAnnotation(el: PlanoElement | null): el is PlanoTextAnnotation {
  return el != null && '_box' in el;
}
export function isDimension(el: PlanoElement | null): el is PlanoDimension {
  return el != null && 'L' in el;
}
export function isArea(el: PlanoElement | null): el is PlanoArea {
  return el != null && '_polyBox' in el;
}

/** Todos los tipos de elemento que el motor puede dibujar y seleccionar. */
export type PlanoElement =
  PlanoRamal | PlanoBajante | PlanoArea | PlanoTextAnnotation | PlanoDimension | PlanoGuideLine;

/** Foto de la posición original de cada elemento de un arrastre en grupo: sin ella, mover un
 *  conjunto a la vez deformaría las tuberías. Ej: se guardan los puntos de cada ramal al empezar
 *  el arrastre y se comparan en cada movimiento para saber cuánto se han desplazado. */
export type MultiDragOrigData = Record<
  string,
  {
    type: 'ramal' | 'bajante' | 'text' | 'guide' | 'area' | 'dim';
    origPts?: number[][];
    origLabelX?: number;
    origLabelY?: number;
    origLabelAngle?: number;
    origX?: number;
    origY?: number;
  }
>;

/** Todo lo que el motor de dibujo sabe de un momento a otro: qué hay en el plano (ramales,
 *  bajantes, áreas...), cómo se ve (zoom, escala scaleM (escala metros por pixel), red activa) y
 *  qué gesto está en curso (arrastre, cota a medias...). Es la "foto" que leen los handlers. */
export interface IPlanoEngineCore {
  /** Silencia el historial para que muchos cambios seguidos cuenten como UN solo Ctrl+Z. */
  pauseHistory?: () => void;
  /** Vuelve a activar el historial tras pausarlo (debe llamarse junto a pauseHistory). */
  resumeHistory?: () => void;
  dims: PlanoDimension[];
  textAnnots: PlanoTextAnnotation[];
  areas: PlanoArea[];
  ramales: PlanoRamal[];
  bajantes: PlanoBajante[];
  crossFloorGhosts: CrossFloorGhost[];
  guideLines: PlanoGuideLine[];
  _guideStart: { x: number; y: number } | null;
  // Ítem 2 (guías multisegmento): vértices acumulados de la guía en construcción (el último
  // coincide con _guideStart). Se commitea a guideLines con doble-click/Esc/cambio de
  // herramienta; null cuando no hay trazo en curso.
  _guidePts: [number, number][] | null;
  activeRamal: PlanoActiveRamal | null;
  activeArea: PlanoActiveArea | null;
  selId: string | null;
  selectedGhostId: string | null;
  _isGhostSel: boolean;
  // Traza DEV del flujo de selección (handleSelectDown/selectAt) — imprime _onDownHandler.
  _debugSel?: { x: number; y: number; notes: string[]; final: string | null } | null;
  _yeeFlashKey: string | null;
  /** Unión rci (Red Contra Incendio) ambigua pendiente de la decisión del usuario: el punto se
   *  resalta en el plano (renderJunctions) hasta que resolverTeeRci la resuelva o la cancele. */
  _teeRciPendiente: TeeRciPendiente | null;
  _hiddenNets: Set<string>;
  _lockedNets: Set<string>;
  activeNetworks: Set<string> | undefined;
  activeNet: string;
  mouseX: number;
  mouseY: number;
  /** Último clic/toque sobre el lienzo (coords internas del motor): con él el botón
   *  «Opciones» de las tablets reproduce el clic derecho en ese mismo punto. */
  _lastDown?: { x: number; y: number } | null;
  zoom: number;
  offX: number;
  offY: number;
  /** Factor multiplicador del grosor de TODAS las líneas del dibujo (slider de la barra de
   *  redes; 1 = grosor base, persistido por plano en cf_planos.line_width). */
  lineWidthScale: number;
  snapMode: boolean;
  gridMode: boolean;
  tool: string;
  tipoTramo: string;
  scaleM: number;
  definedScaleM: number;
  /** Distancia máxima muro–rociador (m) que el visor pasa al motor por piso.
   *  Ej.: 1,7 m activa el chequeo; null indica que falta S (separación entre rociadores). */
  dmuroRci?: number | null;
  /** Separación S (m) del piso activo: con L forma el radio de los círculos guía de cobertura
   *  sqrt((S/2)²+(L/2)²). null = sin S (no se pintan y el aviso de muro queda pendiente). */
  sRci?: number | null;
  /** Separación L (m) del piso activo para el radio de cobertura; null = se usa S. */
  lRci?: number | null;
  canv: HTMLCanvasElement;
  cw: HTMLElement;
  dpr: number;
  pageW: number;
  pageH: number;
  panX: number;
  panY: number;
  panX0: number;
  panY0: number;
  panning: boolean;
  padreTributario: string | null;
  nivelActual: PlanoLevel | null;
  // Transitorio: se fija justo después de que el primer punto de un ramal de ventilación nuevo se
  // pega a un vértice de sanitaria (unión de codo reventilado) — fuerza la dirección del PRIMER
  // segmento a coincidir con la dirección local del ramal sanitario en ese punto, en vez del snap
  // genérico de 45°. Se limpia una vez colocado ese primer segmento.
  _ventFirstSegDir?: { x: number; y: number } | null;
  _dimStart: { x: number; y: number } | null;
  // Estado de la primera esquina para la herramienta de arrastre de rectángulo del canal — mismo
  // patrón de "clic-mueve-clic" (rubber-band) que _dimStart/_guideStart.
  _canalStart: { x: number; y: number } | null;
  // Eje fijado del canal (fase de ancho, 3er clic): p1→p2 es el eje ya confirmado con el
  // 2º clic — para TODA orientación (horizontal/vertical incluidas, orig. usuario); el 3er
  // clic define el ancho por distancia perpendicular. Se limpia al cambiar de herramienta
  // o con Escape, igual que _canalStart.
  _canalEje: { x1: number; y1: number; x2: number; y2: number } | null;
  // Estado transitorio de cada arrastre (se fija en handleMouseDown, se consume en
  // handleDragUp/handleDragMove; siempre vuelve a null al terminar el arrastre).
  _bajDragBackupXY?: { x: number; y: number; labelX?: number; labelY?: number } | null;
  _bajDragBackupPts?: Record<string, number[][]> | null;
  _lblDragIsParent?: boolean;
  _dragBackupPts?: number[][] | null;
  /** accMed capturado al iniciar el arrastre de un vértice con accesorio: el MOVE reordena
   *  el vértice (remap de claves accMed${k} por índice) y este backup restaura si el UP
   *  rechaza (S de rociadores). Fuente ESTABLE del remap en cada frame. */
  _dragBackupAccMed?: Record<string, string> | null;
  _dragLinkedBackupPts?: Record<string, number[][]> | null;
  _netCounts: Record<string, import('./planoNets.ts').PlanoNetCounts>;
  _ramalDefaults: PlanoRamalDefaults | null;
  _dirty: boolean;
  /** Input congelado (cambio de piso en vuelo): mousedown no dibuja ni arrastra. */
  _frozen?: boolean;
  /** Acceso de solo lectura (H-03): el motor solo permite mirar (paneo); teclas y clics de
   *  edición se ignoran aunque alguna herramienta de dibujo quedara activa. */
  _soloLectura?: boolean;
  _onRequestTextCb: ((x: number, y: number, cb: (text: string) => void) => void) | null;
  _loadedPlanId: string | number | null;
  planId?: string | number;
  _onDirtyCb: (() => void) | null;
  _lastMouseCvs: { x: number; y: number };
  // Punto (en coords de canvas) donde el usuario hizo clic para seleccionar el ramal actual —
  // usado por el atajo Suprimir para recortar el extremo CERCA DEL CLIC DE SELECCIÓN, no el que
  // queda cerca del cursor al momento de pulsar la tecla (que puede estar en otro lado del plano).
  _selPointCvs?: { x: number; y: number };
  _snapToSegment(
    x: number,
    y: number,
    pts: number[][],
    threshold?: number,
  ): { x: number; y: number } | null;
  nptLevels: PlanoLevel[];
  ghostDrag: { id: string; startX: number; startY: number; baseDx: number; baseDy: number } | null;
  lblDrag: {
    id: string;
    offX: number;
    offY: number;
    slot?: 'ini' | 'fin';
    /** true = etiqueta de EXTREMO (Inicio/Fin dibujada en la punta del ramal), no sifón. */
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
  // Redimensionado del rectángulo de un canal por sus manijas de esquina — la esquina
  // opuesta queda fija en el MARCO LOCAL del inicio del gesto (anchorLX/LY + origen oX/oY y
  // ángulo ang en radianes): así el resize funciona también en diagonal. Las dims se
  // recalculan en vivo desde el cursor y normalizarCanal re-ancla si el marco se invierte.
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
    accMedSlide?: { ax: number; ay: number; bx: number; by: number };
    /** Holgura del agarre (m): el clic cerca del vértice no lo hace saltar al cursor. */
    offX?: number;
    offY?: number;
    linkedPts?: { id: string; ptIdx: number }[];
  } | null;
  areaDrag: { id: string; startX: number; startY: number } | null;
  /** PUNTO 5: arrastre de un VÉRTICE del área seleccionada (redimensionar por esquinas). */
  areaPtDrag: { id: string; idx: number; offX: number; offY: number } | null;
  /** PUNTO (orig. usuario): área candidata al presionar dentro de ella — si hay arrastre
   *  se convierte en marquee; si no lo hay (click simple) se selecciona. */
  _areaClickCandidate: string | null;
  /** PUNTO 3: extremo PREVIADO (con snap aplicado) de la cota en curso — el preview dibuja
   *  exactamente lo que aterrizará al hacer clic. */
  _dimPreviewPt: { x: number; y: number } | null;
  dimDrag: { id: string; startX: number; startY: number } | null;
  ramalDrag: {
    id: string;
    startX: number;
    startY: number;
    origPts: [number, number][];
    origLabelX?: number;
    origLabelY?: number;
    connBaj?: {
      id: string;
      origX: number;
      origY: number;
      origLblX: number;
      origLblY: number;
      atIdx: number;
    }[];
    connRamales?: {
      id: string;
      origPts: [number, number][];
      origLabelX?: number;
      origLabelY?: number;
    }[];
    segIdx?: number;
  } | null;
  multiSel: string[];
  multiDrag: { startX: number; startY: number; origData: MultiDragOrigData } | null;
  guideDrag: {
    id: string;
    startX: number;
    startY: number;
    origPts: [number, number][];
    // ponytail: índice del vértice tomado → estirar/encoger; undefined → arrastre de cuerpo.
    // Ítem 2: cualquier vértice de la guía (no solo 0|1).
    endIdx?: number;
  } | null;
  marqueeRect: { x1: number; y1: number; x2: number; y2: number } | null;
  MM: {
    lblName: number;
    lblInfo: number;
    lblCode: number;
    flowEmoji: number;
    coord: number;
  };
  readonly labelScaleM: number;

  setTool(t: string): void;
  finishRamal(): boolean;
  finishArea(): void;
  cancelRamal(): void;
  cancelArea(): void;
  undoLast(): void;
  redoLast(): void;
  toCvs(px: number, py: number): { x: number; y: number };
  toPlane(cx: number, cy: number): { x: number; y: number };
  mm2cvs(mm: number): number;
  pxToM(px: number): number;
  realMmToCanvasPx(realRadiusMm: number): number;
  cmToCanvasPx(cm: number): number;
  cmToPlanePx(cm: number): number;
  snapAngle(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    net?: string,
    tipo?: string,
  ): { x: number; y: number };
  snapToExisting(
    x: number,
    y: number,
    net?: string,
    tipo?: string,
    permitirBajantesLlenos?: boolean,
  ): { x: number; y: number } | null;
  snapPreviewToPadre(x: number, y: number): { x: number; y: number } | null;
  getBajantesFantasma(): PlanoBajante[];
  render(): void;
  scheduleRender(): void;
  _emitSelect(el: unknown): void;
  _emitStatus(msg: string): void;
  _emitDelete(ids: string[]): void;
  _markDirty(): void;
  _statusMsg(): string;
  _renumberRamales(netId: string): void;
  _renumberBajantes(netId: string): void;
  _renumberMontantes(): void;
  _renumberAreas(): void;
  updateElementById(id: string, fields: Record<string, unknown>): void;
  selectAt(cx: number, cy: number): void;
  getSelected():
    | PlanoRamal
    | PlanoBajante
    | PlanoTextAnnotation
    | PlanoArea
    | PlanoDimension
    | PlanoGuideLine
    | null;
  deleteSelected(ids?: string[], opts?: { noMerge?: boolean }): void;
  setActiveNet(id: string): void;
  triggerAlert(title: string, msg: string): void;
  triggerAccesorioModal(data: {
    ramalId: string;
    angleDeg: number;
    junctionIndex: number;
    point: number[];
    net: string;
    isTee?: boolean;
  }): void;
  /** Pide al visor la ÚNICA decisión de una unión rci (Red Contra Incendio) ambigua
   *  (diálogo con las uniones posibles + no conectar). */
  triggerTeeDecision(data: { punto: number[]; opciones: string[] }): void;
  /** Aplica la decisión del usuario sobre la unión pendiente: índice del emparejamiento
   *  elegido (orden de `opciones` del diálogo), -1 = no conectar. */
  resolverTeeRci(indice: number): void;
}

// ── Tipos de la clase PlanoEngine movidos aquí (Oleada 1.6 — la clase no se divide) ──

/** Los dos tipos de tubería que se dibujan a mano: un ramal principal o un tributario (la
 *  ramalito que cuelga de otro y desemboca en él). */
export type TramoType = 'ramal' | 'tributario';

/** El usuario pinchó/seleccionó un elemento (o null al deseleccionar) → el panel derecho muestra su grilla. */
export type SelectCallback = (el: Record<string, unknown> | null) => void;
/** Mensaje efímero de estado para la barra del visor (ej: 'Sin salida' al validar un ramal). */
export type StatusCallback = (msg: string) => void;
/** Notificación genérica de datos actualizados (p. ej. conteos de aparatos del panel). */
export type UpdateCallback = (data: unknown) => void;
/** Avisa que el dibujo cambió y hay que guardarlo. */
export type DirtyCallback = () => void;

/** Una fila de las tablas de diseño (agua, sanitaria, lluvias, gas): lo que la tabla necesita del
 *  elemento, no el elemento entero. Ej: RAF1 | desde el contador | hasta BAN1 | 12.4 m. */
export interface ElementItem {
  type: string;
  id: string;
  label: string;
  totalL: number;
  segs: number;
  piso: string;
  tipo: string;
  padre?: string | null;
  pendiente?: number;
  diametro?: string;
}
