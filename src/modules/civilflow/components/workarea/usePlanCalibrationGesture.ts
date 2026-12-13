/** Decisiones del gesto de calibración en el visor (clic, arrastre, rueda, cursor): funciones puras que el configurador aplica con sus propios estados.
 *  Ej: segundo clic a 3 px del primero -> cancelar la medida en curso, sin cerrar el modo. */

/** Datos del clic que la decisión necesita (posiciones ya convertidas por el configurador). */
export interface MouseDownGestureInput {
  /** Botón presionado: 0 izquierdo, 1 central, 2 derecho. */
  button: number;
  shiftKey: boolean;
  loading: boolean;
  imgLoaded: boolean;
  modoOrigen: boolean;
  modoCalX: boolean;
  modoCalY: boolean;
  calStart: { x_px: number; y_px: number } | null;
  lenX: string;
  lenY: string;
  cursor: { x: number; y: number };
  puntoPlano: { x: number; y: number };
  offset: { x: number; y: number };
}

/** Qué hace el configurador tras un clic: aplicar la decisión con sus setters, nada más. */
export type MouseDownDecision =
  | { tipo: 'ignorar' }
  | { tipo: 'pan'; inicioArraste: { x: number; y: number; ox: number; oy: number } }
  | { tipo: 'fijar-origen'; origen: { x_px: number; y_px: number } }
  | { tipo: 'iniciar-medicion'; inicio: { x_px: number; y_px: number } }
  | { tipo: 'cancelar-medicion' }
  | { tipo: 'factor-x'; factor: number }
  | { tipo: 'factor-y'; factor: number };

/** Factor de un eje desde la medida cerrada: longitud real dividida por los cm de pantalla medidos.
 *  Ej: factorDesdeMedicion('2.54', 96) -> 1 (96 px a 96 dpi son 2.54 cm). */
export function factorDesdeMedicion(longitudReal: string | number, distPx: number): number {
  const distCm = (distPx / 96) * 2.54;
  return parseFloat(String(longitudReal)) / distCm;
}

/** Decide qué pasa al presionar el botón, con la misma precedencia de siempre: cargar/clic derecho ignora, central o Shift desplaza, modo origen fija, calibración mide y el resto desplaza.
 *  Ej: medir X con segundo clic a 96 px y longitud '0.9' -> factor-x con 0.9/2.54; la misma distancia dibujada conserva su ancho al ampliar la vista. */
export function decidirMouseDown(input: MouseDownGestureInput): MouseDownDecision {
  if (input.loading || !input.imgLoaded) return { tipo: 'ignorar' };
  if (input.button === 1 || (input.button === 0 && input.shiftKey)) {
    return {
      tipo: 'pan',
      inicioArraste: {
        x: input.cursor.x,
        y: input.cursor.y,
        ox: input.offset.x,
        oy: input.offset.y,
      },
    };
  }
  if (input.button !== 0) return { tipo: 'ignorar' };

  if (input.modoOrigen) {
    return { tipo: 'fijar-origen', origen: { x_px: input.puntoPlano.x, y_px: input.puntoPlano.y } };
  }

  if (input.modoCalX || input.modoCalY) {
    if (!input.calStart) {
      return {
        tipo: 'iniciar-medicion',
        inicio: { x_px: input.puntoPlano.x, y_px: input.puntoPlano.y },
      };
    }
    const dx = input.modoCalX ? input.puntoPlano.x - input.calStart.x_px : 0;
    const dy = input.modoCalY ? input.puntoPlano.y - input.calStart.y_px : 0;
    const distPx = Math.hypot(dx, dy);
    if (distPx < 5) return { tipo: 'cancelar-medicion' };
    if (input.modoCalX) {
      return { tipo: 'factor-x', factor: factorDesdeMedicion(input.lenX, distPx) };
    }
    return { tipo: 'factor-y', factor: factorDesdeMedicion(input.lenY, distPx) };
  }

  return {
    tipo: 'pan',
    inicioArraste: {
      x: input.cursor.x,
      y: input.cursor.y,
      ox: input.offset.x,
      oy: input.offset.y,
    },
  };
}

/** Vista previa de la medida bloqueada al eje en curso: en X solo varía x, en Y solo y; fuera de medición, nada.
 *  Ej: modo X con inicio (10, 20) y cursor en (30, 99) -> (30, 20). */
export function previewPorEje(
  puntoPlano: { x: number; y: number },
  calStart: { x_px: number; y_px: number } | null,
  modoCalX: boolean,
  modoCalY: boolean,
): { x: number; y: number } | null {
  if (!calStart) return null;
  if (modoCalX) return { x: puntoPlano.x, y: calStart.y_px };
  if (modoCalY) return { x: calStart.x_px, y: puntoPlano.y };
  return null;
}

/** Nuevo desplazamiento al arrastrar la vista: el de partida más lo que se movió el cursor.
 *  Ej: partida (5, 5, ox 100, oy 50) y cursor en (15, 25) -> (110, 70). */
export function offsetTrasArrastrar(
  panStart: { x: number; y: number; ox: number; oy: number },
  cursor: { x: number; y: number },
): { x: number; y: number } {
  return {
    x: panStart.ox + (cursor.x - panStart.x),
    y: panStart.oy + (cursor.y - panStart.y),
  };
}

/** Zoom de rueda anclado al cursor: paso de 0.1 acotado entre 0.05 y 8, con el punto bajo el cursor fijo.
 *  Ej: zoom 1 con 8 seguidos de rueda adentro no pasa de 8. */
export function zoomAnclado(
  zoom: number,
  offset: { x: number; y: number },
  cursor: { x: number; y: number },
  deltaY: number,
): { zoom: number; offset: { x: number; y: number } } {
  const d = deltaY > 0 ? -0.1 : 0.1;
  const nz = Math.max(0.05, Math.min(8, zoom + d));
  return {
    zoom: nz,
    offset: {
      x: cursor.x - (cursor.x - offset.x) * (nz / zoom),
      y: cursor.y - (cursor.y - offset.y) * (nz / zoom),
    },
  };
}

/** Cursor del visor según el modo: cruz al origen/medición, mano cerrada al arrastrar, mano abierta si no.
 *  Ej: midiendo el eje X -> 'crosshair' aunque se esté arrastrando. */
export function cursorCss(input: {
  modoOrigen: boolean;
  modoCalX: boolean;
  modoCalY: boolean;
  panning: boolean;
}): string {
  if (input.modoOrigen || input.modoCalX || input.modoCalY) return 'crosshair';
  if (input.panning) return 'grabbing';
  return 'grab';
}
