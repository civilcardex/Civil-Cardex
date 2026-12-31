import type { IPlanoEngineCore } from './PlanoState.ts';
import { _statusMsg } from './ramalMeasure.ts';
import { finishRamal } from './finishRamal';
import { cancelRamal, finishArea } from './drawingUtils.ts';
import { commitOpenGuide } from './guideLines.ts';
import { iniciarTrazoDeLinea, cerrarPorProximidad } from './lineStart.ts';
import { ajustarPuntoDeTrazo, anclarABajante } from './lineSnap.ts';
import { validarAngulosTrazo, validarCruceYConfirmar } from './lineValidation.ts';

/** Las herramientas del visor: sel (seleccionar), line (tubería), dim (cota), text, baj (bajante), mon (montante), pan, area, erase, segdel/delm (borrar segmento/montante), red_pub, cont (contador), calent, canal, caja, gab (gabinete) y guide (línea guía). */
export type ToolType =
  | 'sel'
  | 'line'
  | 'dim'
  | 'text'
  | 'baj'
  | 'mon'
  | 'pan'
  | 'area'
  | 'erase'
  | 'segdel'
  | 'delm'
  | 'red_pub'
  | 'cont'
  | 'calent'
  | 'canal'
  | 'caja'
  | 'gab'
  | 'guide'
  | 'muro';

function toolCursor(tool: string): string {
  return tool === 'pan' ? 'grab' : tool === 'sel' ? 'default' : 'crosshair';
}

/** Cambia la herramienta activa (si había una tubería o un área a medias, se cierran solos). */
export function setTool(engine: IPlanoEngineCore, t: ToolType): void {
  if (engine.activeRamal && engine.activeRamal.pts.length >= 2 && t !== 'line') finishRamal(engine);
  else if (engine.activeRamal && t !== 'line') cancelRamal(engine);
  if (engine.activeArea && t !== 'area') finishArea(engine);
  if (t !== 'dim') engine._dimStart = null;
  // Ítem 2: salir de la herramienta commitea la guía multisegmento (≥2 vértices) en vez de
  // descartarla; con 0-1 vértices commitOpenGuide la descarta. El MURO comparte el gesto de
  // guía (misma mecánica, esMuro nativo) — salir de él también commitea.
  if (t !== 'guide' && t !== 'muro') commitOpenGuide(engine);
  if (t !== 'canal') {
    engine._canalStart = null;
    engine._canalEje = null;
  }
  engine.tool = t;
  engine.canv.style.cursor = toolCursor(t);
  engine._emitStatus(_statusMsg(engine));
}

/** Cada clic de la herramienta de línea: inicia o continúa un ramal, ancla y valida ángulos, y
 *  revisa el segmento nuevo para distinguir un cruce (rechazado) de una llegada a otro ramal.
 *  Ej: [50,50]→[50,-50] cruza RAF1 en [50,0] → alerta; terminar en [100,0] (punta) no alerta. */
export function handleLineDown(engine: IPlanoEngineCore, px: number, py: number): void {
  let pt: { x: number; y: number } = { x: px, y: py };
  let conectandoTee = false;
  let ancladoEnBajante = false;
  if (!engine.activeRamal) {
    if (iniciarTrazoDeLinea(engine, px, py)) return;
  } else {
    // Cierre por proximidad: punta repetida o polígono completo.
    if (cerrarPorProximidad(engine, pt)) return;
    const ajuste = ajustarPuntoDeTrazo(engine, pt);
    const anclado = anclarABajante(engine, ajuste.pt, ajuste.last, ajuste.rawPt);
    pt = anclado.pt;
    ancladoEnBajante = anclado.enBajante;
    if (validarAngulosTrazo(engine, pt, ajuste.snappedToSeg, anclado.enBajante)) return;
    const cruce = validarCruceYConfirmar(engine, pt);
    if (cruce.salir) return;
    conectandoTee = cruce.conectandoTee;
  }
  const estado = _statusMsg(engine);
  engine._emitStatus(conectandoTee ? `Conexión en tee · ${estado}` : estado);
  engine.render();
  /* RCI: al caer sobre un bajante/montante anclado, el ramal TERMINA ahí — el montante queda
   * como el otro extremo del ramal y el siguiente trazo nace de él, sin prolongar el mismo
   * trazo con un codo de 90° (ped. usuario 2026-12-30). */
  if (
    ancladoEnBajante &&
    engine.activeRamal &&
    engine.activeRamal.net === 'rci' &&
    engine.activeRamal.pts.length >= 2
  ) {
    finishRamal(engine);
  }
}

export { cerrarPorProximidad, anclarABajante, validarAngulosTrazo };
export { handleDimDown, handleTextDown, handleAreaDown, dimSnapEnd } from './annotationTools.ts';
export { handleDrawingMouseMove, handleDoubleClick } from './drawingMouseHandlers.ts';
