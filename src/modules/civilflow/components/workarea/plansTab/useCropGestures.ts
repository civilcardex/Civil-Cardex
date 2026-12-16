/** Gestos del recorte: convierte puntero↔página y arrastra (pan, rectángulo nuevo y
 *  redimensión desde esquina) sobre la vista; el modal solo pinta y confirma/cancela.
 *  Ej: agarrar una esquina a ≤10 px -> la opuesta queda fija mientras se arrastra. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  esquinasDeRect,
  puntoPaginaNormalizado,
  zoomAcotado,
  type RectNorm,
  type RectPagina,
} from './planCropGeometry.ts';

/** Radio en píxeles de pantalla para agarrar una esquina: fijo, no escala con el zoom. */
const CORNER_HIT_PX = 10;

/** Vista (zoom + desplazamiento en píxeles de pantalla) que el modal comparte con el dibujo. */
type VistaRecorte = { zoom: number; offX: number; offY: number };

export function useCropGestures({
  pageCanvas,
  canvasRef,
  viewRef,
  rectNorm,
  setRect,
}: {
  pageCanvas: HTMLCanvasElement | null;
  canvasRef: { current: HTMLCanvasElement | null };
  viewRef: { current: VistaRecorte };
  rectNorm: RectNorm | null;
  setRect: React.Dispatch<React.SetStateAction<RectPagina | null>>;
}) {
  const [isPanning, setIsPanning] = useState(false);
  const dragRef = useRef<{ kind: 'pan' | 'rect' | 'resize'; lastX: number; lastY: number } | null>(
    null,
  );
  const resizeAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const hoverRef = useRef<{ x: number; y: number } | null>(null);
  const [hoverCorner, setHoverCorner] = useState(false);
  const [, setTick] = useState(0);
  const rerender = useCallback(() => setTick((n) => n + 1), []);

  /** Píxel de pantalla (clientX/clientY) -> fracción de página 0–1 con el zoom/desplazamiento vigentes: la única entrada de coordenadas de los gestos.
   * Ej: clic en el centro de la página visible -> (0.5, 0.5) aunque haya zoom 3. */
  const toPageFrac = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !pageCanvas) return { x: 0, y: 0 };
      const c = canvas.getBoundingClientRect();
      const sx = clientX - c.left,
        sy = clientY - c.top;
      const { zoom, offX, offY } = viewRef.current;
      return puntoPaginaNormalizado({
        sx,
        sy,
        zoom,
        offX,
        offY,
        pageW: pageCanvas.width,
        pageH: pageCanvas.height,
      });
    },
    [pageCanvas, canvasRef, viewRef],
  );

  // De fracción de página a píxeles de pantalla, con el tamaño real del píxel de la página
  // (mismo criterio que el efecto de dibujo del modal).
  const toScreenPage = useCallback(
    (fx: number, fy: number) => {
      const { zoom, offX, offY } = viewRef.current;
      return {
        x: offX + fx * (pageCanvas?.width ?? 0) * zoom,
        y: offY + fy * (pageCanvas?.height ?? 0) * zoom,
      };
    },
    [pageCanvas, viewRef],
  );

  const onWheel = useCallback(
    (e: WheelEvent) => {
      if (!pageCanvas || !canvasRef.current) return;
      e.preventDefault();
      const c = canvasRef.current.getBoundingClientRect();
      const mx = e.clientX - c.left,
        my = e.clientY - c.top;
      const { zoom, offX, offY } = viewRef.current;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const newZoom = zoomAcotado(zoom * factor);
      const pageX = (mx - offX) / zoom,
        pageY = (my - offY) / zoom;
      viewRef.current = { zoom: newZoom, offX: mx - pageX * newZoom, offY: my - pageY * newZoom };
      rerender();
    },
    [pageCanvas, canvasRef, viewRef, rerender],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [onWheel, canvasRef]);

  /** Precedencia al presionar: botón central o Shift siempre desplaza (pan) sin soltar el rectángulo; si no, agarrar una esquina (≤10 px pantalla) redimensiona con la opuesta fija; en otro caso empieza un rectángulo nuevo en fracción de página. */
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pageCanvas) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // El botón central del ratón (clic de la rueda) siempre desplaza, pase lo que pase — ese es
    // el objetivo: poder desplazarse sin soltar el rectángulo de recorte que se está dibujando.
    // preventDefault evita que el autoscroll nativo del navegador (icono del clic central) tome
    // el control.
    if (e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      dragRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
      return;
    }
    if (e.shiftKey) {
      setIsPanning(true);
      dragRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
      return;
    }
    // Agarrar una esquina de un rectángulo existente lo redimensiona (la esquina opuesta queda
    // fija) en lugar de empezar uno nuevo.
    if (rectNorm) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const c = canvas.getBoundingClientRect();
      const sx = e.clientX - c.left,
        sy = e.clientY - c.top;
      for (const corner of esquinasDeRect(rectNorm)) {
        const s = toScreenPage(corner.x, corner.y);
        if (Math.hypot(sx - s.x, sy - s.y) <= CORNER_HIT_PX) {
          resizeAnchorRef.current = corner.opp;
          dragRef.current = { kind: 'resize', lastX: e.clientX, lastY: e.clientY };
          return;
        }
      }
    }
    const p = toPageFrac(e.clientX, e.clientY);
    setRect({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
    dragRef.current = { kind: 'rect', lastX: e.clientX, lastY: e.clientY };
  };
  /** Arrastre según el modo fijado al presionar (pan / resize desde el ancla / rect nuevo), todo en fracción de página; sin arrastre solo actualiza el cursor (esquina a ≤10 px) y la retícula. */
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pageCanvas) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const c = canvas.getBoundingClientRect();
    hoverRef.current = { x: e.clientX - c.left, y: e.clientY - c.top };
    if (!dragRef.current) {
      let onCorner = false;
      if (rectNorm) {
        const sx = e.clientX - c.left,
          sy = e.clientY - c.top;
        onCorner = esquinasDeRect(rectNorm).some((corner) => {
          const s = toScreenPage(corner.x, corner.y);
          return Math.hypot(sx - s.x, sy - s.y) <= CORNER_HIT_PX;
        });
      }
      setHoverCorner(onCorner);
      rerender();
      return;
    }
    if (dragRef.current.kind === 'pan') {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      viewRef.current = {
        ...viewRef.current,
        offX: viewRef.current.offX + dx,
        offY: viewRef.current.offY + dy,
      };
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      rerender();
    } else if (dragRef.current.kind === 'resize') {
      const p = toPageFrac(e.clientX, e.clientY);
      const anchor = resizeAnchorRef.current;
      if (anchor) setRect({ x0: anchor.x, y0: anchor.y, x1: p.x, y1: p.y });
    } else {
      const p = toPageFrac(e.clientX, e.clientY);
      setRect((prev) => (prev ? { ...prev, x1: p.x, y1: p.y } : null));
    }
  };
  const onPointerUp = () => {
    dragRef.current = null;
    setIsPanning(false);
    resizeAnchorRef.current = null;
  };
  const onPointerLeave = () => {
    dragRef.current = null;
    setIsPanning(false);
    resizeAnchorRef.current = null;
    hoverRef.current = null;
    rerender();
  };

  return {
    isPanning,
    hoverCorner,
    hoverRef,
    rerender,
    toScreenPage,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerLeave,
  };
}
