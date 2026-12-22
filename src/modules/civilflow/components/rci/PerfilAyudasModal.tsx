/** Ayudas del gráfico del perfil de presiones (las del HTML v1.7.89): la instalación típica
 *  de la derivación del piso (VCP, VRP si se requiere, detector de flujo, prueba y drenaje,
 *  bajada a ramales y gabinete con válvula reguladora) y las notas técnicas.
 *  Ej: <PerfilAyudasModal modo="vrp" Pc={175} onClose={...} />. */
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';
import { PF_NOTAS } from './buildingNotes.tsx';

import { VrpSvg } from './RCISvgVrp.tsx';

/** Modal de ayuda del perfil: instalación típica o notas técnicas (PF_NOTAS). */
export function PerfilAyudasModal({
  modo,
  Pc,
  onClose,
}: {
  modo: 'vrp' | 'notas';
  Pc: number;
  onClose: () => void;
}) {
  return (
    <ModalOverlay onClose={onClose}>
      <div
        style={{
          width: 'min(1100px, calc(100dvw - 32px))',
          maxHeight: 'calc(100dvh - 64px)',
          overflowY: 'auto',
          background: 'var(--bg2)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          padding: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontSize: 14 }}>
            {modo === 'vrp'
              ? 'Instalación típica: derivación del piso con VRP y gabinete con válvula reguladora'
              : 'Perfil de presiones: notas técnicas'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ayuda del perfil"
            style={{
              marginLeft: 'auto',
              fontSize: 12,
              padding: '2px 8px',
              cursor: 'pointer',
              border: '1px solid var(--line)',
              borderRadius: 4,
              background: 'transparent',
              color: 'var(--txt2)',
            }}
          >
            ✕
          </button>
        </div>
        {modo === 'vrp' ? (
          <VrpSvg />
        ) : (
          <ul
            style={{
              margin: 0,
              paddingLeft: 18,
              listStyle: 'disc outside',
              fontSize: 12.5,
              lineHeight: 1.55,
            }}
          >
            {PF_NOTAS(Pc).map((nn) => (
              <li key={nn.t} style={{ marginBottom: 5 }}>
                <b>{nn.t}:</b> {nn.d}
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalOverlay>
  );
}
