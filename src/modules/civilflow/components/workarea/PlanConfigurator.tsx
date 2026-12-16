import React, { useState, useRef, useCallback, useEffect } from 'react';
import ModalProtocolo from './ModalProtocol';
import ModalPrimeraCalibracion from './ModalFirstCalibration';
import type { Piso } from '../../lib/shared/projectTypes.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { usePlanFileLoader } from './usePlanFileLoader.ts';
import { TOAST_BG, PlanoConfigurator_S1 } from './PlanConfigurator.styles.ts';
import { useCalibration } from './useCalibration';
import { cursorCss, decidirMouseDown, previewPorEje } from './usePlanCalibrationGesture.ts';
import { dibujaOverlayCalibracion } from './calibrationOverlay.ts';
import { usePlanViewport } from './usePlanViewport.ts';
import { PlanCalibrationControls } from './PlanCalibrationControls.tsx';

interface PlanoConfiguratorProps {
  planFile: File;
  planName: string;
  planId: number;
  onSaveConfig: (config: {
    planId: number;
    origen: { x_px: number; y_px: number } | null;
    scaleM: number | null;
    factorX: number | null;
    factorY: number | null;
    calGlobal: boolean | null;
    definedScale: number | null;
  }) => void;
  onIrADibujo: () => void;
  existingCal?: ExistingCal | null;
  /** Flujo "Asignar piso" (origen aún sin marcar): activa el modo de marcado de origen al
   *  abrir, para que el clic siguiente sea directamente el punto físico. */
  autoOrigen?: boolean;
  pisos: Piso[];
  plans: PlanItem[];
  planNivel: number | null;
  onUpdateNivel: (planId: number, nivel: number | null) => void;
  /** True cuando NINGÚN plan del proyecto tiene origen + scaleM (escala metros por pixel) guardados — el modal de calibración muestra
   * entonces un aviso de "primera calibración del proyecto". */
  esPrimeraCalibracion: boolean;
}

/** Calibración ya guardada de un plano, si existe: origen, escala (scaleM (escala metros por pixel)) y factores por eje.
 *  Ej: plano ya calibrado -> el modal reabre con esos valores en vez de empezar de cero. */
export interface ExistingCal {
  origen: { x_px: number; y_px: number } | null;
  scaleM: number | null;
  factorX: number | null;
  factorY: number | null;
  calGlobal: boolean | null;
  definedScale?: number | null;
}

/** Modal de configuración del plano: rasteriza el archivo y marca origen + escala (scaleM (escala metros por pixel)) midiendo dos puntos por eje en px de pantalla convertidos a plano;
 * la rueda amplía anclada al cursor y todo guardado exige nivel, origen y escala.
 * Ej: puerta de 0.9 m medida en 90 px -> factor 0.9/(90/96*2.54) m/px para ese eje. */
function PlanoConfiguratorBase({
  planFile,
  planName,
  planId,
  onSaveConfig,
  existingCal,
  autoOrigen,
  pisos,
  plans,
  planNivel,
  onUpdateNivel,
  esPrimeraCalibracion,
}: PlanoConfiguratorProps) {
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

  const [showProtocolo, setShowProtocolo] = useState(false);
  const [confirmFirstCal, setConfirmFirstCal] = useState(false);
  const [saved, setSaved] = useState(false);
  const [hasSaved, setHasSaved] = useState(!!existingCal);
  const [toast, setToast] = useState<{ msg: string; type: 'err' | 'ok' | 'warn' } | null>(null);

  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  const canvRef = useRef<HTMLCanvasElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    },
    [],
  );

  const showToast = useCallback((msg: string, type: 'err' | 'ok' | 'warn' = 'err') => {
    setToast({ msg, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 8000);
  }, []);

  const { isPdf, loading, imgLoaded, pdfCanvRef } = usePlanFileLoader({
    planFile,
    pageWRef,
    pageHRef,
    onLoaded: fitView,
  });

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
    calPreview,
    setCalPreview,
    lenX,
    setLenX,
    lenY,
    setLenY,
    factorX,
    setFactorX,
    factorY,
    setFactorY,
    scaleM,
    setScaleM,
    definedScale,
    setDefinedScale,
    preScaleM,
    setPreScaleM,
    canvasToPlane,
    calcularPromedio,
    activarModoOrigen,
    activarModoCalX,
    activarModoCalY,
    getCursorPos,
  } = useCalibration({ zoom, offset, overlayContRef, isPdf, existingCal, showToast });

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

  // Render del overlay
  // Render del overlay: solo pinta; el dibujo vive en calibrationOverlay.ts.
  React.useEffect(() => {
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
        setHasSaved(false);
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
        setHasSaved(false);
        return;
      }
      case 'factor-y': {
        const fy = decision.factor;
        setFactorY(fy);
        setModoCalY(false);
        setCalStart(null);
        setCalPreview(null);
        calcularPromedio(factorX, fy);
        setHasSaved(false);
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

  /** Puerta del guardado: exige nivel asignado, origen marcado y al menos un eje calibrado, y bloquea si |factorX−factorY|/scaleM (escala metros por pixel) supera 5 % (posible distorsión);
   * si es la primera calibración del proyecto pide confirmación antes de ejecutarGuardado. */
  const guardarConfig = () => {
    if (planNivel === null || planNivel === undefined) {
      showToast('Asigne un nivel antes de guardar (Paso 1)', 'err');
      return;
    }
    if (!origen) {
      showToast('Defina el origen antes de guardar (Paso 2)', 'err');
      return;
    }
    if (!scaleM && !preScaleM) {
      showToast('Calibre al menos un eje antes de guardar', 'err');
      return;
    }
    // El control de "Alcance" se eliminó del modal: toda calibración se guarda con
    // calGlobal=true (ver comentario en handleSaveConfig de PlanosTab).

    // Bloquea guardar si la diferencia de calibración X/Y supera el 5%
    const diffPctVal =
      factorX && factorY && scaleM ? (Math.abs(factorX - factorY) / scaleM) * 100 : 0;
    if (diffPctVal > 5) {
      showToast(
        `No se puede guardar: La diferencia de calibración X/Y (${diffPctVal.toFixed(1)}%) supera el 5%.`,
        'err',
      );
      return;
    }

    // Aviso de primera calibración: si NINGÚN plan del proyecto tiene origen + scaleM guardados
    // aún, esta será la calibración base del proyecto. El alcance ya no se pregunta, así que se
    // muestra un modal de confirmación antes de guardar: el usuario acepta (y se guarda) o
    // cancela (y no se guarda nada). El botón "Usar calibración previa" en PlanosTab propaga
    // esta escala a planes nuevos automáticamente.
    if (esPrimeraCalibracion) {
      setConfirmFirstCal(true);
      return;
    }

    ejecutarGuardado();
  };

  const ejecutarGuardado = () => {
    onSaveConfig({
      planId,
      origen,
      scaleM: scaleM || preScaleM,
      factorX,
      factorY,
      // Alcance ya no se pregunta al usuario: toda calibración aplica a todos los planos del
      // proyecto. Mantener el campo calGlobal=true para no romper `globalCal` / `Usar calibración
      // previa` en PlanosTab (PlanosTab.tsx:289-298), que filtra por calGlobal===true.
      calGlobal: true,
      definedScale,
    });

    showToast('Configuración guardada', 'ok');
    setSaved(true);
    setHasSaved(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => {
      setSaved(false);
      savedTimerRef.current = null;
    }, 2500);
  };

  return (
    <div
      className="fu"
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {showProtocolo && <ModalProtocolo onClose={() => setShowProtocolo(false)} />}
      {confirmFirstCal && (
        <ModalPrimeraCalibracion
          onConfirm={() => {
            setConfirmFirstCal(false);
            ejecutarGuardado();
          }}
          onCancel={() => setConfirmFirstCal(false)}
        />
      )}
      {toast && (
        <div
          role="alert"
          style={{ ...PlanoConfigurator_S1, background: TOAST_BG[toast.type] || TOAST_BG.ok }}
        >
          {toast.msg}
        </div>
      )}

      <PlanCalibrationControls
        planName={planName}
        zoom={zoom}
        onFitView={fitView}
        cal={{
          origen,
          modoOrigen,
          modoCalX,
          modoCalY,
          lenX,
          lenY,
          factorX,
          factorY,
          scaleM,
          definedScale,
          preScaleM,
        }}
        planNivel={planNivel}
        planId={planId}
        pisos={pisos}
        plans={plans}
        isPdf={isPdf}
        saved={saved}
        hasSaved={hasSaved}
        onUpdateNivel={onUpdateNivel}
        onSetDefinedScale={setDefinedScale}
        onSetPreScale={setPreScaleM}
        onActivarOrigen={activarModoOrigen}
        onSetLenX={setLenX}
        onSetLenY={setLenY}
        onActivarCalX={activarModoCalX}
        onActivarCalY={activarModoCalY}
        onGuardar={guardarConfig}
        onMarcarModificado={() => setHasSaved(false)}
        onSetOrigen={setOrigen}
        onSetFactorX={setFactorX}
        onSetFactorY={setFactorY}
        onSetScaleM={setScaleM}
      >
        {/* Izquierda: visor interactivo */}
        {/* Superficie de dibujo CAD: interacciones de pointer (drag/pan) inherentes al lienzo; la
            alternativa de teclado es el modelo de interacción completo del editor, fuera de alcance. */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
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
            <canvas
              ref={canvRef}
              style={{ position: 'absolute', top: 0, left: 0, display: 'block' }}
            />
          </div>
        </div>
      </PlanCalibrationControls>
    </div>
  );
}

const PlanoConfigurator = React.memo(PlanoConfiguratorBase);
export { PlanoConfigurator };
