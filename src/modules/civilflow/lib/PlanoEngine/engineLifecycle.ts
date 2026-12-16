/** Grupo delegante coords + viewport + historial registrado en el prototipo: el constructor
 *  llama registrarCoordsViewportHistorial(PlanoEngine) como PRIMERA acción, antes de
 *  initEngineState/bind; nunca se toca el prototipo al evaluar este módulo. Las firmas viven
 *  en EngineStateFields (interfaz fusionada) y el prototipo efectivo tras construir es el mismo.
 *  Ej: engine.toCvs(px, py) delega en planoCoords.toCvs con el motor como this. */
import type PlanoEngine from './PlanoEngine.ts';
import type { Point } from './PlanoState.ts';
import { snapToSegment } from './HitTester.ts';
import {
  snapToExisting as snapToExistingLib,
  snapPreviewToPadre as snapPreviewToPadreLib,
} from './snapExisting.ts';
import {
  snapAngle as snapAngleLib,
  toCvs as toCvsLib,
  toPlane as toPlaneLib,
  pxToM as pxToMLib,
  mm2cvs as mm2cvsLib,
  cmToPlanePx as cmToPlanePxLib,
  cmToCanvasPx as cmToCanvasPxLib,
  realMmToCanvasPx as realMmToCanvasPxLib,
} from './planoCoords.ts';
import {
  resizeCanvas as resizeCanvasLib,
  scheduleRender as scheduleRenderLib,
  getPos as getPosLib,
  cachedRect as cachedRectLib,
  wrapTouch as wrapTouchLib,
  zoomStep as zoomStepLib,
} from './events/canvasLifecycle.ts';
import {
  reEncuadrarContenido as reEncuadrarContenidoLib,
  fitPage as fitPageLib,
  ensureCanvasSize as ensureCanvasSizeLib,
  watchContainerSize as watchContainerSizeLib,
  stopWatchingContainerSize as stopWatchingContainerSizeLib,
} from './viewport.ts';
import {
  _midpoint as _midpointLib,
  _calcPolyArea as _calcPolyAreaLib,
} from './PlanoEngineDrawing.ts';

/** Deja pageW/pageH con el tamaño de página PDF declarado. Ej: setPageSize(595, 842) fija la hoja A4. */
function setPageSize(this: PlanoEngine, w: number, h: number): void {
  this.pageW = w;
  this.pageH = h;
}

/** Re-mide el canvas a un tamaño explícito (export). Cuerpo en events/canvasLifecycle.ts. */
function resizeCanvas(this: PlanoEngine, w: number, h: number): void {
  resizeCanvasLib(this, w, h);
}

/** De pantalla (px CSS) a coordenada de plano. Cuerpo en planoCoords.ts. */
function toCvs(this: PlanoEngine, px: number, py: number): Point {
  return toCvsLib(this, px, py);
}

/** De coordenada de plano a pantalla (px CSS). Cuerpo en planoCoords.ts. */
function toPlane(this: PlanoEngine, cx: number, cy: number): Point {
  return toPlaneLib(this, cx, cy);
}

/** Convierte px de coordenada de plano a metros reales (vía scaleM). Cuerpo en planoCoords.ts. */
function pxToM(this: PlanoEngine, px: number): number {
  return pxToMLib(this.scaleM, px);
}

/** Convierte milímetros reales a px de canvas (vía zoom). Cuerpo en planoCoords.ts. */
function mm2cvs(this: PlanoEngine, mm: number): number {
  return mm2cvsLib(mm, this.zoom);
}

/** Inversa de pxToM: cm reales a px de coordenada de plano (independiente de zoom/pan), para que
 *  el rectángulo de un canal escale con la escala real del plano. Cuerpo en planoCoords.ts. */
function cmToPlanePx(this: PlanoEngine, cm: number): number {
  return cmToPlanePxLib(this.scaleM, cm);
}

/** cmToPlanePx aplicado a la transformación actual del canvas: solo renderizar, nunca guardar. */
function cmToCanvasPx(this: PlanoEngine, cm: number): number {
  return cmToCanvasPxLib(this, cm);
}

/** Radio real en mm a px de canvas según el zoom vigente. Cuerpo en planoCoords.ts. */
function realMmToCanvasPx(this: PlanoEngine, realRadiusMm: number): number {
  return realMmToCanvasPxLib(this, realRadiusMm);
}

/** Ajusta el ángulo del segmento al paso configurado (45°/90°/libre). Cuerpo en planoCoords.ts. */
function snapAngle(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  net?: string,
  tipo?: string,
): Point {
  return snapAngleLib(x0, y0, x1, y1, net, tipo);
}

/** Busca un punto existente de la misma red/tipo para pegar el trazo. Cuerpo en snapExisting.ts. */
function snapToExisting(
  this: PlanoEngine,
  x: number,
  y: number,
  net?: string,
  tipo?: string,
  permitirBajantesLlenos: boolean = false,
): Point | null {
  return snapToExistingLib(this, x, y, net, tipo, permitirBajantesLlenos);
}

/** Proyecta un punto sobre el segmento más cercano dentro del umbral. Cuerpo en HitTester.ts. */
function _snapToSegment(
  x: number,
  y: number,
  pts: number[][],
  threshold: number = Infinity,
): Point | null {
  return snapToSegment(x, y, pts, threshold);
}

/** Vista previa del pegado al ramal padre mientras se traza. Cuerpo en snapExisting.ts. */
function snapPreviewToPadre(this: PlanoEngine, x: number, y: number): Point | null {
  return snapPreviewToPadreLib(this, x, y);
}

/** Envuelve un handler touch con preventDefault. Cuerpo en events/canvasLifecycle.ts. */
function _wrapTouch(this: PlanoEngine, fn: (e: TouchEvent) => void): (e: TouchEvent) => void {
  void this;
  return wrapTouchLib(fn);
}

/** Posición del puntero en coords del canvas. Cuerpo en events/canvasLifecycle.ts. */
function _getPos(this: PlanoEngine, e: MouseEvent | TouchEvent): Point {
  return getPosLib(this, e);
}

/** Rect del canvas (con caché de 32 ms). Cuerpo en events/canvasLifecycle.ts. */
function _cachedRect(this: PlanoEngine): DOMRect {
  return cachedRectLib(this);
}

/** Punto medio de una polilínea. Cuerpo en PlanoEngineDrawing.ts. */
function _midpoint(pts: number[][]): [number, number] {
  return _midpointLib(pts);
}

/** Área de una polilínea cerrada. Cuerpo en PlanoEngineDrawing.ts. */
function _calcPolyArea(this: PlanoEngine, pts: number[][]): number {
  return _calcPolyAreaLib(this, pts);
}

/** Re-encuadra el DIBUJO (no la lámina) tras un loadWork, con guard de clave de encuadre. */
function reEncuadrarContenido(this: PlanoEngine): void {
  reEncuadrarContenidoLib(this);
}

/** Ajusta la página PDF dentro del viewport con margen. Cuerpo en viewport.ts. */
function fitPage(this: PlanoEngine): void {
  fitPageLib(this);
}

/** Reajusta el lienzo de DIBUJO al área visible del visor. Cuerpo en viewport.ts. */
function ensureCanvasSize(this: PlanoEngine): void {
  ensureCanvasSizeLib(this);
}

/** Empieza a vigilar el tamaño del contenedor visible. Cuerpo en viewport.ts. */
function watchContainerSize(this: PlanoEngine): void {
  watchContainerSizeLib(this);
}

/** Deja de vigilar el tamaño del contenedor (lo llama destroy). Cuerpo en viewport.ts. */
function stopWatchingContainerSize(this: PlanoEngine): void {
  stopWatchingContainerSizeLib(this);
}

/** Programa UN repaint en el próximo cuadro. Cuerpo en events/canvasLifecycle.ts. */
function scheduleRender(this: PlanoEngine): void {
  scheduleRenderLib(this);
}

/** Zoom por botones alrededor del centro del canvas. Cuerpo en events/canvasLifecycle.ts. */
function zoomStep(this: PlanoEngine, factor: number): void {
  zoomStepLib(this, factor);
}

/** Ctrl+Z: devuelve el dibujo a como estaba antes del último cambio. */
function undoLast(this: PlanoEngine): void {
  this._history.undoLast();
}

/** Ctrl+Y: vuelve a aplicar lo que se acabó de deshacer. */
function redoLast(this: PlanoEngine): void {
  this._history.redoLast();
}

/** Silencia el historial para que una operación larga cuente como UN solo deshacer. */
function pauseHistory(this: PlanoEngine): void {
  this._history.pause();
}

/** Reanuda el historial (siempre emparejado con pauseHistory). */
function resumeHistory(this: PlanoEngine): void {
  this._history.resume();
}

/** Abre un grupo de gesto: congela la foto previa y calla las capturas intermedias. */
function iniciarGrupoHistorial(this: PlanoEngine): void {
  this._history.iniciarGrupo();
}

/** Cierra el grupo. `cancelado` = el gesto se abortó: no deja entrada de deshacer. */
function cerrarGrupoHistorial(this: PlanoEngine, cancelado: boolean = false): void {
  this._history.cerrarGrupo(cancelado);
}

/** Vacía el historial completo del motor. */
function clearAll(this: PlanoEngine): void {
  this._history.clearAll();
}

/** Registra el grupo coords+viewport+historial en el prototipo. Lo llama el constructor como
 *  primera acción, antes de initEngineState/bind; jamás se invoca al evaluar este módulo. */
export function registrarCoordsViewportHistorial(ctor: typeof PlanoEngine): void {
  ctor.prototype.setPageSize = setPageSize;
  ctor.prototype.resizeCanvas = resizeCanvas;
  ctor.prototype.toCvs = toCvs;
  ctor.prototype.toPlane = toPlane;
  ctor.prototype.pxToM = pxToM;
  ctor.prototype.mm2cvs = mm2cvs;
  ctor.prototype.cmToPlanePx = cmToPlanePx;
  ctor.prototype.cmToCanvasPx = cmToCanvasPx;
  ctor.prototype.realMmToCanvasPx = realMmToCanvasPx;
  ctor.prototype.snapAngle = snapAngle;
  ctor.prototype.snapToExisting = snapToExisting;
  ctor.prototype._snapToSegment = _snapToSegment;
  ctor.prototype.snapPreviewToPadre = snapPreviewToPadre;
  ctor.prototype._wrapTouch = _wrapTouch;
  ctor.prototype._getPos = _getPos;
  ctor.prototype._cachedRect = _cachedRect;
  ctor.prototype._midpoint = _midpoint;
  ctor.prototype._calcPolyArea = _calcPolyArea;
  ctor.prototype.reEncuadrarContenido = reEncuadrarContenido;
  ctor.prototype.fitPage = fitPage;
  ctor.prototype.ensureCanvasSize = ensureCanvasSize;
  ctor.prototype.watchContainerSize = watchContainerSize;
  ctor.prototype.stopWatchingContainerSize = stopWatchingContainerSize;
  ctor.prototype.scheduleRender = scheduleRender;
  ctor.prototype.zoomStep = zoomStep;
  ctor.prototype.undoLast = undoLast;
  ctor.prototype.redoLast = redoLast;
  ctor.prototype.pauseHistory = pauseHistory;
  ctor.prototype.resumeHistory = resumeHistory;
  ctor.prototype.iniciarGrupoHistorial = iniciarGrupoHistorial;
  ctor.prototype.cerrarGrupoHistorial = cerrarGrupoHistorial;
  ctor.prototype.clearAll = clearAll;
}
