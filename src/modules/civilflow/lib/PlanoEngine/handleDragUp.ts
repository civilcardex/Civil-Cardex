/** Fin del arrastre (mouse up): consolida lo dejado — cerrar el ramal dibujado con chequeos de dirección/ángulos, auto-split en nudos, asociación a bajantes/canales y actualización del fantasma entrepisos XFG (fantasma entrepisos) y del LD_ (ramal desvío entrepisos). Los bloques viven en drags/ (marqueeSelect, dragUp*, dragValidation).
 * Ej: soltar un extremo sobre un bajante escribe la asociación al instante (asociarRamalABajantes).
 */
import type { IPlanoEngineCore } from './PlanoState.ts';
import { confirmarMarquee } from './drags/marqueeSelect.ts';
import { dragUpGhost, dragUpBajante } from './drags/dragUpBajante.ts';
import { dragUpVertex } from './drags/dragUpVertex.ts';
import { dragUpRamalBody } from './drags/dragUpRamalBody.ts';

/** CONTRATO down→up: _dragBackupPts/_dragLinkedBackupPts/_bajDragBackupPts/_bajDragBackupXY los ESCRIBE el mouse down (structuredClone al iniciar el gesto) y SOLO los dragUp* los consumen y limpian; handleDragMove no escribe ninguno, solo los usa para revertir en vuelo.
 * Los 15 flags de arrastre se limpian aquí en ESTE orden — cada bloque corresponde a un gesto que handleDragMove pudo iniciar.
 */

/** Cierra el gesto de arrastre: confirma marquee (selección por caja), suelta el arrastre de
 *  elementos y resuelve uniones/snapping del punto final. Ej: soltar un ramal sobre la cabeza
 *  de otro forma el nudo con su split automático. */
export function handleDragUp(engine: IPlanoEngineCore, isCtrl: boolean = false): void {
  if (confirmarMarquee(engine, isCtrl)) return;
  if (engine.guideDrag) {
    engine.guideDrag = null;
    engine._markDirty();
    engine.render();
  }
  if (engine.multiDrag) {
    engine.multiDrag = null;
    engine._markDirty();
    engine.render();
  }
  dragUpGhost(engine);
  if (engine.lblDrag) {
    engine._markDirty();
    engine.lblDrag = null;
  }
  if (engine.txtDrag) {
    engine._markDirty();
    engine.txtDrag = null;
  }
  if (engine.txtResize) {
    engine._markDirty();
    engine.txtResize = null;
  }
  if (engine.canalResizeDrag) {
    engine._markDirty();
    engine.canalResizeDrag = null;
  }
  if (engine.dimLblDrag) {
    engine._markDirty();
    engine.dimLblDrag = null;
  }
  dragUpBajante(engine);
  if (engine.areaDrag) {
    engine._markDirty();
    engine.areaDrag = null;
  }
  if (engine.areaPtDrag) {
    const area = engine.areas.find((a) => a.id === engine.areaPtDrag!.id);
    engine.areaPtDrag = null;
    if (area && engine.selId === area.id) engine._emitSelect(area);
    engine._markDirty();
    engine.render();
  }
  if (engine.dimDrag) {
    engine._markDirty();
    engine.dimDrag = null;
  }
  dragUpVertex(engine);
  dragUpRamalBody(engine);
}
