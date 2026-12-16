import type {
  CSSProperties,
  Dispatch,
  MutableRefObject,
  ReactNode,
  RefObject,
  SetStateAction,
} from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import { useMediaQuery } from '../../../../hooks/useMediaQuery.ts';
import { hitDelSeleccionado } from './drawingElementContextMenu/menuHit.ts';
import { useRciStripSync } from './useRciStripSync.ts';
import { RciSlStrip } from './RciSlStrip.tsx';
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
import { STATUS } from './PdfViewerToolbar.tsx';
import PdfViewerNetworkBar from './PdfViewerNetworkBar.tsx';
import { ViewerCanvasLayers } from './ViewerCanvasLayers.tsx';
import { ViewerLeftPanel, ViewerPanels } from './ViewerPanels.tsx';
import { usePuedeEditar } from '../../../../components/shared/WriteGuard.tsx';

/** El escenario del visor: barra de redes, grosor de líneas, paneles laterales, canvas del PDF,
 * diálogos y botones de colapso, todo recibido por props desde PdfViewer (el orquestador); los
 * clics se delegan en los handlers que trae PdfViewer. Ej: clic en «◀» → llama a
 * setRightCollapsed(true), PdfViewer recomputa el ancho y el panel derecho se pliega.
 * Las capas del lienzo viven en ViewerCanvasLayers y los paneles en ViewerPanels; este
 * componente conserva la franja RCI (useRciStripSync) y la apertura del menú del seleccionado. */
export interface ViewerStageProps {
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
// Ancho colapsado de la barra izquierda: lo define ViewerPanels (donde vive el botón de
// colapso) y se re-exporta aquí porque el orquestador lo importa desde ViewerStage.
export { LEFT_COLLAPSED_WIDTH } from './ViewerPanels.tsx';

/** Dibuja el visor completo (barras, paneles, canvas y diálogos) con las props recibidas; cada clic
 * se delega en el handler que pasa PdfViewer. Ej: clic en «◀» del borde derecho →
 * setRightCollapsed(true) y el panel se pliega, sin lógica propia de guardado ni de motor.
 * Orden DOM intacto: panel izquierdo, lienzo, diálogos/panel derecho y botones de colapso —
 * los fragmentos hijos no añaden contenedores, así que las coordenadas no se alteran. */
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
    saveStatus,
    bdError,
    engineRef,
    currentId,
    currentIdRef,
    planos,
    setContextMenuState,
    selElement,
  } = props;

  /* ── Franja RCI: S/L del piso activo y conteo de rociadores (useRciStripSync, M-06). ── */
  const { rciLectura, rocCuenta } = useRciStripSync({
    engineRef,
    currentId,
    currentIdRef,
    planos,
  });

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
        <ViewerLeftPanel
          bdError={props.bdError}
          saveStatus={props.saveStatus}
          isMobile={props.isMobile}
          tool={props.tool}
          tipoTramo={props.tipoTramo}
          setTipoTramo={props.setTipoTramo}
          snapOn={props.snapOn}
          gridOn={props.gridOn}
          activeNet={props.activeNet}
          currentFile={props.currentFile}
          leftCollapsed={props.leftCollapsed}
          recolectoraActive={props.recolectoraActive}
          setTool={props.setTool}
          handleSnapToggle={props.handleSnapToggle}
          handleGridToggle={props.handleGridToggle}
          handleFit={props.handleFit}
          handleSave={props.handleSave}
          handleUndo={props.handleUndo}
          handleRedo={props.handleRedo}
          handleClear={props.handleClear}
          handleClearGuides={props.handleClearGuides}
        />

        <ViewerCanvasLayers
          engineRef={props.engineRef}
          cwRef={props.cwRef}
          containerRef={props.containerRef}
          pdfCanvasRef={props.pdfCanvasRef}
          drawCanvasRef={props.drawCanvasRef}
          currentFile={props.currentFile}
          error={props.error}
          loading={props.loading}
          cambioPiso={props.cambioPiso}
          selectedNivel={props.selectedNivel}
          pisos={props.pisos}
          planos={props.planos}
          tool={props.tool}
          snapOn={props.snapOn}
          handleSave={props.handleSave}
          handleUndo={props.handleUndo}
          handleFit={props.handleFit}
          isMobile={props.isMobile}
          isNarrow={props.isNarrow}
          coarsePointer={coarsePointer}
          puedeEditar={puedeEditar}
          announceSave={announceSave}
          /* El botón «Opciones» SOLO en tablets (coarse): es el acceso al menú
           *  contextual donde no hay clic derecho (ped. usuario 2026-11-24). */
          onOptions={coarsePointer && selElement ? openSelectedOptions : undefined}
        />

        <ViewerPanels
          textOverlay={props.textOverlay}
          setTextOverlay={props.setTextOverlay}
          textInputRef={props.textInputRef}
          contextMenuState={props.contextMenuState}
          setContextMenuState={props.setContextMenuState}
          selectedNivel={props.selectedNivel}
          pisos={props.pisos}
          engineRef={props.engineRef}
          selElement={props.selElement}
          setSelElement={props.setSelElement}
          lowerFloorsRamales={props.lowerFloorsRamales}
          upperFloorGroup={props.upperFloorGroup}
          planosCtx={props.planosCtx}
          mats={props.mats}
          activeNet={props.activeNet}
          setDiamSel={props.setDiamSel}
          triggerConfirm={props.triggerConfirm}
          confirmState={props.confirmState}
          setConfirmState={props.setConfirmState}
          accesorioModal={props.accesorioModal}
          setAccesorioModal={props.setAccesorioModal}
          onAccesorioSelected={props.onAccesorioSelected}
          teeDecision={props.teeDecision}
          onTeeRciElegir={props.onTeeRciElegir}
          rightSidebarOpacity={props.rightSidebarOpacity}
          rejillasActive={props.rejillasActive}
          esCotaSel={props.esCotaSel}
          esAreaRejillas={props.esAreaRejillas}
          currentId={props.currentId}
          currentIdRef={props.currentIdRef}
          planos={props.planos}
          setSelectedNivel={props.setSelectedNivel}
          onSelectPlan={props.onSelectPlan}
          planoAsocInfo={props.planoAsocInfo}
          finalVisibleNets={props.finalVisibleNets}
          diamSel={props.diamSel}
          gasMatSel={props.gasMatSel}
          setGasMatSel={props.setGasMatSel}
          pendSel={props.pendSel}
          setPendSel={props.setPendSel}
          pendInput={props.pendInput}
          setPendInput={props.setPendInput}
          handleUpdateSel={props.handleUpdateSel}
          handleRotateLabel={props.handleRotateLabel}
          loadingPlanRef={props.loadingPlanRef}
          drawnElements={props.drawnElements}
          rightCollapsed={props.rightCollapsed}
          tool={props.tool}
          leftCollapsed={props.leftCollapsed}
          setLeftCollapsed={props.setLeftCollapsed}
          setRightCollapsed={props.setRightCollapsed}
          coarsePointer={coarsePointer}
          /* Tarjetas de edición por elemento: igual que «Opciones», solo tablets. */
          onEditElement={coarsePointer ? openSelectedOptions : undefined}
        />
      </div>
    </div>
  );
}
