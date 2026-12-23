/** Visor interactivo del plano: pinta la lámina y el overlay de calibración, y expone los eventos de
 *  ratón que traducen clics/arrastres a origen, medición o desplazamiento.
 *  Ej: modo origen con clic en (500, 600) px de plano -> overlay con cruz en (500, 600). */
import React, { useEffect, useRef, type RefObject } from 'react';
import { dibujaOverlayCalibracion } from './calibrationOverlay.ts';
import { cursorCss } from './usePlanCalibrationGesture.ts';

/** Valores de calibración que el visor dibuja (overlay) y usa para los gestos de ratón. */
export interface PlanCalibrationCanvasState {
  origen: { x_px: number; y_px: number } | null;
  calStart: { x_px: number; y_px: number } | null;
  calPreview: { x: number; y: number } | null;
  modoOrigen: boolean;
  modoCalX: boolean;
  modoCalY: boolean;
  scaleM: number | null;
  factorX: number | null;
  factorY: number | null;
  lenX: string;
  lenY: string;
  preScaleM: number | null;
}

/** Props del visor: refs de viewport/lámina, estado visible y handlers de ratón ya decididos por usePlanCalibration. */
export interface PlanCalibrationCanvasProps {
  overlayContRef: RefObject<HTMLDivElement | null>;
  pdfCanvRef: RefObject<HTMLCanvasElement | null>;
  pageWRef: RefObject<number>;
  pageHRef: RefObject<number>;
  zoom: number;
  offset: { x: number; y: number };
  panning: boolean;
  loading: boolean;
  imgLoaded: boolean;
  isPdf: boolean;
  cal: PlanCalibrationCanvasState;
  cursorPos: { x: number; y: number } | null;
  onMouseDown: (e: React.MouseEvent) => void;
  onMouseMove: (e: React.MouseEvent) => void;
  onMouseUp: () => void;
}

/** Dibuja la lámina en el canvas base y el overlay de calibración en el canvas superior; el cursor
 *  cambia según el modo activo. Ej: midiendo X -> cursor 'crosshair' y línea punteada al mover. */
export function PlanCalibrationCanvas({
  overlayContRef,
  pdfCanvRef,
  pageWRef,
  pageHRef,
  zoom,
  offset,
  panning,
  loading,
  imgLoaded,
  isPdf,
  cal,
  cursorPos,
  onMouseDown,
  onMouseMove,
  onMouseUp,
}: PlanCalibrationCanvasProps) {
  const {
    origen,
    calStart,
    calPreview,
    modoOrigen,
    modoCalX,
    modoCalY,
    scaleM,
    factorX,
    factorY,
    lenX,
    lenY,
    preScaleM,
  } = cal;
  const canvRef = useRef<HTMLCanvasElement | null>(null);

  // Render del overlay: solo pinta; el dibujo vive en calibrationOverlay.ts.
  useEffect(() => {
    const canv = canvRef.current;
    if (!canv || !imgLoaded || !pageWRef.current || !pageHRef.current) return;
    const dpr = window.devicePixelRatio || 1;
    canv.width = Math.floor(pageWRef.current * dpr);
    canv.height = Math.floor(pageHRef.current * dpr);
    canv.style.width = pageWRef.current + 'px';
    canv.style.height = pageHRef.current + 'px';
    const ctx = canv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canv.width, canv.height);
    dibujaOverlayCalibracion(ctx, {
      origen,
      calStart,
      calPreview,
      modoOrigen,
      modoCalX,
      modoCalY,
      cursorPos,
      pageW: pageWRef.current,
      pageH: pageHRef.current,
      scaleM,
      factorX,
      factorY,
      lenX,
      lenY,
      preScaleM,
      isPdf,
    });
    // La etiqueta "→ ref: X m" del texto de arriba se calcula con factorX/factorY/lenX/lenY/
    // isPdf/preScaleM — sin incluirlos en deps, teclear la longitud sin mover el cursor no
    // repintaba la anotación (orig. auditoría).
  }, [
    origen,
    calStart,
    calPreview,
    modoOrigen,
    modoCalX,
    modoCalY,
    scaleM,
    imgLoaded,
    cursorPos,
    factorX,
    factorY,
    lenX,
    lenY,
    isPdf,
    preScaleM,
    pageWRef,
    pageHRef,
  ]);

  return (
    // Superficie de dibujo CAD: interacciones de pointer (drag/pan) inherentes al lienzo; la
    // alternativa de teclado es el modelo de interacción completo del editor, fuera de alcance.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={overlayContRef}
      style={{
        flex: 1,
        minWidth: 0,
        position: 'relative',
        background: '#0a0e14',
        overflow: 'hidden',
        cursor: cursorCss({ modoOrigen, modoCalX, modoCalY, panning }),
      }}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
    >
      {loading && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 5,
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--txt3)' }}>Cargando plano...</span>
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          left: `${offset.x}px`,
          top: `${offset.y}px`,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        <canvas ref={pdfCanvRef} style={{ display: 'block' }} />
        <canvas ref={canvRef} style={{ position: 'absolute', top: 0, left: 0, display: 'block' }} />
      </div>
    </div>
  );
}
