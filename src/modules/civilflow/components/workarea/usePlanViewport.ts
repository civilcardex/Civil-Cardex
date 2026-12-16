/** Encuadre y gestos de pantalla del visor de calibración: zoom anclado a la rueda y desplazamiento por arrastre, sin tocar la escala guardada (scaleM (escala metros por pixel)).
 *  Ej: rueda con zoom 1 -> 1.1 anclado al cursor; la calibración (m↔px) no cambia porque el zoom es solo de pantalla. */
import React, { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { offsetTrasArrastrar, zoomAnclado } from './usePlanCalibrationGesture.ts';

/** Posición del puntero en px del contenedor, tal como la calcula useCalibration desde el evento. */
type CursorPosFn = (e: React.MouseEvent | MouseEvent) => { x: number; y: number };

export interface UsePlanViewportParams {
  /** Última conversión evento→px del contenedor: useCalibration la calcula y necesita antes el zoom/el offset de este hook, así que el padre la publica aquí tras cada render. */
  getCursorPosRef: RefObject<CursorPosFn | null>;
}

/** Dueño único de la vista del plano (zoom, desplazamiento, arrastre y referencias de tamaño): la rueda se registra y se retira siempre en este hook.
 *  Ej: abrir el modal -> fitView encuadra la lámina y cada muesca produce un solo cambio de zoom. */
export function usePlanViewport({ getCursorPosRef }: UsePlanViewportParams) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const [panning, setPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const overlayContRef = useRef<HTMLDivElement | null>(null);
  const pageWRef = useRef(0);
  const pageHRef = useRef(0);

  /** Encuadra la lámina en el contenedor (máximo 1.5×) centrando el sobrante; sin tamaño de página publicado no hace nada. */
  const fitView = useCallback(() => {
    const cw = overlayContRef.current;
    if (!cw || !pageWRef.current || !pageHRef.current) return;
    const w = cw.clientWidth;
    const h = cw.clientHeight;
    const z = Math.min(w / pageWRef.current, h / pageHRef.current, 1.5);
    setZoom(z);
    setOffset({
      x: Math.max(0, (w - pageWRef.current * z) / 2),
      y: Math.max(0, (h - pageHRef.current * z) / 2),
    });
  }, []);

  /** Empieza el arrastre de la vista desde el punto de partida que ya decidió el gesto. */
  const startPan = (inicioArraste: { x: number; y: number; ox: number; oy: number }) => {
    setPanning(true);
    panStartRef.current = inicioArraste;
  };

  /** Desplaza la vista siguiendo el cursor; devuelve false si no hay arrastre en curso (el llamador sigue con su preview). */
  const applyPan = (cursor: { x: number; y: number }) => {
    if (!panning || !panStartRef.current) return false;
    setOffset(offsetTrasArrastrar(panStartRef.current, cursor));
    return true;
  };

  /** Termina el arrastre (soltar o salir del visor) y olvida el punto de partida. */
  const endPan = () => {
    if (!panning) return;
    setPanning(false);
    panStartRef.current = null;
  };

  // Rueda NATIVA no-pasiva (el onWheel de React es passive → preventDefault avisaba en consola).
  // Sin deps: se re-registra en cada render para leer zoom/getCursorPos frescos por closure; registro y retirada viven juntos aquí.
  useEffect(() => {
    const el = overlayContRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      const getCursorPos = getCursorPosRef.current;
      if (!getCursorPos) return;
      const cursor = getCursorPos(e);
      const { zoom: nz } = zoomAnclado(zoom, offset, cursor, e.deltaY);
      // El offset se ancla sobre el estado más reciente (updater), como antes.
      setOffset((o) => zoomAnclado(zoom, o, cursor, e.deltaY).offset);
      setZoom(nz);
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  });

  return {
    zoom,
    offset,
    panning,
    overlayContRef,
    pageWRef,
    pageHRef,
    fitView,
    startPan,
    applyPan,
    endPan,
  };
}
