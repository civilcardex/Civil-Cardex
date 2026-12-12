/** Guarda el soporte (aplica sí/no + referencia) de una revisión manual de las reglas de
 *  rci (Red Contra Incendio) EC-RCI-VISTO / PE-RCI-OBLIG en el proyecto activo; sin proyecto
 *  avisa y no guarda. Ej: expediente de incendios de Quito. */
import { useState } from 'react';
import type { useWorkAreaState } from '../useWorkAreaState.ts';
import { getActiveProyectoId } from '../../services/storageService.ts';
import { saveNormativeEvidence } from '../../services/projectDataService.ts';

type WorkAreaState = ReturnType<typeof useWorkAreaState>;
type ReglaManual = 'EC-RCI-VISTO' | 'PE-RCI-OBLIG';

export function NormativeEvidenceEditor({
  state,
  reglaId,
  titulo,
}: {
  state: WorkAreaState;
  reglaId: ReglaManual;
  titulo: string;
}) {
  const previo = state.proy.evidenciaNormativa?.[reglaId];
  const [aplica, setAplica] = useState(previo?.aplica ?? true);
  const [referencia, setReferencia] = useState(previo?.referencia ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  async function guardar() {
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) {
      setError('Abre un proyecto antes de registrar la revisión.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      const ok = await saveNormativeEvidence(proyectoId, reglaId, aplica, referencia.trim());
      if (!ok) {
        setError('No se guardó la referencia. Inténtalo de nuevo.');
        return;
      }
      if (getActiveProyectoId() !== proyectoId) return;
      state.setProy((proy) => ({
        ...proy,
        evidenciaNormativa: {
          ...proy.evidenciaNormativa,
          [reglaId]: { aplica, referencia: referencia.trim() },
        },
      }));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div
      style={{
        display: 'grid',
        gap: 6,
        padding: 10,
        border: '1px solid var(--line)',
        borderRadius: 8,
      }}
    >
      <strong>{titulo}</strong>
      <label>
        <input type="checkbox" checked={aplica} onChange={(e) => setAplica(e.target.checked)} />{' '}
        Aplica al proyecto
      </label>
      <label style={{ display: 'grid', gap: 4 }}>
        {aplica ? 'Referencia del expediente o visto bueno' : 'Motivo documentado de no aplicación'}
        <input
          value={referencia}
          onChange={(e) => setReferencia(e.target.value)}
          maxLength={500}
          placeholder={aplica ? 'Ej: expediente RCI-42' : 'Ej: proyecto fuera de esta jurisdicción'}
        />
      </label>
      <button
        type="button"
        disabled={guardando || referencia.trim().length < 3}
        onClick={() => void guardar()}
      >
        {guardando ? 'Guardando…' : 'Guardar revisión'}
      </button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
