/** Re-export del registro/retiro de listeners del canvas: el cuerpo vive en engineInput.ts
 *  (único lugar de alta y baja, con la clausura touch). Ej: setupCanvasEvents(this) cuelga los
 *  mismos handlers que teardownCanvasEvents(this) retira, con idéntica referencia. */
export { setupCanvasEvents, teardownCanvasEvents } from '../engineInput.ts';
