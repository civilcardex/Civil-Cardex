/**
 * Aviso ANTES de sembrar rociadores rci (Red Contra Incendio) en un ramal: recuerda que la
 * siembra empieza en el primer extremo dibujado, uno cada S, y avisa si la flecha de flujo
 * apunta al otro extremo. Invertir la flecha conserva la numeración.
 * Ej: S = 3 m con la flecha al otro extremo → párrafo extra y botones Cancelar/«Dibujar rociadores».
 */
import { ModalShell } from '../../../../components/shared/ModalShell.tsx';
import { BTN, BTN_PRIM } from '../shared/buttonStyles';

export function RciSeedWarningModal({
  sTxt,
  flechaAlInicio,
  onConfirm,
  onClose,
}: {
  /** S del piso (Tipologías → Pisos del edificio), solo para mostrarla en el aviso. */
  sTxt: string;
  /** ¿La flecha de flujo apunta al extremo donde cae el 1.er rociador (el inicio del trazo)?
   *  Si apunta al otro extremo se aclara cómo funciona la inversión. */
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
            La flecha de flujo apunta al otro extremo del ramal. «⇄ Invertir dirección del flujo»
            cambia la flecha y conserva el inicio de la siembra y la numeración de los rociadores.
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
