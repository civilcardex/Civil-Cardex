import type { ViewerStageProps } from './ViewerStage.tsx';
import { ViewerDrawingActions } from './ViewerDrawingActions.tsx';
import PdfCanvas from './PdfCanvas.tsx';
import { ViewerMobileChrome } from './ViewerMobileChrome.tsx';

/** Capas del escenario del visor: acciones de dibujo, chrome móvil, indicación táctil y el
 *  lienzo (PdfCanvas con ambos canvas del motor). Las referencias de los canvas llegan por
 *  props desde PdfViewer (único propietario) — este componente no crea ni destruye lienzos;
 *  abrir/cerrar paneles laterales no lo remonta porque su tipo y posición no cambian.
 *  Ej: gesto en tablet «Opciones» → onOptions (definido en ViewerStage) abre el menú en la
 *  posición del botón, sin que este componente procese el gesto dos veces. */
export type ViewerCanvasLayersProps = Pick<
  ViewerStageProps,
  | 'engineRef'
  | 'cwRef'
  | 'containerRef'
  | 'pdfCanvasRef'
  | 'drawCanvasRef'
  | 'currentFile'
  | 'error'
  | 'loading'
  | 'cambioPiso'
  | 'selectedNivel'
  | 'pisos'
  | 'planos'
  | 'tool'
  | 'snapOn'
  | 'handleSave'
  | 'handleUndo'
  | 'handleFit'
  | 'isMobile'
  | 'isNarrow'
> & {
  /** Puntero grueso (tablet/táctil): una sola suscripción en ViewerStage, reutilizada aquí. */
  coarsePointer: boolean;
  puedeEditar: boolean;
  announceSave: string;
  /** Apertura del menú del seleccionado SOLO cuando ViewerStage la habilita (tablet + selección). */
  onOptions?: (button: HTMLButtonElement) => void;
};

export function ViewerCanvasLayers(props: ViewerCanvasLayersProps) {
  const {
    engineRef,
    cwRef,
    containerRef,
    pdfCanvasRef,
    drawCanvasRef,
    currentFile,
    error,
    loading,
    cambioPiso,
    selectedNivel,
    pisos,
    planos,
    tool,
    snapOn,
    handleSave,
    handleUndo,
    handleFit,
    isMobile,
    isNarrow,
    coarsePointer,
    puedeEditar,
    announceSave,
    onOptions,
  } = props;

  return (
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
          onOptions={onOptions}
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
  );
}
