import { NETS } from './PlanoState.ts';
import type {
  PlanoRamal,
  PlanoBajante,
  PlanoArea,
  PlanoDimension,
  PlanoTextAnnotation,
  PlanoRamalDefaults,
  PlanoGuideLine,
  TeeRciPendiente,
} from './PlanoState.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';
import type { CrossFloorGhost } from '../../utils/associateBajanteAcrossFloors';
import { serializeWork } from './PlanoPersistence.ts';
import {
  setTool as _setTool,
  finishRamal as _finishRamal,
  cancelRamal as _cancelRamal,
  cancelArea as _cancelArea,
  finishArea as _finishArea,
  _statusMsg,
  _nextLabel,
  handleCreateMontanteMidBody,
  handleCreateCalentadorMidBody,
  handleEraseDown,
  eraseRamalAt,
  handleDoubleClick,
  setDefinedScaleM as _setDefinedScaleM,
} from './PlanoEngineDrawing.ts';
import type { ToolType } from './PlanoEngineDrawing.ts';
export type { ToolType };
import { labelScaleM as labelScaleMLib } from './planoCoords.ts';
import { teardownCanvasEvents } from './events/canvasSetup.ts';
import { cancelPendingFrames } from './events/canvasLifecycle.ts';
import { initEngineState } from './engineInit.ts';
import { handleKeyDown } from './handleKeyDown.ts';
import {
  selectAt as _selectAt,
  selectById as _selectById,
  getSelected as _getSelected,
  updateSelected as _updateSelected,
  updateElementById as _updateElementById,
  rotateLabelSnap as _rotateLabelSnap,
  resetLabel as _resetLabel,
} from './PlanoEngineSelection.ts';
import { deleteSelected as _deleteSelected } from './deleteSelected.ts';
import { handlePointerDown } from './events/pointerDown.ts';
import { handlePointerMove } from './events/pointerMove.ts';
import { handleWheel } from './events/wheelZoom.ts';
import { handlePointerUp } from './events/pointerUp.ts';
import { markDirty } from './dirtyPipeline.ts';
import {
  emitStatus,
  emitSelect,
  emitDelete,
  triggerAlert as triggerAlertFn,
  triggerOpciones as triggerOpcionesFn,
  triggerAccesorioModal as triggerAccesorioModalFn,
  triggerTeeDecision as triggerTeeDecisionFn,
} from './engineEmitters.ts';
import { registrarCallbacks } from './engineCallbacks.ts';
import { registrarCoordsViewportHistorial } from './engineLifecycle.ts';
import type { EngineStateFields } from './engineStateFields.ts';
import { resolverTeeRciPendiente } from './rciTeeDecision.ts';
import {
  setActiveNet as _setActiveNet,
  setTipoTramo as _setTipoTramo,
  setSnap as _setSnap,
  setGridMode as _setGridMode,
  setScaleM as _setScaleMConReescala,
  getSelectedGhost as _getSelectedGhost,
  reportePerf as _reportePerf,
  sanearBajantesLegacy,
} from './engineSetters.ts';
import { renderFrame } from './render/frame.ts';
import { loadWorkCommand } from './commands/loadWork.ts';
import {
  getElementsByNet as _getElementsByNet,
  setNetHidden as _setNetHidden,
  setNetLocked as _setNetLocked,
  clearNet as _clearNet,
  setPadreTributario as _setPadreTributario,
  getPadreTributario as _getPadreTributario,
  getRamalesPadre as _getRamalesPadre,
  setRamalDefaults as _setRamalDefaults,
  getBajantesFantasma as _getBajantesFantasma,
  _renumberRamales as _doRenumberRamales,
  _renumberBajantes as _doRenumberBajantes,
  _renumberMontantes as _doRenumberMontantes,
  _renumberAreas as _doRenumberAreas,
} from './PlanoEngineNetwork.ts';

export { NETS };

export type { TramoType, Point, ElementItem } from './PlanoState.ts';
import type { TramoType, ElementItem } from './PlanoState.ts';

/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- fusión deliberada clase+interfaz: los campos viven en engineStateFields.ts */
export interface PlanoEngine extends EngineStateFields {}

/** Motor CAD del plano: sobre el PDF de fondo dibuja ramales, bajantes, cotas, textos y áreas por
 *  red (af (Agua Fría), san (Sanitaria), ll (Lluvias)...). Aquí viven el zoom, las herramientas de
 *  dibujo y el deshacer/rehacer de cada cambio. */
export class PlanoEngine implements IPlanoEngineCore {
  /* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging */
  /** Distancia máxima muro–rociador del piso (m); null = falta definir S (separación entre rociadores). */
  dmuroRci: number | null = null;
  /** S (m) del piso activo para los círculos guía de rociadores. null = sin S. */
  sRci: number | null = null;
  /** L (m) del piso activo para el radio de cobertura sqrt((S/2)²+(L/2)²). null = se usa S. */
  lRci: number | null = null;

  private _bajantes: PlanoBajante[] = [];
  get bajantes(): PlanoBajante[] {
    return this._bajantes;
  }
  /** (saneo en engineSetters.ts — extraído al partir el archivo) */
  set bajantes(v: PlanoBajante[]) {
    sanearBajantesLegacy(v);
    this._bajantes = v;
  }
  _lastDown: { x: number; y: number } | null = null;
  _pinchMid0: { mx: number; my: number } | null = null;
  /** Unión rci (Red Contra Incendio) ambigua pendiente de decisión — cuerpo en PlanoState.ts. */
  _teeRciPendiente: TeeRciPendiente | null = null;
  /** Puente al diálogo de decisión única de la unión rci ambigua (lo lee engineEmitters.ts). */
  _onTeeDecisionCb: ((data: { punto: number[]; opciones: string[] }) => void) | null = null;
  /** Puente al modal "¿qué sentido tiene esta tubería?" del re-enraizamiento (regla 5 del memo).
   *  Lo lee engineEmitters.ts (triggerOpciones extraído). */
  _onOpcionesCb: ((title: string, msg: string, opciones: string[]) => Promise<number>) | null =
    null;

  // Públicos para events/canvasLifecycle.ts (extraído al partir el archivo) — mismo trato
  // que _wheelAccum/_wheelRaf: el estado del render loop vive en la clase, se lee afuera.
  _needsRender = false;
  _rafId: number | null = null;

  /** Deja listo (zoom, posición y tamaño) el lienzo donde se va a dibujar.
   *  (cuerpo en engineInit.ts — extraído al partir el archivo) */
  constructor(cw: HTMLElement, pdfWrap: HTMLElement | null, canv: HTMLCanvasElement) {
    registrarCallbacks(PlanoEngine);
    registrarCoordsViewportHistorial(PlanoEngine);
    initEngineState(this, cw, pdfWrap, canv);
  }

  /** Distancia inicial del pinch (2 dedos); null = sin pinch activo. */
  _pinchDist0: number | null = null;
  /** Zoom del engine al iniciar el pinch: base para escalar por razón de distancias. */
  _pinchZoom0 = 1;
  /** Rueda acumulada por cuadro: suma de deltaY normalizado a px (orig. tirón zoom). */
  _wheelAccum = 0;
  /** Id del rAF pendiente del flush de rueda; 0 = sin flush programado. */
  _wheelRaf = 0;
  /** Ancla del último evento de rueda (coords canvas); el flush usa la más reciente. */
  _wheelMX = 0;
  _wheelMY = 0;
  /** Rect del canvas cacheado por cuadro: getBoundingClientRect fuerza layout. Público para
   *  events/canvasLifecycle.ts (extraído al partir el archivo). */
  _rectCache: { rect: DOMRect; t: number } | null = null;

  /** (cuerpo en engineEmitters.ts — extraído al partir el archivo) */
  triggerTeeDecision(data: { punto: number[]; opciones: string[] }): void {
    triggerTeeDecisionFn(this, data);
  }

  /** Aplica la decisión del usuario (-1 = no conectar): parte el tronco elegido o solo retira
   *  el resaltado. (cuerpo en rciTeeDecision.ts — extraído al partir el archivo) */
  resolverTeeRci(indice: number): void {
    resolverTeeRciPendiente(this, indice);
  }

  /** (cuerpo en engineEmitters.ts — extraído al partir el archivo) */
  triggerAlert(title: string, msg: string): void {
    triggerAlertFn(this, title, msg);
  }

  /** Modal de opciones: resuelve cuando el usuario elige (o -1 si cancela). */
  /** (cuerpo en engineEmitters.ts — extraído al partir el archivo) */
  triggerOpciones(title: string, msg: string, opciones: string[]): Promise<number> {
    return triggerOpcionesFn(this, title, msg, opciones);
  }

  /** Último hash de incidencias por red — anti-spam del modal (solo alerta si cambió). Lo
   *  lee dirtyPipeline.ts (cuerpo extraído). */
  _chequeoHash: Record<string, string> = {};

  /** (cuerpo en engineEmitters.ts — extraído al partir el archivo) */
  triggerAccesorioModal(data: {
    ramalId: string;
    angleDeg: number;
    junctionIndex: number;
    point: number[];
    net: string;
    isTee?: boolean;
  }): void {
    triggerAccesorioModalFn(this, data);
  }

  /** (cuadros pendientes en events/canvasLifecycle.ts — extraído al partir el archivo) */
  destroy(): void {
    cancelPendingFrames(this);
    this.stopWatchingContainerSize();
    teardownCanvasEvents(this);
  }

  get labelScaleM(): number {
    return labelScaleMLib(this);
  }

  /** (cuerpo en engineEmitters.ts — extraído al partir el archivo) */
  _emitStatus(msg: string): void {
    emitStatus(this, msg);
  }

  /** (cuerpo en engineEmitters.ts — extraído al partir el archivo) */
  _emitSelect(
    el: PlanoRamal | PlanoBajante | PlanoArea | PlanoTextAnnotation | PlanoDimension | null,
  ): void {
    emitSelect(this, el);
  }

  /** (cuerpo en engineEmitters.ts — extraído al partir el archivo) */
  _emitDelete(ids: string[]): void {
    emitDelete(this, ids);
  }

  /** Marca el trabajo como sucio: recalcula conexiones de red y accesorios, guarda un snapshot
   *  de historial y dispara el callback onDirty (que es quien guarda a disco/BD). */
  /** (cuerpo en dirtyPipeline.ts — extraído al partir el archivo) */
  _markDirty(): void {
    markDirty(this);
  }

  _statusMsg(): string {
    return _statusMsg(this);
  }
  _nextLabel(): string {
    return _nextLabel(this);
  }

  /** Cambia la herramienta activa: 'sel' seleccionar, 'line' trazar tubería, 'dim' cotas, 'text'
   *  textos, 'baj'/'mon' bajantes y montantes, 'area' zonas, 'erase' borrador. */
  setTool(t: ToolType): void {
    _setTool(this, t);
  }
  /** (cuerpo en engineSetters.ts — extraído al partir el archivo) */
  setActiveNet(id: string): void {
    _setActiveNet(this, id);
  }
  /** (cuerpo en engineSetters.ts — extraído al partir el archivo) */
  setTipoTramo(t: TramoType): void {
    _setTipoTramo(this, t);
  }
  /** (cuerpo en engineSetters.ts — extraído al partir el archivo) */
  setSnap(v: boolean): void {
    _setSnap(this, v);
  }

  /** (cuerpo en engineSetters.ts — extraído al partir el archivo) */
  setGridMode(v: boolean): void {
    _setGridMode(this, v);
  }

  setPadreTributario(ramalId: string | null): void {
    _setPadreTributario(this, ramalId);
  }
  getPadreTributario(): PlanoRamal | null {
    return _getPadreTributario(this);
  }
  getRamalesPadre(): PlanoRamal[] {
    return _getRamalesPadre(this);
  }
  setRamalDefaults(d: Partial<PlanoRamalDefaults> | null): void {
    _setRamalDefaults(this, d);
  }

  /** (cuerpo en engineSetters.ts — extraído al partir el archivo) */
  setScaleM(v: string | number): void {
    _setScaleMConReescala(this, v);
  }
  setDefinedScaleM(v: string | number): void {
    _setDefinedScaleM(this, v);
  }

  setNetHidden(netId: string, hidden: boolean): void {
    _setNetHidden(this, netId, hidden);
  }
  setNetLocked(netId: string, locked: boolean): void {
    _setNetLocked(this, netId, locked);
  }

  /** Lista plana de todo lo dibujado de una red (ramales/tributarios, bajantes y áreas): la usan
   *  las tablas de diseño y los informes. */
  getElementsByNet(netId: string): ElementItem[] {
    return _getElementsByNet(this, netId);
  }

  selectById(id: string): void {
    _selectById(this, id);
  }
  selectAt(cx: number, cy: number): void {
    _selectAt(this, cx, cy);
  }
  getSelected():
    | PlanoRamal
    | PlanoBajante
    | PlanoTextAnnotation
    | PlanoArea
    | PlanoDimension
    | PlanoGuideLine
    | null {
    return _getSelected(this);
  }
  updateSelected(fields: Record<string, unknown>): void {
    _updateSelected(this, fields);
  }
  updateElementById(id: string, fields: Record<string, unknown>): void {
    _updateElementById(this, id, fields);
  }
  createMontanteMidBody(ramalId: string, x: number, y: number, segmentIdx: number): void {
    handleCreateMontanteMidBody(this, ramalId, x, y, segmentIdx);
  }
  createCalentadorMidBody(ramalId: string, x: number, y: number, segmentIdx: number): void {
    handleCreateCalentadorMidBody(this, ramalId, x, y, segmentIdx);
  }
  rotateLabelSnap(): void {
    _rotateLabelSnap(this);
  }
  resetLabel(): void {
    _resetLabel(this);
  }
  deleteSelected(ids?: string[], opts?: { noMerge?: boolean }): void {
    _deleteSelected(this, ids, opts);
  }

  /** Borrado del borrador por la misma regla recortar-extremo o borrar todo. */
  handleEraseDown(x: number, y: number): void {
    handleEraseDown(this, x, y);
  }

  /** Recorta o borra el ramal ya seleccionado (via del teclado, sin reseleccionar). */
  eraseRamalAt(r: unknown, x: number, y: number): void {
    eraseRamalAt(this, r as Parameters<typeof eraseRamalAt>[1], x, y);
  }

  finishRamal(): boolean {
    return _finishRamal(this);
  }
  cancelRamal(): void {
    _cancelRamal(this);
  }
  cancelArea(): void {
    _cancelArea(this);
  }
  finishArea(): void {
    _finishArea(this);
  }
  clearNet(netId: string): void {
    _clearNet(this, netId);
  }

  getBajantesFantasma(): PlanoBajante[] {
    return _getBajantesFantasma(this);
  }
  /** (cuerpo en engineSetters.ts — extraído al partir el archivo) */
  getSelectedGhost(): CrossFloorGhost | null {
    return _getSelectedGhost(this);
  }

  _renumberRamales(netId: string): void {
    _doRenumberRamales(this, netId);
  }
  _renumberBajantes(netId: string): void {
    _doRenumberBajantes(this, netId);
  }
  _renumberMontantes(): void {
    _doRenumberMontantes(this);
  }
  _renumberAreas(): void {
    _doRenumberAreas(this);
  }

  /** Serializa todos los datos de trabajo (elementos, estado, niveles) a un objeto serializable
   *  a JSON. */
  saveWork(): import('./PlanoPersistence.ts').PlanoWorkData {
    return serializeWork(this);
  }

  /** Aplica un trabajo guardado (texto JSON u objeto) al motor. */
  loadWork(json: string | object): void {
    loadWorkCommand(this, json);
  }

  /** Clave del último encuadre (bbox + tamaño de página): igual → skip. Las 3 llamadas de
   *  una carga (loader local, arbitración BD, post-raster) computan lo MISMO — sin guard,
   *  cualquier fuente de bbox divergente reintroduciría el salto por esta puerta. */
  _encuadreKey = '';

  /** Último transform aplicado al wrapper: re-escribirlo cada cuadro dispara al
   *  MutationObserver del fondo (re-raster) aunque el zoom no cambió. */
  _lastTransform = '';
  _canvasW = 0;
  _canvasH = 0;
  /** DPR del backing store vigente (lo escribe resizeCanvas; ensureCanvasSize lo compara). */
  _canvasDpr = 0;

  /** Re-mide el lienzo cuando cambia el ÁREA VISIBLE (plegar una barra, redimensionar la
   *  ventana): sin esto el trazo se cortaba antes que el PDF de fondo (CSS) — orig. usuario. */
  _observarResize: ResizeObserver | null = null;

  /** Repinta el canvas con todas las capas (cotas, ramales, bajantes y activos). */
  render(): void {
    renderFrame(this);
  }

  /** Tiempos del último render (los lee `__cfPerf` en DEV): sirve para saber si el costo está
   *  en el trazo, en las uniones o en el fondo, sin adivinar. */
  _perf = {
    frames: 0,
    totalMs: 0,
    capas: {} as Record<string, number>,
  };

  /** (cuerpo en engineSetters.ts — extraído al partir el archivo) */
  reportePerf(): Record<string, unknown> {
    return _reportePerf(this);
  }

  _onDownHandler(e: MouseEvent | TouchEvent): void {
    handlePointerDown(this, e);
  }

  _onMouseMoveHandler(e: MouseEvent | TouchEvent): void {
    handlePointerMove(this, e);
  }

  /** (cuerpo en events/pointerUp.ts — extraído al partir el archivo) */
  _onMouseUpHandler(e: MouseEvent | TouchEvent): void {
    handlePointerUp(this, e);
  }

  _onDblClickHandler(e: MouseEvent): void {
    void e;
    handleDoubleClick(this);
  }

  _onWheelHandler(e: WheelEvent): void {
    handleWheel(this, e);
  }

  _onKeyDownHandler(e: KeyboardEvent): void {
    handleKeyDown(this, e);
  }
}

export default PlanoEngine;
