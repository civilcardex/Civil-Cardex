import type {
  CSSProperties,
  Dispatch,
  MutableRefObject,
  ReactNode,
  RefObject,
  SetStateAction,
} from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '../../../../hooks/useMediaQuery.ts';
import { hitDelSeleccionado } from './drawingElementContextMenu/menuHit.ts';
import { rociadorFluye } from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import {
  EV_PLAN_LOADED,
  EV_RCI_VIVO_SAVED,
  EV_STORAGE,
  EV_TRAZOS_SAVED,
  emitRciVivoSaved,
  trazosSavedDe,
} from '../../utils/fixtureEvents.ts';
import { RCI_ESTADO_VIVO_KEY, VISOR_ACTIVE_PLAN_ID_KEY } from '../../constants/storage-keys.ts';
import {
  getActiveProyectoId,
  loadFromStorage,
  saveToStorage,
} from '../../services/storageService.ts';
import { loadRciDatos } from '../../services/projectDataService.ts';
import {
  escribirSl,
  faltaGabineteDibujado,
  fusionarEspejoRci,
  leerEstadoRci,
  type RciStripLectura,
} from './rciStripState.ts';
import type { RciState } from '../../lib/rci/types.ts';
import { ViewerDrawingActions } from './ViewerDrawingActions.tsx';
import type { ElementItem } from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement, PlanoNet } from '../../lib/PlanoEngine/PlanoState.ts';
import type { Piso } from '../../lib/shared/projectTypes.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { MaterialItem } from '../../context/ProjectContext.tsx';
import type {
  ContextMenuState,
  LowerFloorRamales,
  ProbedElement,
} from './drawingElementContextMenu/context.ts';
import type { ConfirmState, AccesorioModalState, TeeDecisionState } from './useViewerDialogs.ts';
import PdfViewerToolbar, { STATUS } from './PdfViewerToolbar.tsx';
import PdfViewerNetworkBar from './PdfViewerNetworkBar.tsx';
import PdfCanvas from './PdfCanvas.tsx';
import { ViewerMobileChrome } from './ViewerMobileChrome.tsx';
import TextInputOverlay from './TextInputOverlay.tsx';
import DrawingElementContextMenu from './drawingElementContextMenu';
import { ConfirmModal } from '../../../../components/shared/ConfirmModal.tsx';
import AccesorioModal from './FittingModal.tsx';
import { RciTeeDecisionModal } from './RciTeeDecisionModal.tsx';
import { PdfViewerRightSidebar } from './PdfViewerRightSidebar.tsx';
import { usePuedeEditar } from '../../../../components/shared/WriteGuard.tsx';

/**
 * El escenario del visor: barra de redes, control de grosor, sidebars, canvas del PDF, diálogos
 * y botones de colapso — el DOM exacto que vivía en el return de PdfViewer, ahora recibiendo
 * todo por props. Solo presentación: los handlers se definen en el orquestador.
 *
 * Ejemplo: el clic en "◀" del borde derecho llama a setRightCollapsed(true) del orquestador,
 * que recomputa dynamicRightStyle y la sidebar se pliega igual que siempre.
 */
interface ViewerStageProps {
  // ── Barra de redes ──
  finalVisibleNets: PlanoNet[];
  activeNet: string;
  hiddenNets: Set<string>;
  lockedNets: Set<string>;
  handleSelectNet: (id: string) => void;
  handleToggleHidden: (id: string) => void;
  handleToggleLocked: (id: string) => void;
  scaleText: ReactNode;
  /** Cierre del visor (prefetch + validación + guardado) — vive en el orquestador. */
  onCloseNetworkBar: () => void;
  // ── Grosor de líneas ──
  lineWidthScale: number;
  setLineWidthScale: Dispatch<SetStateAction<number>>;
  // ── Layout / responsive ──
  isMobile: boolean;
  isNarrow: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  setLeftCollapsed: Dispatch<SetStateAction<boolean>>;
  setRightCollapsed: Dispatch<SetStateAction<boolean>>;
  dynamicLeftStyle: CSSProperties;
  dynamicRightStyle: CSSProperties;
  // ── Guardado ──
  saveStatus: string;
  bdError: string | null;
  // ── Toolbar ──
  tool: string;
  tipoTramo: string;
  setTipoTramo: Dispatch<SetStateAction<string>>;
  snapOn: boolean;
  gridOn: boolean;
  setTool: Dispatch<SetStateAction<string>>;
  currentFile: File;
  recolectoraActive: boolean;
  handleSnapToggle: () => void;
  handleGridToggle: () => void;
  handleFit: () => void;
  handleSave: () => void;
  handleUndo: () => void;
  handleRedo: () => void;
  handleClear: () => void;
  handleClearGuides: () => void;
  // ── Canvas / motor ──
  engineRef: MutableRefObject<PlanoEngine | null>;
  cwRef: RefObject<HTMLDivElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  pdfCanvasRef: RefObject<HTMLCanvasElement | null>;
  drawCanvasRef: RefObject<HTMLCanvasElement | null>;
  error: string | null;
  loading: boolean;
  cambioPiso: boolean;
  selectedNivel: number | null;
  pisos: Piso[];
  planos: PlanItem[];
  // ── Overlays y diálogos ──
  textOverlay: { x: number; y: number; value: string; cb: (text: string) => void } | null;
  setTextOverlay: Dispatch<
    SetStateAction<{ x: number; y: number; value: string; cb: (text: string) => void } | null>
  >;
  textInputRef: RefObject<HTMLInputElement | null>;
  contextMenuState: ContextMenuState | null;
  setContextMenuState: Dispatch<SetStateAction<ContextMenuState | null>>;
  selElement: ProbedElement | null;
  setSelElement: Dispatch<SetStateAction<ProbedElement | null>>;
  lowerFloorsRamales: LowerFloorRamales[];
  upperFloorGroup: LowerFloorRamales | null;
  planosCtx: { plans: PlanItem[] };
  mats: Record<string, MaterialItem[]>;
  setDiamSel: Dispatch<SetStateAction<Record<string, string>>>;
  triggerConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string,
  ) => void;
  confirmState: ConfirmState;
  setConfirmState: Dispatch<SetStateAction<ConfirmState>>;
  accesorioModal: AccesorioModalState;
  setAccesorioModal: Dispatch<SetStateAction<AccesorioModalState>>;
  onAccesorioSelected: (ramalId: string, point: number[], _net: string, accId: string) => void;
  /** Decisión ÚNICA de la unión rci (Red Contra Incendio) ambigua (punto resaltado). */
  teeDecision: TeeDecisionState;
  onTeeRciElegir: (indice: number) => void;
  // ── Sidebar derecha ──
  rightSidebarOpacity: CSSProperties;
  rejillasActive: boolean;
  esCotaSel: boolean;
  esAreaRejillas: boolean;
  currentId: number;
  currentIdRef: RefObject<string | number | undefined>;
  setSelectedNivel: Dispatch<SetStateAction<number | null>>;
  onSelectPlan: (idx: number) => void;
  planoAsocInfo: ReactNode;
  diamSel: Record<string, string>;
  gasMatSel: Record<string, string>;
  setGasMatSel: Dispatch<SetStateAction<Record<string, string>>>;
  pendSel: Record<string, number>;
  setPendSel: Dispatch<SetStateAction<Record<string, number>>>;
  pendInput: string;
  setPendInput: Dispatch<SetStateAction<string>>;
  handleUpdateSel: (field: string, value: unknown) => void;
  handleRotateLabel: () => void;
  loadingPlanRef: MutableRefObject<boolean>;
  drawnElements: ElementItem[];
}

const mainContainerStyle: CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  background: '#111317',
  border: '1px solid #3a494a',
  overflow: 'hidden',
};
const PdfViewer_S4: CSSProperties = {
  width: '100%',
  padding: '5px 8px',
  background: '#1e2024',
  border: '1px solid #3a494a',
  borderRadius: 3,
  color: '#e2e2e8',
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  cursor: 'pointer',
};
const PdfViewer_S5: CSSProperties = {
  position: 'absolute',
  top: '50%',
  transform: 'translateY(-50%)',
  zIndex: 40,
  width: 16,
  height: 24,
  background: '#14161a',
  border: '1px solid #3a494a',
  color: '#22c55e',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 0,
  fontSize: 12,
} as const;
// Barra izquierda colapsada conserva una franja estrecha de iconos (herramientas + snap +
// acciones) en vez de desaparecer a 0 — coherente con el render colapsado de la propia
// toolbar en PdfViewerToolbar.tsx. La usa también el orquestador (ancho de dynamicLeftStyle).
export const LEFT_COLLAPSED_WIDTH = 44;

/** El escenario en sí: pinta el visor completo pieza por pieza con las props de arriba, sin lógica propia (cada clic delega en el handler que trae el orquestador). */
export function ViewerStage(props: ViewerStageProps) {
  const coarsePointer = useMediaQuery('(any-pointer: coarse)');
  const puedeEditar = usePuedeEditar();
  const {
    finalVisibleNets,
    activeNet,
    hiddenNets,
    lockedNets,
    handleSelectNet,
    handleToggleHidden,
    handleToggleLocked,
    scaleText,
    onCloseNetworkBar,
    lineWidthScale,
    setLineWidthScale,
    isMobile,
    isNarrow,
    leftCollapsed,
    rightCollapsed,
    setLeftCollapsed,
    setRightCollapsed,
    dynamicLeftStyle,
    dynamicRightStyle,
    saveStatus,
    bdError,
    tool,
    tipoTramo,
    setTipoTramo,
    snapOn,
    gridOn,
    setTool,
    currentFile,
    recolectoraActive,
    handleSnapToggle,
    handleGridToggle,
    handleFit,
    handleSave,
    handleUndo,
    handleRedo,
    handleClear,
    handleClearGuides,
    engineRef,
    cwRef,
    containerRef,
    pdfCanvasRef,
    drawCanvasRef,
    error,
    loading,
    cambioPiso,
    selectedNivel,
    pisos,
    planos,
    textOverlay,
    setTextOverlay,
    textInputRef,
    contextMenuState,
    setContextMenuState,
    selElement,
    setSelElement,
    lowerFloorsRamales,
    upperFloorGroup,
    planosCtx,
    mats,
    setDiamSel,
    triggerConfirm,
    confirmState,
    setConfirmState,
    accesorioModal,
    setAccesorioModal,
    onAccesorioSelected,
    teeDecision,
    onTeeRciElegir,
    rightSidebarOpacity,
    rejillasActive,
    esCotaSel,
    esAreaRejillas,
    currentId,
    currentIdRef,
    setSelectedNivel,
    onSelectPlan,
    planoAsocInfo,
    diamSel,
    gasMatSel,
    setGasMatSel,
    pendSel,
    setPendSel,
    pendInput,
    setPendInput,
    handleUpdateSel,
    handleRotateLabel,
    loadingPlanRef,
    drawnElements,
  } = props;

  /* ── Franja RCI: S/L del piso activo (solo si el plano es una planta RCI del espejo).
   * El espejo cambia por fuera (pestaña RCI, otra pestaña del navegador, guardado) → se
   * relee en EV_RCI_VIVO_SAVED y al cambiar de piso; los conteos de rociadores releen
   * también en cada autosave de trazos (sembrar/toggle NF pasan por ahí). ── */
  const [rciLectura, setRciLectura] = useState<RciStripLectura | null>(null);
  const [rocCuenta, setRocCuenta] = useState<RocCuenta>({
    dibujados: 0,
    enFlujo: 0,
    gabDibujado: false,
  });
  /** Pisos cuyo espejo ya se intentó sembrar desde la copia persistida (una vez por piso). */
  const rciSembrado = useRef(new Set<string>());

  const planIdActivo = useCallback((): string => {
    const eng = engineRef.current as { _loadedPlanId?: string | number | null } | null;
    const p = eng?._loadedPlanId ?? currentIdRef.current;
    return p != null && String(p) !== ''
      ? String(p)
      : (localStorage.getItem(VISOR_ACTIVE_PLAN_ID_KEY) ?? '');
  }, [engineRef, currentIdRef]);

  const refrescarRci = useCallback(
    (pid?: string) => {
      const planId = pid ?? planIdActivo();
      const lectura = leerEstadoRci(planId);
      setRciLectura(lectura);
      /* Sin fila en el espejo local (proyecto recién abierto, espejo de otro proyecto…) se trae
       * UNA vez la copia persistida y se siembra el espejo: la franja S/L y su edición siguen
       * disponibles. El evento rehace la lectura ya con el espejo escrito. */
      if (!lectura && planId && !rciSembrado.current.has(planId)) {
        const proyectoId = String(getActiveProyectoId() ?? '');
        if (proyectoId) {
          // Reserva mientras carga; si falla se libera para reintentar en el próximo refresco
          // (antes quedaba marcado para siempre y la franja se quedaba sin datos).
          rciSembrado.current.add(planId);
          void loadRciDatos(proyectoId)
            .then((st) => {
              if (!st) {
                rciSembrado.current.delete(planId);
                return;
              }
              // FUSIÓN, no reemplazo: el espejo local puede tener S/L más frescos que la BD
              // (su guardado falló en silencio); solo se añaden los pisos que falten.
              const fusion = fusionarEspejoRci(
                loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null),
                st as RciState,
                new Set(planos.map((pl) => String(pl.id))),
              );
              saveToStorage(RCI_ESTADO_VIVO_KEY, fusion, { sinDiario: true });
              emitRciVivoSaved();
            })
            .catch(() => {
              rciSembrado.current.delete(planId);
            });
        }
      }
      /* Conteo vivo del piso: extremos (inicio/fin) + intermedios (accMed) que matcheen
       * «rociador»; «en flujo» excluye los marcados NF (no participan en el cálculo). */
      const ramales =
        (
          engineRef.current as {
            ramales?: Array<{
              net?: string;
              accesorioInicio?: string;
              accesorioFin?: string;
              accMed?: Record<string, string>;
            }>;
          } | null
        )?.ramales ?? [];
      let dibujados = 0;
      let enFlujo = 0;
      const cuenta = (v: string | undefined): void => {
        if (!v || !/rociador/i.test(v)) return;
        dibujados += 1;
        if (rociadorFluye(v)) enFlujo += 1;
      };
      for (const r of ramales) {
        if (r.net !== 'rci') continue;
        cuenta(r.accesorioInicio);
        cuenta(r.accesorioFin);
        for (const v of Object.values(r.accMed || {})) cuenta(v);
      }
      /* Gabinete dibujado en este plano (solo para avisar en la franja: ninguna info de
       * gabinetes sale del dibujo al estado, ped. usuario 2026-12-10). */
      const bajantes =
        (
          engineRef.current as {
            bajantes?: Array<{ net?: string; tipo?: string }>;
          } | null
        )?.bajantes ?? [];
      const gabDibujado = bajantes.some((b) => b.net === 'rci' && b.tipo === 'gabinete');
      setRocCuenta({ dibujados, enFlujo, gabDibujado });
    },
    [engineRef, planIdActivo, planos],
  );

  useEffect(() => {
    const onVivo = (): void => refrescarRci();
    const onTrazos = (e: Event): void => {
      const d = trazosSavedDe(e);
      /* Sin detalle (emisor antiguo) se invalida amplio; con detalle, solo si es ESTE piso. */
      if (d && String(d.planoId) !== planIdActivo()) return;
      refrescarRci();
    };
    refrescarRci(currentId != null ? String(currentId) : undefined);
    window.addEventListener(EV_RCI_VIVO_SAVED, onVivo);
    window.addEventListener(EV_PLAN_LOADED, onVivo);
    window.addEventListener(EV_STORAGE, onVivo);
    window.addEventListener(EV_TRAZOS_SAVED, onTrazos);
    return () => {
      window.removeEventListener(EV_RCI_VIVO_SAVED, onVivo);
      window.removeEventListener(EV_PLAN_LOADED, onVivo);
      window.removeEventListener(EV_STORAGE, onVivo);
      window.removeEventListener(EV_TRAZOS_SAVED, onTrazos);
    };
  }, [refrescarRci, planIdActivo, currentId]);

  function openSelectedOptions(button: HTMLButtonElement) {
    const engine = engineRef.current;
    const element = engine?.getSelected();
    if (!engine || !element) return;
    const rect = button.getBoundingClientRect();
    setContextMenuState({
      visible: true,
      x: rect.left,
      y: rect.bottom,
      element: element as PlanoElement,
      opener: button,
      /* Dónde se tocó (extremo, cuerpo o fantasma): sin esto el menú omite el selector de
       * aparatos/accesorios y el panel de conexión (ped. usuario 2026-11-25). */
      ...hitDelSeleccionado(engine, element as PlanoElement, engine._lastDown),
    });
  }

  const announceSave =
    bdError || (saveStatus === 'saved' || saveStatus === 'error' ? STATUS[saveStatus].label : '');

  return (
    <div style={mainContainerStyle}>
      <PdfViewerNetworkBar
        nets={finalVisibleNets}
        activeNet={activeNet}
        hiddenNets={hiddenNets}
        lockedNets={lockedNets}
        onSelectNet={handleSelectNet}
        onToggleHidden={handleToggleHidden}
        onToggleLocked={handleToggleLocked}
        scaleText={scaleText}
        onClose={onCloseNetworkBar}
      />

      {/* Grosor de líneas: deslizador que define el grosor de TODAS las líneas y elementos de la
          zona de dibujo (orig. usuario). Persistido por plano vía serializeWork → cf_planos. */}
      <div
        style={{
          height: 30,
          flexShrink: 0,
          background: '#14161a',
          borderBottom: '1px solid #2a3435',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 12px',
        }}
      >
        <div
          style={{
            fontFamily: "'Geist',monospace",
            fontSize: 12,
            color: '#6b8cae',
            textTransform: 'uppercase',
            letterSpacing: 1,
          }}
        >
          Grosor:
        </div>
        <input
          type="range"
          min={0.5}
          max={3}
          step={0.1}
          value={lineWidthScale}
          aria-label="Grosor de líneas"
          // Commit-on-release: cada evento `input` disparaba la cascada completa de
          // _markDirty (recálculo de red + snapshot de undo + autosave) ×25 por arrastre,
          // y llenaba el historial de undo de pasos de 0.1× de grosor. El arrastre solo
          // redibuza; UN dirty al soltar consolida guardado + undo.
          onChange={(e) => {
            const v = Number(e.target.value);
            setLineWidthScale(v);
            const eng = engineRef.current;
            if (eng) {
              eng.lineWidthScale = v;
              eng.scheduleRender();
            }
          }}
          onPointerUp={() => {
            const eng = engineRef.current;
            if (eng) eng._markDirty();
          }}
          // Teclado: flechas/Home/End sobre el range disparan onChange pero NUNCA
          // pointerup — sin esto el ajuste vía teclado se pierde al recargar.
          onKeyUp={() => {
            const eng = engineRef.current;
            if (eng) eng._markDirty();
          }}
          style={{ width: 140, accentColor: '#F5A623' }}
        />
        <div
          style={{
            padding: '2px 8px',
            background: '#1e2024',
            border: '1px solid #2a3435',
            color: '#8AB4D6',
            fontSize: 12,
            fontFamily: "'Geist',monospace",
          }}
        >
          {lineWidthScale.toFixed(1)}×
        </div>
        {/* Franja RCI (solo plantas RCI del espejo): S (separación entre rociadores) y
            L (separación entre ramales) editables del piso activo — escribe en la tipología
            base y propaga; los círculos guía se reinyectan solos (useDmuroRciInjection). */}
        {/* Solo con la red RCI SELECCIONADA en la barra de redes (ped. usuario 2026-12-04). */}
        {activeNet === 'rci' && rciLectura?.esRci ? (
          <RciSlStrip lectura={rciLectura} cuenta={rocCuenta} />
        ) : null}
      </div>

      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative', minWidth: 0 }}>
        <div
          className="visor-sidebar"
          data-tour="toolbar"
          role="region"
          aria-label="Barra de herramientas y capas"
          style={dynamicLeftStyle}
        >
          <h2 className="sr-only">Panel de capas</h2>
          <div
            style={{
              height: 3,
              flexShrink: 0,
              transition: 'background .3s',
              background: bdError ? '#ef4444' : STATUS[saveStatus]?.color || STATUS.error.color,
            }}
          />
          {!isMobile && (
            <PdfViewerToolbar
              tool={tool}
              tipoTramo={tipoTramo}
              onTipoTramoSelect={(t) => setTipoTramo(t)}
              snapOn={snapOn}
              gridOn={gridOn}
              activeNet={activeNet}
              currentFile={currentFile}
              saveStatus={saveStatus}
              bdError={bdError}
              collapsed={leftCollapsed}
              recolectoraActive={recolectoraActive}
              onSelectTool={setTool}
              onSnapToggle={handleSnapToggle}
              onGridToggle={handleGridToggle}
              onFit={handleFit}
              onSave={handleSave}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onClear={handleClear}
              onClearGuides={handleClearGuides}
            />
          )}
        </div>

        <div
          data-tour="canvas"
          role="region"
          aria-label="Lienzo del visor de planos"
          style={{ position: 'relative', flex: 1, display: 'flex', minHeight: 0, minWidth: 0 }}
        >
          <h2 className="sr-only">Visor de planos</h2>
          <div className="sr-only" role="status">
            {announceSave}
          </div>
          {!isMobile && currentFile && (
            <ViewerDrawingActions
              engineRef={engineRef}
              drawing={puedeEditar && tool === 'line'}
              disabled={loading || cambioPiso || !puedeEditar}
              onSave={handleSave}
              onUndo={handleUndo}
              /* El botón «Opciones» SOLO en tablets (coarse): es el acceso al menú
               *  contextual donde no hay clic derecho (ped. usuario 2026-11-24). */
              onOptions={coarsePointer && selElement ? openSelectedOptions : undefined}
              tablet={coarsePointer}
            />
          )}
          <ViewerMobileChrome
            isMobile={isMobile}
            isNarrow={isNarrow || coarsePointer}
            currentFile={currentFile ?? null}
            onFit={handleFit}
            onZoomStep={(f: number) => engineRef.current?.zoomStep(f)}
          />
          {/* Indicación al dibujar en táctil (ped. usuario 2026-11-25): la parte inferior es
           *  donde se busca cómo cerrar el trazado — doble toque = terminar, cambiar de
           *  herramienta = cerrar (2+ pts) o descartar (1 pt). */}
          {coarsePointer && tool === 'line' && !isMobile && (
            <div
              role="status"
              style={{
                position: 'absolute',
                bottom: 18,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 10,
                padding: '6px 14px',
                background: 'rgba(14, 20, 28, 0.92)',
                border: '1px solid #3a494a',
                borderRadius: 16,
                color: '#849495',
                fontSize: 11,
                fontFamily: 'var(--body)',
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
              }}
            >
              Doble toque en el punto final para terminar el trazado · «Cancelar» lo descarta
            </div>
          )}

          <PdfCanvas
            cwRef={cwRef}
            containerRef={containerRef}
            pdfCanvasRef={pdfCanvasRef}
            drawCanvasRef={drawCanvasRef}
            currentFile={currentFile}
            error={error}
            loading={loading}
            cambioPiso={cambioPiso}
            selectedNivel={selectedNivel}
            pisos={pisos}
            planos={planos}
            tool={tool}
            snapOn={snapOn}
          />
        </div>

        {/* Diálogos */}
        <TextInputOverlay
          textOverlay={textOverlay}
          setTextOverlay={setTextOverlay}
          textInputRef={textInputRef}
        />
        <DrawingElementContextMenu
          contextMenuState={contextMenuState}
          setContextMenuState={setContextMenuState}
          selectedNivel={selectedNivel}
          pisos={pisos}
          engineRef={engineRef}
          selElement={selElement as PlanoElement | null}
          setSelElement={setSelElement}
          lowerFloorsRamales={lowerFloorsRamales}
          upperFloorGroup={upperFloorGroup}
          planosCtx={planosCtx}
          mats={mats}
          activeNet={activeNet}
          setDiamSel={setDiamSel}
          triggerConfirm={triggerConfirm}
          tablet={coarsePointer}
        />
        {/* Confirmación del visor (borrar/limpiar) sobre el modal compartido: mismos
         *  rótulos y tono (confirmLabel 'Eliminar' → botón peligro). El backdrop NO
         *  cierra (como el dialog viejo): solo Cancelar/Escape/aceptar. */}
        {confirmState.isOpen ? (
          <ConfirmModal
            title={confirmState.title}
            message={confirmState.message}
            confirmLabel={confirmState.confirmLabel || 'Eliminar'}
            onConfirm={() => {
              confirmState.onConfirm();
              setConfirmState((prev) => ({ ...prev, isOpen: false }));
            }}
            onClose={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
            minWidth={360}
          />
        ) : null}
        <AccesorioModal
          modalState={accesorioModal}
          onClose={() => setAccesorioModal((prev) => ({ ...prev, isOpen: false }))}
          onSelect={onAccesorioSelected}
        />
        {/* Decisión ÚNICA de la unión rci ambigua (punto resaltado en el plano): elegir une y
         *  parte el tronco; «No conectar» (o la única salida del diálogo) deja sin unir. */}
        <RciTeeDecisionModal estado={teeDecision} onElegir={onTeeRciElegir} />

        {/* Barra lateral derecha (componente: pdfViewer/PdfViewerRightSidebar) */}
        <PdfViewerRightSidebar
          collapsed={rightCollapsed}
          style={dynamicRightStyle}
          selectStyle={PdfViewer_S4}
          rightSidebarOpacity={rightSidebarOpacity}
          tool={tool}
          selElement={selElement}
          setSelElement={setSelElement}
          activeNet={activeNet}
          rejillasActive={rejillasActive}
          esCotaSel={esCotaSel}
          esAreaRejillas={esAreaRejillas}
          engineRef={engineRef}
          currentId={currentId}
          currentIdRef={currentIdRef}
          planosCtx={planosCtx}
          pisos={pisos}
          planos={planos}
          selectedNivel={selectedNivel}
          setSelectedNivel={setSelectedNivel}
          onSelectPlan={onSelectPlan}
          planoAsocInfo={planoAsocInfo}
          finalVisibleNets={finalVisibleNets}
          diamSel={diamSel}
          setDiamSel={setDiamSel}
          gasMatSel={gasMatSel}
          setGasMatSel={setGasMatSel}
          pendSel={pendSel}
          setPendSel={setPendSel}
          pendInput={pendInput}
          setPendInput={setPendInput}
          mats={mats}
          handleUpdateSel={handleUpdateSel}
          handleRotateLabel={handleRotateLabel}
          lowerFloorsRamales={lowerFloorsRamales}
          upperFloorGroup={upperFloorGroup}
          setConfirmState={setConfirmState}
          loadingPlanRef={loadingPlanRef}
          drawnElements={drawnElements}
          /* Tarjetas de edición por elemento: igual que «Opciones», solo tablets. */
          onEditElement={coarsePointer ? openSelectedOptions : undefined}
        />

        <button
          type="button"
          onClick={() => setLeftCollapsed(!leftCollapsed)}
          style={{
            ...PdfViewer_S5,
            left: leftCollapsed ? LEFT_COLLAPSED_WIDTH : 180,
            borderLeft: '1px solid #3a494a',
            borderRadius: 3,
            transition: 'left 0.2s ease',
          }}
          title={leftCollapsed ? 'Expandir barra izquierda' : 'Colapsar barra izquierda'}
          aria-label={leftCollapsed ? 'Expandir barra izquierda' : 'Colapsar barra izquierda'}
        >
          {leftCollapsed ? '▶' : '◀'}
        </button>

        <button
          type="button"
          onClick={() => setRightCollapsed(!rightCollapsed)}
          aria-expanded={!rightCollapsed}
          style={{
            ...PdfViewer_S5,
            right: rightCollapsed ? 0 : 210,
            borderRight: rightCollapsed ? '1px solid #3a494a' : 'none',
            borderRadius: 3,
            transition: 'right 0.2s ease',
          }}
          title={rightCollapsed ? 'Expandir barra derecha' : 'Colapsar barra derecha'}
          aria-label={rightCollapsed ? 'Expandir barra derecha' : 'Colapsar barra derecha'}
        >
          {rightCollapsed ? '◀' : '▶'}
        </button>
      </div>
    </div>
  );
}

/* ── Franja RCI: mismos fondos/bordes/tipografía que el control de grosor para no romper
   la línea de la barra. ── */
/* Estilos de la franja S/L movidos a controls.css (.rci-strip-*): pills, foco azul RCI,
 * separador degradado — la estética del resto del visor (ped. usuario 2026-12-04). */

/** Conteo de rociadores del piso activo leído del engine vivo. Ej: {dibujados: 12, enFlujo: 9}. */
interface RocCuenta {
  dibujados: number;
  enFlujo: number;
  /** Hay al menos un gabinete (GAB) dibujado en este plano (solo para el aviso de la franja). */
  gabDibujado: boolean;
}

/** Inputs S/L + contadores dentro de la franja del visor: escribe en la TIPOLOGÍA BASE vía
 *  escribirSl (commit al salir del campo o con Enter; acepta coma decimal). Sin tipología
 *  (piso que no calcula rociadores) los inputs se deshabilitan con title explicativo. */
function RciSlStrip({ lectura, cuenta }: { lectura: RciStripLectura; cuenta: RocCuenta }) {
  const [borrador, setBorrador] = useState<{ k: 'S' | 'L'; val: string } | null>(null);
  const [error, setError] = useState<{ k: 'S' | 'L'; msg: string } | null>(null);
  const conTipo = !!lectura.tipologia;
  const valorDe = (k: 'S' | 'L'): string => {
    if (borrador && borrador.k === k) return borrador.val;
    const v = lectura.fila[k];
    return v === undefined || v === null || v === '' ? '' : String(v);
  };
  const comprometer = (k: 'S' | 'L'): void => {
    if (!borrador || borrador.k !== k) return;
    setBorrador(null);
    const txt = borrador.val.trim();
    if (txt === '') return; /* vacío = sin cambio (el placeholder ya muestra la global) */
    const res = escribirSl(lectura.planId, k, txt);
    setError(res.ok ? null : { k, msg: res.motivo });
    /* El EV_RCI_VIVO_SAVED que escribirSl emite relee el espejo en ViewerStage. */
  };
  const input = (k: 'S' | 'L') => {
    const etiqueta =
      k === 'S' ? 'S (m): separación entre rociadores' : 'L (m): separación entre ramales';
    const titleTip = conTipo
      ? `Tipología: ${lectura.nombreTipologia} — edita la base y propaga a los pisos del nivel tipo`
      : 'Piso sin tipología (¿riesgo «Sin rociadores»?): asígnele criterios en la pestaña RCI';
    const errK = error && error.k === k ? error.msg : null;
    return (
      <input
        type="text"
        inputMode="decimal"
        value={valorDe(k)}
        placeholder={k === 'S' ? lectura.globalS : lectura.globalL}
        aria-label={`${etiqueta} — ${conTipo ? lectura.nombreTipologia : 'sin tipología'}`}
        title={errK ? `${titleTip} · ${errK}` : titleTip}
        disabled={!conTipo}
        onChange={(e) => {
          setBorrador({ k, val: e.target.value });
          setError(null);
        }}
        onBlur={() => comprometer(k)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        className={errK ? 'rci-strip-input rci-strip-err' : 'rci-strip-input'}
      />
    );
  };
  return (
    <>
      <div className="rci-strip-group">
        <span className="rci-strip-label">S (m)</span>
        {input('S')}
        <div className="rci-strip-sep" aria-hidden="true" />
        <span className="rci-strip-label">L (m)</span>
        {input('L')}
      </div>
      {lectura.tipologia ? (
        <div className="rci-strip-badge" title={`Tipología: ${lectura.nombreTipologia}`}>
          Requeridos <b>{lectura.tipologia.roc.Nreq}</b>
        </div>
      ) : null}
      <div className="rci-strip-badge">
        Dibujados <b>{cuenta.dibujados}</b> · En flujo <b>{cuenta.enFlujo}</b>
      </div>
      {faltaGabineteDibujado(lectura.fila, cuenta.gabDibujado) ? (
        <div
          className="rci-strip-badge rci-strip-warn"
          title="Este piso tiene salida definida en Pisos del edificio, pero no hay gabinete dibujado en este plano. Dibújelo con la herramienta Gabinete (tecla J)."
        >
          ⚠ Falta dibujar el gabinete
        </div>
      ) : null}
    </>
  );
}
