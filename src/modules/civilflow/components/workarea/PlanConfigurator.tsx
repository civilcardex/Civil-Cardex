import React, { useState, useRef, useCallback, useEffect } from 'react';
import ModalProtocolo from './ModalProtocol';
import ModalPrimeraCalibracion from './ModalFirstCalibration';
import type { Piso } from '../../lib/shared/projectTypes.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { TOAST_BG, PlanoConfigurator_S1 } from './PlanConfigurator.styles.ts';
import { usePlanCalibration } from './usePlanCalibration.ts';
import { usePlanConfigurationSave } from './usePlanConfigurationSave.ts';
import { PlanCalibrationControls } from './PlanCalibrationControls.tsx';
import { PlanCalibrationCanvas } from './PlanCalibrationCanvas.tsx';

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
   *  entonces un aviso de "primera calibración del proyecto". */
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
  const [showProtocolo, setShowProtocolo] = useState(false);
  const [hasSaved, setHasSaved] = useState(!!existingCal);
  const [toast, setToast] = useState<{ msg: string; type: 'err' | 'ok' | 'warn' } | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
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

  const markModified = useCallback(() => setHasSaved(false), []);

  const {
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
  } = usePlanCalibration({
    planFile,
    existingCal,
    autoOrigen,
    showToast,
    onConfigChanged: markModified,
  });

  const {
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
    setOrigen,
    setFactorX,
    setFactorY,
    setScaleM,
    setDefinedScale,
    setPreScaleM,
    setLenX,
    setLenY,
    activarModoOrigen,
    activarModoCalX,
    activarModoCalY,
  } = cal;

  const { saved, confirmFirstCal, setConfirmFirstCal, guardarConfig, ejecutarGuardado } =
    usePlanConfigurationSave({
      planId,
      planNivel,
      origen,
      scaleM,
      preScaleM,
      factorX,
      factorY,
      definedScale,
      esPrimeraCalibracion,
      showToast,
      onSaveConfig,
      onMarkSaved: () => setHasSaved(true),
    });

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
        onMarcarModificado={markModified}
        onSetOrigen={setOrigen}
        onSetFactorX={setFactorX}
        onSetFactorY={setFactorY}
        onSetScaleM={setScaleM}
      >
        {/* Izquierda: visor interactivo */}
        <PlanCalibrationCanvas
          overlayContRef={overlayContRef}
          pdfCanvRef={pdfCanvRef}
          pageWRef={pageWRef}
          pageHRef={pageHRef}
          zoom={zoom}
          offset={offset}
          panning={panning}
          loading={loading}
          imgLoaded={imgLoaded}
          isPdf={isPdf}
          cal={cal}
          cursorPos={cursorPos}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
        />
      </PlanCalibrationControls>
    </div>
  );
}

const PlanoConfigurator = React.memo(PlanoConfiguratorBase);
export { PlanoConfigurator };
