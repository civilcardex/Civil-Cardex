/** Vista previa de la memoria en un modal grande: el HTML maquetado en un iframe aislado,
 *  listo para imprimir/guardar como PDF desde el navegador.
 *  Ej: <MemoriaPreviewModal titulo="Memoria RCI" tablas={seleccionadas} onClose={...} />. */
import { useRef } from 'react';
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { memoriaHtml } from '../../utils/reportHtml.ts';
import type { MemoriaTable } from '../../utils/reportExportShared.ts';

const BTN: React.CSSProperties = {
  fontSize: 12,
  padding: '4px 10px',
  cursor: 'pointer',
  border: '1px solid var(--line)',
  borderRadius: 5,
  background: 'var(--bg2)',
  color: 'var(--txt)',
};

export function MemoriaPreviewModal({
  titulo,
  tablas,
  borrador = false,
  onClose,
}: {
  titulo: string;
  tablas: MemoriaTable[];
  /** true = hay bloqueos: el documento se marca como borrador y no se imprime como final. */
  borrador?: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  return (
    <ModalOverlay onClose={onClose}>
      <div
        style={{
          background: 'var(--bg2)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          width: 'min(1100px, calc(100dvw - 32px))',
          height: 'calc(100dvh - 64px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 14 }}>{titulo}</h3>
          <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
            {tablas.length} tabla(s) · vista previa A4
          </span>
          <button
            type="button"
            disabled={borrador}
            aria-label={
              borrador
                ? 'Imprimir / PDF (bloqueado: resuelve las verificaciones pendientes o incumplidas)'
                : undefined
            }
            onClick={() => ref.current?.contentWindow?.print()}
            style={{
              ...BTN,
              marginLeft: 'auto',
              opacity: borrador ? 0.5 : 1,
              cursor: borrador ? 'not-allowed' : 'pointer',
            }}
          >
            Imprimir / PDF
          </button>
          {borrador && (
            <InfoPopover texto="Resuelve las verificaciones pendientes o incumplidas para imprimir la memoria final">
              <span aria-hidden="true">ⓘ</span>
            </InfoPopover>
          )}
          <button type="button" onClick={onClose} aria-label="Cerrar vista previa" style={BTN}>
            ✕
          </button>
        </div>
        <iframe
          ref={ref}
          title={titulo}
          srcDoc={memoriaHtml(titulo, tablas, { borrador })}
          style={{
            flex: 1,
            width: '100%',
            border: '1px solid var(--line)',
            borderRadius: 6,
            background: '#fff',
          }}
        />
      </div>
    </ModalOverlay>
  );
}
