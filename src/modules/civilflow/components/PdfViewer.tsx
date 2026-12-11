/* eslint-disable no-empty */
/**
 * Orquestador del visor de planos: monta el motor (usePdfViewerEngine) y conecta las piezas
 * extraídas en components/pdfViewer/ — persistencia (useViewerPersistence), puente motor↔React
 * (useEngineBridge), menú contextual (useViewerMenus), undo/fit (useViewerShortcuts) y el DOM
 * (ViewerStage). El ORDEN de los efectos de este archivo es el mismo que cuando era el monolito:
 * no reordenar sin repro de visor (la cámara, el re-base de escala y el ciclo de guardado
 * dependen de esa secuencia).
 *
 * Ejemplo: el usuario traza un ramal → el motor emite onDirty → useViewerPersistence marca
 * sucio y persiste el snapshot; 1.5 s después el autosave sube a BD y la franja del toolbar
 * pasa a "Guardado".
 */
import { memo, useState, useRef, useEffect, useCallback, useMemo, type CSSProperties } from 'react';
import { usePlanLoadSwitch } from './pdfViewer/usePlanLoadSwitch.ts';
import { useViewerResponsive } from './pdfViewer/useViewerResponsive.ts';
import PlanoEngine, { type ElementItem } from '../lib/PlanoEngine/PlanoEngine.ts';
import type { ProbedElement } from './pdfViewer/tramoEditor/context.ts';
import type { Piso } from '../lib/shared/projectTypes.ts';
import type { PlanItem } from '../context/PlansContext.tsx';
import { useViewerSelectionState } from './pdfViewer/useViewerSelectionState.ts';
import { useProject } from '../context/ProjectContext.tsx';
import { usePlans } from '../context/PlansContext.tsx';
import {
  writeSanDrawingSync,
  writeHydroDrawingSync,
  setSyncLoadedLiveIds,
} from '../utils/drawingSync.ts';
import { useActiveNetState } from './pdfViewer/useActiveNetState.ts';
import { useDmuroRciInjection } from './pdfViewer/useDmuroRciInjection.ts';
import { useMaterialRciInjection } from './pdfViewer/useMaterialRciInjection.ts';
import { ScaleText, PlanoAsocInfo } from './pdfViewer/viewerInfoPanels.tsx';
import { useCloseViewer } from './pdfViewer/useCloseViewer.ts';
import { RciCloseSummaryModal } from './pdfViewer/RciCloseSummaryModal.tsx';
import type { IncidenciaRci } from './pdfViewer/closeValidation.ts';

import { emitAparatosClear, EV_STORAGE } from '../utils/fixtureEvents.ts';

import { useNetVisibilityState } from './pdfViewer/useNetVisibilityState.ts';
import { useViewerDialogs } from './pdfViewer/useViewerDialogs.ts';
import { useViewerToolbarActions } from './pdfViewer/useViewerToolbarActions.ts';
import { usePdfViewerEngine } from './pdfViewer/PdfViewerEngineInit.ts';
import { applyAccesorioPlacement } from './pdfViewer/fittingPlacement.ts';
import { useSessionVisorPrefs } from './pdfViewer/useSessionViewerPrefs.ts';
import { useNetColorsInit } from './pdfViewer/useNetColorsInit.ts';
import { useActiveNetsVisibility } from './pdfViewer/useActiveNetsVisibility.ts';
import { useFloorRamales } from './pdfViewer/useFloorRamales.ts';
import { useTrazosLoader } from './pdfViewer/useStrokesLoader.ts';
import { useKeyboardShortcuts } from './pdfViewer/useKeyboardShortcuts.ts';
import { useViewerPersistence } from './pdfViewer/useViewerPersistence.ts';
import { useEngineBridge } from './pdfViewer/useEngineBridge.ts';
import { useViewerMenus } from './pdfViewer/useViewerMenus.ts';
import { useViewerShortcuts } from './pdfViewer/useViewerShortcuts.ts';
import { ViewerStage, LEFT_COLLAPSED_WIDTH } from './pdfViewer/ViewerStage.tsx';
import { usePuedeEditar } from '../../../components/shared/WriteGuard.tsx';

const PdfViewer_EMPTY_PISOS: Piso[] = [];

interface PdfViewerProps {
  files: Array<{ id: number; file: File }>;
  /** Avisa a la página si el visor ya pintó (lámina + trazos + cámara en sitio). */
  onLoadingChange?: (loading: boolean) => void;
  activeIndex: number;
  onSelectPlan: (idx: number) => void;
  pisos?: Piso[];
  planos?: PlanItem[];
  activeNetworks: Set<string>;
  onReady?: () => void;
}

const leftSidebarStyle: CSSProperties = {
  width: 180,
  flexShrink: 0,
  display: 'flex',
  flexDirection: 'column',
  background: '#14161a',
  borderRight: '1px solid #3a494a',
  overflowY: 'auto',
  overflowX: 'hidden',
};
const rightSidebarStyle: CSSProperties = {
  width: 210,
  flexShrink: 0,
  display: 'flex',
  flexDirection: 'column',
  background: '#14161a',
  borderLeft: '1px solid #3a494a',
  overflowY: 'auto',
  overflowX: 'hidden',
  transition: 'opacity 0.2s',
};

function PdfViewer_({
  files,
  activeIndex,
  onSelectPlan,
  pisos = PdfViewer_EMPTY_PISOS,
  planos = [],
  activeNetworks,
  onReady,
  onLoadingChange,
}: PdfViewerProps) {
  const { mats, proy } = useProject();
  const planosCtx = usePlans();
  // H-03: permiso de edición del workspace (true si el visor no está bajo WriteGuard).
  const puedeEditar = usePuedeEditar();
  const plansRef = useRef(planosCtx.plans);
  useEffect(() => {
    plansRef.current = planosCtx.plans;
  }, [planosCtx.plans]);
  const syncDrawings = useCallback(() => {
    // Guard del GC: los ids VIVOS del engine del piso cargado — sin esto, una caché local
    // vieja del piso activo hacía que el GC borrara claves de aparatos/hidro existentes
    // (orig. usuario: recargar reseteaba las UDs del piso 2 a 0).
    const eng = engineRef.current;
    if (eng?._loadedPlanId) {
      setSyncLoadedLiveIds(String(eng._loadedPlanId), [
        ...eng.ramales.flatMap((r) => [r.id, r.label].filter(Boolean) as string[]),
        ...eng.bajantes.flatMap((b) => [b.id, b.code].filter(Boolean) as string[]),
        ...eng.areas.flatMap((a) => [a.id, a.label].filter(Boolean) as string[]),
      ]);
    }
    try {
      writeSanDrawingSync(plansRef.current);
    } catch {}
    try {
      writeHydroDrawingSync(plansRef.current);
    } catch {}
  }, []);
  // Estado responsive del visor centralizado (umbrales 768/1024 + colapso al cruzar 1024).
  const { isMobile, isNarrow, leftCollapsed, setLeftCollapsed, rightCollapsed, setRightCollapsed } =
    useViewerResponsive();

  const dynamicLeftStyle: CSSProperties = useMemo(
    () => ({
      ...leftSidebarStyle,
      width: leftCollapsed ? LEFT_COLLAPSED_WIDTH : 180,
      borderRight: '1px solid #3a494a',
      overflowX: 'hidden',
      overflowY: 'auto',
      scrollbarGutter: 'stable',
      transition: 'width 0.2s ease, border-right 0.2s ease',
    }),
    [leftCollapsed],
  );

  const dynamicRightStyle: CSSProperties = useMemo(
    () => ({
      ...rightSidebarStyle,
      width: rightCollapsed ? 0 : 210,
      borderLeft: rightCollapsed ? 'none' : '1px solid #3a494a',
      overflow: rightCollapsed ? 'hidden' : 'auto',
      transition: 'width 0.2s ease, border-left 0.2s ease',
    }),
    [rightCollapsed],
  );

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Mensajes del motor (ancla del cursor por teclado, resultado de un trazo) en una región
  // viva: antes onStatus era noop y un usuario de lector de pantalla no recibía nada (H-04).
  const [mensajeMotor, setMensajeMotor] = useState('');
  const onStatusMotor = useCallback((msg: string) => setMensajeMotor(msg), []);
  // El overlay de página espera a este aviso: el spinner vive hasta que el visor pintó de verdad.
  const onLoadingChangeRef = useRef(onLoadingChange);
  onLoadingChangeRef.current = onLoadingChange;
  useEffect(() => {
    onLoadingChangeRef.current?.(loading);
  }, [loading]);
  const { tool, setTool, tipoTramo, setTipoTramo, snapOn, setSnapOn, gridOn, setGridOn } =
    useSessionVisorPrefs();
  // (init lazy + sincronía de activeNet extraídos a useActiveNetState — verbatim)
  const [activeNet, setActiveNet] = useActiveNetState(activeNetworks);

  const [scaleM, setScaleM] = useState('0.5');
  const [selectedNivel, setSelectedNivel] = useState<number | null>(null);
  const syncedNivelForIdRef = useRef<string | number | null>(null);

  const [selElement, setSelElement] = useState<ProbedElement | null>(null);
  const [drawnElements, setDrawnElements] = useState<ElementItem[]>([]);
  const [diamSel, setDiamSel] = useState<Record<string, string>>({});
  const [gasMatSel, setGasMatSel] = useState<Record<string, string>>({});
  const [pendSel, setPendSel] = useState<Record<string, number>>({});
  const [pendInput, setPendInput] = useState('');
  const [textOverlay, setTextOverlay] = useState<{
    x: number;
    y: number;
    value: string;
    cb: (text: string) => void;
  } | null>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  const activeNetRef = useRef(activeNet);
  useEffect(() => {
    activeNetRef.current = activeNet;
  }, [activeNet]);
  const activeNetworksRef = useRef(activeNetworks);
  useEffect(() => {
    activeNetworksRef.current = activeNetworks;
  }, [activeNetworks]);

  const currentFile = files[activeIndex]?.file;
  const currentId = files[activeIndex]?.id;
  const currentIdRef = useRef(currentId);
  useEffect(() => {
    currentIdRef.current = currentId;
  }, [currentId]);

  const engineRef = useRef<PlanoEngine | null>(null);
  const cerrandoRef = useRef(false);
  const loadingPlanRef = useRef(false);
  const cwRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const { lowerFloorsRamales, upperFloorGroup } = useFloorRamales({
    selElement,
    selectedNivel,
    pisos,
    plans: planosCtx.plans,
    activeNet,
    engineRef,
    currentIdRef,
  });

  useEffect(() => {
    /* Las GUÍAS son anotaciones neutrales (ped. usuario): seleccionarlas NO cambia la red
     * activa — su menú resuelve la red en vivo según lo que cruzan (effectiveNet). Sin esto,
     * una guía dibujada con af activa mandaba el selector a af en cada selección.
     * Estructural: es guía si su id vive en engine.guideLines (no sniffing del prefijo del id). */
    const esGuia =
      !!selElement && !!engineRef.current?.guideLines.some((g) => g.id === selElement.id);
    if (selElement?.net && !esGuia) setActiveNet(selElement.net);
    if (selElement?.id) {
      // Seleccionar la propia línea guía (para su menú contextual de rotar/crear-ramal) no debe
      // sacar al usuario del modo guía — de lo contrario la barra lateral bloqueada reaparece en
      // cuanto interactúa con algo mientras la herramienta está activa.
      if (
        engineRef.current &&
        engineRef.current.tool !== 'sel' &&
        engineRef.current.tool !== 'guide'
      )
        engineRef.current.setTool('sel');
      if (tool !== 'sel' && tool !== 'guide') setTool('sel');
    }
    // setActiveNet es el setState del hook (identidad estable).
  }, [selElement, tool, setTool, setActiveNet]);

  // El límite a muro se sincroniza con el riesgo del piso activo y requiere su separación S.
  useDmuroRciInjection(engineRef, currentId);
  /* Material/Ø de ramales rci desde Hidráulica → canvas vivo (ped. usuario 2026-11-21). */
  useMaterialRciInjection(engineRef, currentId);

  useEffect(() => {
    if (currentId == null) return;
    if (syncedNivelForIdRef.current === currentId) return;
    syncedNivelForIdRef.current = currentId;
    const pl = planos.find((p) => p.id === currentId);
    if (pl && (pl.nivel ?? null) !== (selectedNivel ?? null)) {
      setSelectedNivel(pl.nivel ?? null);
    }
  }, [currentId, planos, selectedNivel]);

  const loadTrazosForPlan = useTrazosLoader({
    plansRef,
    activeNetRef,
    setActiveNet,
    setScaleM,
  });

  // ── Persistencia: autosave 1.5s, snapshot en cada onDirty, sweep, franja de error de guardado.
  // (useSaveStatusBanner vivía tras el efecto de syncEngine; sus 4 listeners son de eventos
  // globales asíncronos y sin co-oyentes en el visor: registrarlos antes no cambia nada.)
  const { onDirtyHandler, saveStatus, doSave, autoSaveTimerRef, suprimirPorBorrado, bdError } =
    useViewerPersistence({
      engineRef,
      currentIdRef,
      loadingPlanRef,
      activeNetRef,
      syncDrawings,
      plans: planosCtx.plans,
      setDrawnElements,
      setSelElement,
      setDiamSel,
    });

  // ── Puente motor↔React: handlers que el motor invoca + syncEngine (elecciones UI → motor).
  const { onDeleteHandler, onSelectHandler, onAlertHandler, syncEngine } = useEngineBridge({
    engineRef,
    syncDrawings,
    suprimirPorBorrado,
    setSelElement,
    tool,
    activeNet,
    tipoTramo,
    snapOn,
    gridOn,
    mats,
    diamSel,
    materialProyecto:
      proy[
        (activeNet === 'vent' ? 'mat_ven' : `mat_${activeNet}`) as keyof typeof proy
      ]?.toString(),
    selectedNivel,
    pisos,
    puedeEditar,
  });

  const onRequestTextCb = useCallback((x: number, y: number, cb: (text: string) => void) => {
    setTextOverlay({ x, y, value: '', cb });
    const t = setTimeout(() => textInputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  // ── Estado del menú contextual (clic derecho) ──
  const { contextMenuState, setContextMenuState, contextMenuCbRef } = useViewerMenus({
    engineRef,
    selElement,
  });

  const {
    confirmState,
    setConfirmState,
    accesorioModal,
    setAccesorioModal,
    onAccesorioModalHandler,
    teeDecision,
    setTeeDecision,
    onTeeDecisionHandler,
    triggerConfirm,
  } = useViewerDialogs(engineRef as React.RefObject<PlanoEngine | null>);

  // Decisión ÚNICA de la unión rci (Red Contra Incendio) ambigua: resolverTeeRci aplica la
  // elección en el motor (parte el tronco elegido o deja sin conectar) y cierra el diálogo.
  const onTeeRciElegir = useCallback(
    (indice: number) => {
      engineRef.current?.resolverTeeRci(indice);
      setTeeDecision((prev) => ({ ...prev, isOpen: false }));
    },
    [engineRef, setTeeDecision],
  );

  // Grosor de líneas (slider bajo la barra de redes): factor multiplicador de todos los
  // lineWidth del dibujo, persistido por plano (cf_planos.line_width vía serializeWork).
  const [lineWidthScale, setLineWidthScale] = useState(1);
  const { engineReady, hayRasterEnVuelo } = usePdfViewerEngine({
    currentFile,
    files,
    currentId,
    currentIdRef,
    cwRef,
    drawCanvasRef,
    pdfCanvasRef,
    onStatus: onStatusMotor,
    onDirty: onDirtyHandler,
    onSelect: onSelectHandler,
    onDelete: onDeleteHandler,
    onToolChange: setTool,
    onRequestText: onRequestTextCb,
    onAlert: onAlertHandler,
    onAccesorioModal: onAccesorioModalHandler,
    onTeeDecision: onTeeDecisionHandler,
    setActiveNet,
    setScaleM,
    setLoading,
    setError,
    onReady,
    engineRef: engineRef as React.MutableRefObject<PlanoEngine | null>,
    loadingPlanRef,
  });

  // Handler de la selección en el modal de accesorios — actualiza el accesorio del ramal en el
  // motor + hidroData
  const onAccesorioSelected = useCallback(
    (ramalId: string, point: number[], _net: string, accId: string) => {
      const eng = engineRef.current;
      if (!eng) return;
      const updated = applyAccesorioPlacement(eng, ramalId, point, accId, onAlertHandler);
      if (updated && typeof window !== 'undefined') {
        // Refrescar la barra lateral
        emitAparatosClear();
        setSelElement({ ...updated } as never);
      }
    },
    [onAlertHandler],
  );

  useEffect(() => {
    const v = engineRef.current?.lineWidthScale;
    if (v && v > 0) setLineWidthScale(v);
  }, [engineReady, engineRef]);
  useEffect(() => {
    if (engineRef.current && engineReady && contextMenuCbRef.current)
      engineRef.current.onContextMenu(contextMenuCbRef.current);
    // contextMenuCbRef añadido: ref estable (identidad fija) — sin cambio de conducta.
  }, [engineReady, engineRef, contextMenuCbRef]);

  useEffect(() => {
    if (engineRef.current) engineRef.current.activeNetworks = activeNetworks;
  }, [activeNetworks, engineReady]);

  useNetColorsInit();

  // Cambio de PISO en vuelo: velo translúcido sobre el canvas (el overlay grande solo corre
  // en la primera entrada). Estado espejo de loadingPlanRef — lo pide usePlanLoadSwitch.
  const [cambioPiso, setCambioPiso] = useState(false);
  const handleCambioPiso = useCallback((v: boolean) => setCambioPiso(v), []);

  usePlanLoadSwitch({
    engineRef,
    engineReady,
    currentId,
    currentIdRef,
    loadTrazosForPlan,
    syncDrawings,
    autoSaveTimerRef,
    loadingPlanRef,
    onCambioPiso: handleCambioPiso,
    hayRasterEnVuelo,
    activeNetRef,
    activeNetworksRef,
    setActiveNet,
    setScaleM,
  });

  const prevActiveNetForSel = useRef(activeNet);
  useEffect(() => {
    if (activeNet === prevActiveNetForSel.current) return;
    prevActiveNetForSel.current = activeNet;
    if (engineRef.current && !loadingPlanRef.current) {
      // Al cambiar de red, una selección de OTRA red se limpia — nunca se auto-selecciona un
      // elemento de la red nueva (antes se precargaba el ÚLTIMO ramal de la red, que en AF era
      // el tramo auto-creado por el split de la tee: el sidebar mostraba ese ramal "seleccionado"
      // sin que el usuario tocara nada, y volvía a aparecer tras deseleccionar).
      const eng = engineRef.current;
      const sel = eng.getSelected() as { net?: string } | null;
      if (sel && sel.net !== activeNet) {
        eng.selId = null;
        eng._emitSelect(null);
        eng.scheduleRender();
      }
    }
  }, [activeNet]);

  useEffect(() => {
    syncDrawings();
  }, [planosCtx.plans, currentId, activeNet, syncDrawings]);
  useEffect(() => {
    window.addEventListener(EV_STORAGE, syncDrawings);
    return () => window.removeEventListener(EV_STORAGE, syncDrawings);
  }, [syncDrawings]);
  // Nota: el listener `civilflow_diametro_validation` vive en GlobalAlertDialog en la
  // raíz de la app — permanece montado entre cambios de ruta para que las ediciones de la tabla
  // de diseño siempre muestren su alerta, no solo cuando el visor de PDF está en pantalla.

  const { finalVisibleNets, recolectoraActive, rejillasActive } =
    useActiveNetsVisibility(activeNetworks);

  const { handleUndo, handleRedo, handleFit, handleRotateLabel } = useViewerShortcuts({
    engineRef,
    setSelElement,
    setContextMenuState,
  });

  const { handleClear, handleClearGuides, handleSave, handleSnapToggle, handleGridToggle } =
    useViewerToolbarActions({
      engineRef: engineRef as React.RefObject<PlanoEngine | null>,
      activeNet,
      setSelElement: setSelElement as (el: ProbedElement | null) => void,
      triggerConfirm,
      doSave,
      autoSaveTimerRef,
      setSnapOn,
      setGridOn,
    });

  const handleUpdateSel = useCallback(
    (field: string, value: unknown) => {
      if (!engineRef.current || !selElement) return;
      const fields = { [field]: value };
      engineRef.current.updateSelected(fields);
      setSelElement({ ...selElement, [field]: fields[field] });
      engineRef.current.render();
    },
    [engineRef, selElement, setSelElement],
  );

  // Redes ocultas/bloqueadas: estado + persistencia + toggles + restore + prune viven en
  // pdfViewer/useNetVisibilityState (preferencia de dispositivo, no datos del proyecto).
  const { hiddenNets, lockedNets, handleToggleHidden, handleToggleLocked, handleSelectNet } =
    useNetVisibilityState({
      engineRef,
      engineReady,
      finalVisibleNets,
      activeNet,
      setActiveNet,
    });

  useEffect(() => {
    syncEngine();
  }, [syncEngine]);

  const prevResetKey = useRef('');
  const resetKey = activeNet + '|' + tipoTramo;
  useEffect(() => {
    if (resetKey === prevResetKey.current) return;
    prevResetKey.current = resetKey;
    if (engineRef.current) engineRef.current.setPadreTributario(null);
  }, [resetKey]);

  useKeyboardShortcuts({ setSnapOn, setTool, setTipoTramo, setGridOn, engineRef, puedeEditar });

  // El motor también respeta el solo-lectura por su cuenta (teclas y clics de dibujo): la
  // UI bloquea los controles y el motor cierra cualquier vía que quedara abierta.
  useEffect(() => {
    if (engineRef.current) engineRef.current._soloLectura = !puedeEditar;
  }, [puedeEditar, engineReady, engineRef]);

  useViewerSelectionState({
    engineRef,
    activeNet,
    selElement,
    pendSel,
    setDiamSel,
    setPendInput,
    setDrawnElements,
  });
  useEffect(() => {
    const c = drawCanvasRef.current;
    if (c) c.style.cursor = tool === 'pan' ? 'grab' : tool === 'sel' ? 'default' : 'crosshair';
  }, [tool]);

  // COTA seleccionada (orig. usuario): sin paneles — la cota no tiene datos hidráulicos
  // ni aparatos; se ocultan TramoEditor y AparatosPanel.
  const esCotaSel = (() => {
    const sel = selElement as { id?: string; tipo?: string } | null;
    return !!sel && !sel.tipo && String(sel.id ?? '').startsWith('D');
  })();
  // Área de sector del módulo Rejillas (NTC 3631): rejillas activa + área dibujada con la
  // pestaña Gas — habilita aparatos de gasodomésticos en el panel derecho.
  const esAreaRejillas =
    !!selElement &&
    rejillasActive &&
    !!selElement.id?.startsWith('AR') &&
    (selElement as { net?: string }).net === 'gas';
  const rightSidebarOpacity = useMemo(
    () => ({
      opacity: !selElement ? 0.35 : 1,
      pointerEvents: !selElement ? ('none' as const) : ('auto' as const),
      transition: 'opacity 0.2s',
    }),
    [selElement],
  );
  // (memos de escala y tarjeta del plano asociado extraídos a viewerInfoPanels — verbatim)
  const scaleText = <ScaleText selectedNivel={selectedNivel} planos={planos} scaleM={scaleM} />;

  const planoAsocInfo = <PlanoAsocInfo selectedNivel={selectedNivel} planos={planos} />;

  // Cierre del visor (hook useCloseViewer — verbatim: prefetch con tope, validación y navegación).
  // RCI: si revisarRciCierre halla incidencias, el hook las entrega aquí y NO guarda ni navega.
  const [incidenciasRci, setIncidenciasRci] = useState<IncidenciaRci[] | null>(null);
  const handleCerrarVisor = useCloseViewer({
    cerrandoRef,
    engineRef,
    planos,
    onAlertHandler,
    handleSave,
    onIncidenciasRci: setIncidenciasRci,
  });

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite">
        {mensajeMotor}
      </div>
      <ViewerStage
        finalVisibleNets={finalVisibleNets}
        activeNet={activeNet}
        hiddenNets={hiddenNets}
        lockedNets={lockedNets}
        handleSelectNet={handleSelectNet}
        handleToggleHidden={handleToggleHidden}
        handleToggleLocked={handleToggleLocked}
        scaleText={scaleText}
        onCloseNetworkBar={handleCerrarVisor}
        lineWidthScale={lineWidthScale}
        setLineWidthScale={setLineWidthScale}
        isMobile={isMobile}
        isNarrow={isNarrow}
        leftCollapsed={leftCollapsed}
        rightCollapsed={rightCollapsed}
        setLeftCollapsed={setLeftCollapsed}
        setRightCollapsed={setRightCollapsed}
        dynamicLeftStyle={dynamicLeftStyle}
        dynamicRightStyle={dynamicRightStyle}
        saveStatus={saveStatus}
        bdError={bdError}
        tool={tool}
        tipoTramo={tipoTramo}
        setTipoTramo={setTipoTramo}
        snapOn={snapOn}
        gridOn={gridOn}
        setTool={setTool}
        currentFile={currentFile}
        recolectoraActive={recolectoraActive}
        handleSnapToggle={handleSnapToggle}
        handleGridToggle={handleGridToggle}
        handleFit={handleFit}
        handleSave={handleSave}
        handleUndo={handleUndo}
        handleRedo={handleRedo}
        handleClear={handleClear}
        handleClearGuides={handleClearGuides}
        engineRef={engineRef}
        cwRef={cwRef}
        containerRef={containerRef}
        pdfCanvasRef={pdfCanvasRef}
        drawCanvasRef={drawCanvasRef}
        error={error}
        loading={loading}
        cambioPiso={cambioPiso}
        selectedNivel={selectedNivel}
        pisos={pisos}
        planos={planos}
        textOverlay={textOverlay}
        setTextOverlay={setTextOverlay}
        textInputRef={textInputRef}
        contextMenuState={contextMenuState}
        setContextMenuState={setContextMenuState}
        selElement={selElement}
        setSelElement={setSelElement}
        lowerFloorsRamales={lowerFloorsRamales}
        upperFloorGroup={upperFloorGroup}
        planosCtx={planosCtx}
        mats={mats}
        setDiamSel={setDiamSel}
        triggerConfirm={triggerConfirm}
        confirmState={confirmState}
        setConfirmState={setConfirmState}
        accesorioModal={accesorioModal}
        setAccesorioModal={setAccesorioModal}
        onAccesorioSelected={onAccesorioSelected}
        teeDecision={teeDecision}
        onTeeRciElegir={onTeeRciElegir}
        rightSidebarOpacity={rightSidebarOpacity}
        rejillasActive={rejillasActive}
        esCotaSel={esCotaSel}
        esAreaRejillas={esAreaRejillas}
        currentId={currentId}
        currentIdRef={currentIdRef}
        setSelectedNivel={setSelectedNivel}
        onSelectPlan={onSelectPlan}
        planoAsocInfo={planoAsocInfo}
        diamSel={diamSel}
        gasMatSel={gasMatSel}
        setGasMatSel={setGasMatSel}
        pendSel={pendSel}
        setPendSel={setPendSel}
        pendInput={pendInput}
        setPendInput={setPendInput}
        handleUpdateSel={handleUpdateSel}
        handleRotateLabel={handleRotateLabel}
        loadingPlanRef={loadingPlanRef}
        drawnElements={drawnElements}
      />
      {/* Resumen RCI del cierre (ped. usuario 2026-12-03): «Editar dibujo» solo cierra el modal. */}
      {incidenciasRci && (
        <RciCloseSummaryModal
          incidencias={incidenciasRci}
          onClose={() => setIncidenciasRci(null)}
        />
      )}
    </>
  );
}

const PdfViewer = memo(PdfViewer_);
export default PdfViewer;
