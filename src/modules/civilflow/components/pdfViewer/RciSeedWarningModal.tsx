/**
 * Aviso ANTES de sembrar rociadores rci (Red Contra Incendio) en un ramal: recuerda que la
 * siembra empieza en el primer extremo dibujado, uno cada S, y avisa si la flecha de flujo
 * apunta al OTRO extremo (el remedio es invertir la dirección antes, no después de sembrar).
 * Ej: S = 3 m con la flecha al otro extremo → párrafo extra y botones Cancelar/«Dibujar rociadores».
 */
import { ModalShell } from '../../../../components/shared/ModalShell.tsx';

const BTN: React.CSSProperties = {
  border: '1px solid var(--line)',
  background: 'var(--bg3)',
  color: 'var(--txt)',
  borderRadius: 4,
  padding: '3px 10px',
  fontSize: 11,
  cursor: 'pointer',
};
const BTN_PRIM: React.CSSProperties = {
  ...BTN,
  background: 'var(--rci, #f87171)',
  borderColor: 'var(--rci, #f87171)',
  color: '#fff',
  fontWeight: 700,
};

export function RciSeedWarningModal({
  sTxt,
  flechaAlInicio,
  onConfirm,
  onClose,
}: {
  /** S del piso (Tipologías → Pisos del edificio), solo para mostrarla en el aviso. */
  sTxt: string;
  /** ¿La flecha de flujo apunta al extremo donde cae el 1.er rociador (el inicio del trazo)?
   *  false pinta el párrafo con el remedio manual: cancelar → invertir → repetir. */
  flechaAlInicio: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    // ModalShell: <dialog> nativo (foco atrapado, Escape y clic-fuera) como todo modal.
    <ModalShell ariaLabel="Dibujar rociadores" onClose={onClose} minWidth={320}>
      <div style={{ fontSize: 12, color: 'var(--txt)' }}>
        <b style={{ fontSize: 13, color: 'var(--rci)' }}>Dibujar rociadores</b>
        <p style={{ margin: '6px 0 0', lineHeight: 1.4 }}>
          Los rociadores se dibujan en el sentido en que se trazó el ramal: el 1.º queda en el
          primer extremo dibujado y luego uno cada S = {sTxt || '—'} m.
        </p>
        {!flechaAlInicio && (
          <p
            style={{
              margin: '6px 0 0',
              lineHeight: 1.4,
              color: 'var(--warn, #f5a623)',
            }}
          >
            La flecha de flujo apunta al OTRO extremo del ramal. Para sembrar desde el extremo
            correcto: cancele, pulse «⇄ Invertir dirección del flujo» en el menú del ramal y repita.
            Invertir la dirección DESPUÉS de sembrar no cambia la flecha de un ramal ya conectado.
          </p>
        )}
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 10 }}>
          <button type="button" onClick={onClose} style={BTN}>
            Cancelar
          </button>
          <button type="button" onClick={onConfirm} style={BTN_PRIM}>
            Dibujar rociadores
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
