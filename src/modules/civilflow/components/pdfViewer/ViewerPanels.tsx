import { useMemo, type CSSProperties } from 'react';
import type { ViewerStageProps } from './ViewerStage.tsx';
import type { PlanoElement } from '../../lib/PlanoEngine/PlanoState.ts';
import PdfViewerToolbar, { STATUS } from './PdfViewerToolbar.tsx';
import TextInputOverlay from './TextInputOverlay.tsx';
import DrawingElementContextMenu from './drawingElementContextMenu';
import { ConfirmModal } from '../../../../components/shared/ConfirmModal.tsx';
import AccesorioModal from './FittingModal.tsx';
import { RciTeeDecisionModal } from './RciTeeDecisionModal.tsx';
import { PdfViewerRightSidebar } from './PdfViewerRightSidebar.tsx';

// Barra izquierda colapsada conserva una franja estrecha de iconos (herramientas + snap +
// acciones) en vez de desaparecer a 0 — coherente con el render colapsado de la propia
// toolbar en PdfViewerToolbar.tsx. La usa el panel izquierdo (ancho de dynamicLeftStyle)
// y se re-exporta desde ViewerStage.
export const LEFT_COLLAPSED_WIDTH = 44;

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

/** Panel lateral izquierdo del escenario: franja de estado de guardado y toolbar de
 *  herramientas/capas. Recibe solo las props que usa; no toca los lienzos del motor.
 *  Ej: guardar el plano cambia el color de la franja superior de 3 px según STATUS. */
export type ViewerLeftPanelProps = Pick<
  ViewerStageProps,
  | 'bdError'
  | 'saveStatus'
  | 'isMobile'
  | 'tool'
  | 'tipoTramo'
  | 'setTipoTramo'
  | 'snapOn'
  | 'gridOn'
  | 'activeNet'
  | 'currentFile'
  | 'leftCollapsed'
  | 'recolectoraActive'
  | 'setTool'
  | 'handleSnapToggle'
  | 'handleGridToggle'
  | 'handleFit'
  | 'handleSave'
  | 'handleUndo'
  | 'handleRedo'
  | 'handleClear'
  | 'handleClearGuides'
>;

export function ViewerLeftPanel(props: ViewerLeftPanelProps) {
  const {
    bdError,
    saveStatus,
    isMobile,
    tool,
    tipoTramo,
    setTipoTramo,
    snapOn,
    gridOn,
    activeNet,
    currentFile,
    leftCollapsed,
    recolectoraActive,
    setTool,
    handleSnapToggle,
    handleGridToggle,
    handleFit,
    handleSave,
    handleUndo,
    handleRedo,
    handleClear,
    handleClearGuides,
  } = props;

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

  return (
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
  );
}

/** Paneles posteriores al lienzo en el orden DOM del escenario: diálogos del seleccionado
 *  (texto, menú contextual, confirmación, accesorio y decisión RCI), barra lateral derecha
 *  con las opciones del elemento y botones de colapso. Fragmento sin contenedor nuevo:
 *  sus hijos siguen siendo ítems flex de la fila del escenario en el mismo orden, así que
 *  abrir/cerrar paneles no reubica coordenadas ni recrea los lienzos.
 *  Ej: clic en «◀» del borde derecho → setRightCollapsed(true) vía props y el panel se pliega. */
export type ViewerPanelsProps = Pick<
  ViewerStageProps,
  | 'textOverlay'
  | 'setTextOverlay'
  | 'textInputRef'
  | 'contextMenuState'
  | 'setContextMenuState'
  | 'selectedNivel'
  | 'pisos'
  | 'engineRef'
  | 'selElement'
  | 'setSelElement'
  | 'lowerFloorsRamales'
  | 'upperFloorGroup'
  | 'planosCtx'
  | 'mats'
  | 'activeNet'
  | 'setDiamSel'
  | 'triggerConfirm'
  | 'confirmState'
  | 'setConfirmState'
  | 'accesorioModal'
  | 'setAccesorioModal'
  | 'onAccesorioSelected'
  | 'teeDecision'
  | 'onTeeRciElegir'
  | 'rightSidebarOpacity'
  | 'rejillasActive'
  | 'esCotaSel'
  | 'esAreaRejillas'
  | 'currentId'
  | 'currentIdRef'
  | 'planos'
  | 'setSelectedNivel'
  | 'onSelectPlan'
  | 'planoAsocInfo'
  | 'finalVisibleNets'
  | 'diamSel'
  | 'gasMatSel'
  | 'setGasMatSel'
  | 'pendSel'
  | 'setPendSel'
  | 'pendInput'
  | 'setPendInput'
  | 'handleUpdateSel'
  | 'handleRotateLabel'
  | 'loadingPlanRef'
  | 'drawnElements'
  | 'rightCollapsed'
  | 'tool'
  | 'leftCollapsed'
  | 'setLeftCollapsed'
  | 'setRightCollapsed'
> & {
  /** Puntero grueso (tablet): habilita el menú del elemento en el panel derecho. */
  coarsePointer: boolean;
  /** Editar el elemento desde la tarjeta del panel — solo tablets (lo define ViewerStage). */
  onEditElement?: (button: HTMLButtonElement) => void;
};

export function ViewerPanels(props: ViewerPanelsProps) {
  const {
    textOverlay,
    setTextOverlay,
    textInputRef,
    contextMenuState,
    setContextMenuState,
    selectedNivel,
    pisos,
    engineRef,
    selElement,
    setSelElement,
    lowerFloorsRamales,
    upperFloorGroup,
    planosCtx,
    mats,
    activeNet,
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
    planos,
    setSelectedNivel,
    onSelectPlan,
    planoAsocInfo,
    finalVisibleNets,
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
    rightCollapsed,
    tool,
    leftCollapsed,
    setLeftCollapsed,
    setRightCollapsed,
    coarsePointer,
    onEditElement,
  } = props;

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

  return (
    <>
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
        setSelElement={setSelElement as unknown as (el: PlanoElement | null) => void}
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
        onEditElement={onEditElement}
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
    </>
  );
}
