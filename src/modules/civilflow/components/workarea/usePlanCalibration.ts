/** Estado y gestos del visor de calibración: compone viewport, carga del archivo y calibración, y aplica
 *  las decisiones puras de clic/arrastre/vista previa sobre los setters.
 *  Ej: segundo clic a 3 px del inicio en modo Cal X -> cancela la medida y sigue el modo. */
import React, { useEffect, useRef, useState } from 'react';
import type { ExistingCal } from './PlanConfigurator.tsx';
import { useCalibration } from './useCalibration';
import { decidirMouseDown, previewPorEje } from './usePlanCalibrationGesture.ts';
import { usePlanViewport } from './usePlanViewport.ts';
import { usePlanFileLoader } from './usePlanFileLoader.ts';

/** Parámetros del visor de calibración: archivo del plano, calibración previa y avisos compartidos con el modal. */
export interface UsePlanCalibrationParams {
  planFile: File;
  existingCal?: ExistingCal | null;
  /** Flujo "Asignar piso": activa el marcado de origen al abrir si aún no hay origen. */
  autoOrigen?: boolean;
  showToast: (msg: string, type?: 'err' | 'ok' | 'warn') => void;
  /** Se invoca cuando origen o factor cambian: la calibración guardada deja de estar vigente. */
  onConfigChanged: () => void;
}

/** Junta viewport (zoom/desplazamiento), carga del archivo y calibración del plano, y expone los
 *  handlers de ratón del visor. Ej: mostrar un PDF de 842×595 pt -> fitView lo encuadra y el overlay queda listo. */
export function usePlanCalibration({
  planFile,
  existingCal,
  autoOrigen,
  showToast,
  onConfigChanged,
}: UsePlanCalibrationParams) {
  // useCalibration convierte el puntero con el zoom/el offset de este hook y la rueda del hook lo necesita:
  // el padre publica aquí la última conversión tras cada render (ref, sin segundo estado de zoom/desplazamiento).
  const getCursorPosRef = useRef<
    ((e: React.MouseEvent | MouseEvent) => { x: number; y: number }) | null
  >(null);
  const {
    zoom,
    offset,
    overlayContRef,
    pageWRef,
    pageHRef,
    fitView,
    panning,
    startPan,
    applyPan,
    endPan,
  } = usePlanViewport({ getCursorPosRef });

  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  const { isPdf, loading, imgLoaded, pdfCanvRef } = usePlanFileLoader({
    planFile,
    pageWRef,
    pageHRef,
    onLoaded: fitView,
  });

  const cal = useCalibration({ zoom, offset, overlayContRef, isPdf, existingCal, showToast });
  const {
    origen,
    setOrigen,
    modoOrigen,
    setModoOrigen,
    modoCalX,
    setModoCalX,
    modoCalY,
    setModoCalY,
    calStart,
    setCalStart,
    setCalPreview,
    lenX,
    lenY,
    factorX,
    setFactorX,
    factorY,
    setFactorY,
    canvasToPlane,
    calcularPromedio,
    getCursorPos,
  } = cal;

  // Publica la conversión evento→px vigente para la rueda del viewport (ver getCursorPosRef arriba).
  useEffect(() => {
    getCursorPosRef.current = getCursorPos;
  });

  // Flujo "Asignar piso" (origen sin marcar): el paso 2 abre directo en modo marcado de
  // origen — el siguiente clic sobre la lámina es el punto físico. El usuario puede salirse
  // del modo con el mismo botón o Escape.
  useEffect(() => {
    if (autoOrigen && !origen) {
      setModoCalX(false);
      setModoCalY(false);
      setModoOrigen(true);
    }
  }, [autoOrigen, origen, setModoCalX, setModoCalY, setModoOrigen]);

  /** Precedencia al presionar (con la imagen ya cargada): botón central o Shift desplaza; modo origen fija el punto; en calibración X/Y el segundo clic cierra la medida (recorrido <5 px se cancela); sin modo, desplaza.
   * La decisión vive en usePlanCalibrationGesture; aquí solo se aplica. Ej: segundo clic a 3 px -> se cancela la medida y sigue el modo. */
  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    if (loading || !imgLoaded) return;
    const cursor = getCursorPos(e);
    const decision = decidirMouseDown({
      button: e.button,
      shiftKey: e.shiftKey,
      loading,
      imgLoaded,
      modoOrigen,
      modoCalX,
      modoCalY,
      calStart,
      lenX,
      lenY,
      cursor,
      puntoPlano: canvasToPlane(cursor.x, cursor.y),
      offset,
    });
    switch (decision.tipo) {
      case 'ignorar':
        return;
      case 'pan':
        startPan(decision.inicioArraste);
        return;
      case 'fijar-origen':
        setOrigen(decision.origen);
        setModoOrigen(false);
        onConfigChanged();
        return;
      case 'iniciar-medicion':
        setCalStart(decision.inicio);
        return;
      case 'cancelar-medicion':
        setCalStart(null);
        return;
      case 'factor-x': {
        const fx = decision.factor;
        setFactorX(fx);
        setModoCalX(false);
        setCalStart(null);
        setCalPreview(null);
        calcularPromedio(fx, factorY);
        onConfigChanged();
        return;
      }
      case 'factor-y': {
        const fy = decision.factor;
        setFactorY(fy);
        setModoCalY(false);
        setCalStart(null);
        setCalPreview(null);
        calcularPromedio(factorX, fy);
        onConfigChanged();
        return;
      }
    }
  };

  /** Actualiza la posición en px de plano y, al arrastrar, desplaza la vista o prévisualiza la medida bloqueada al eje en curso (solo varía X o solo Y). */
  const onMouseMove = (e: React.MouseEvent) => {
    const { x, y } = getCursorPos(e);
    const pp = canvasToPlane(x, y);
    setCursorPos(pp);
    if (applyPan({ x, y })) return;
    const preview = previewPorEje(pp, calStart, modoCalX, modoCalY);
    if (preview) setCalPreview(preview);
  };

  const onMouseUp = () => {
    endPan();
    setCursorPos(null);
  };

  return {
    cal,
    zoom,
    offset,
    panning,
    overlayContRef,
    pageWRef,
    pageHRef,
    fitView,
    loading,
    imgLoaded,
    isPdf,
    pdfCanvRef,
    cursorPos,
    onMouseDown,
    onMouseMove,
    onMouseUp,
  };
}
