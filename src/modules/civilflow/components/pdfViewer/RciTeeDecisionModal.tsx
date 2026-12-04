/**
 * Decisión ÚNICA de una unión rci (Red Contra Incendio) ambigua: el punto quedó resaltado en el
 * plano y el trazo ya está creado; aquí el usuario elige CON QUÉ trazo unir (partiendo el otro)
 * o «No conectar». Una sola vez por trazo terminado — sin alertas encadenadas.
 * Ej: el tronco cruzó dos ramales colineales → opciones "RRCI1 + RRCI3" / "RRCI2 + RRCI3".
 */
import { ModalShell } from '../../../../components/shared/ModalShell.tsx';
import type { TeeDecisionState } from './useViewerDialogs.ts';

const TITULO = {
  fontSize: 15,
  fontWeight: 700,
  color: 'var(--on-surface, #e2e2e8)',
  margin: '0 0 4px',
} as const;
const SUBTITULO = {
  fontSize: 12,
  color: 'var(--on-surface-variant, #9ba8aa)',
  margin: '0 0 12px',
  lineHeight: 1.5,
} as const;
const BTN: React.CSSProperties = {
  padding: '6px 14px',
  fontSize: 12,
  fontWeight: 600,
  background: 'var(--primary, #4D8FF7)',
  border: 'none',
  borderRadius: 4,
  color: 'var(--on-primary, #fff)',
  cursor: 'pointer',
};
const BTN_NEUTRO: React.CSSProperties = {
  ...BTN,
  background: 'transparent',
  border: '1px solid var(--outline-variant, #4a5557)',
  color: 'var(--on-surface, #e2e2e8)',
};

/** Diálogo con las uniones posibles del punto resaltado; elegir resuelve vía engine.resolverTeeRci. */
export function RciTeeDecisionModal(props: {
  estado: TeeDecisionState;
  onElegir: (indice: number) => void;
}): React.ReactElement | null {
  const { estado, onElegir } = props;
  if (!estado.isOpen) return null;
  // Sin conexión NO cierra con Escape/clic-fuera: cerrar = no conectar (la decisión existe
  // siempre; el punto solo pierde el resaltado y los trazos quedan sin unir).
  return (
    <ModalShell ariaLabel="Decisión de conexión en tee rci" minWidth={400}>
      <h3 style={TITULO}>Conexión en tee ambigua</h3>
      <p style={SUBTITULO}>
        El punto resaltado en el plano toca más de dos trazos. Elige con qué trazo unirlo (el otro
        se parte en la unión) o déjalos sin conectar.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        {estado.opciones.map((op, i) => (
          <button key={op} type="button" style={BTN} onClick={() => onElegir(i)}>
            Unir {op}
          </button>
        ))}
        <button type="button" style={BTN_NEUTRO} onClick={() => onElegir(-1)}>
          No conectar
        </button>
      </div>
    </ModalShell>
  );
}
