/** Diálogo "qué copiar" cuando el origen tiene bajantes fantasma entre pisos: solo devuelve la opción elegida.
 *  Ej: elegir "Solo fantasmas" y pulsar Copiar -> el padre copia en modo fantasmas; Cancelar no toca el destino. */
import { useState, type CSSProperties } from 'react';
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';
import type { CopyOpciones } from '../../utils/copyPlan/index.ts';

/** Modo de copia elegido en el diálogo (sin undefined: al abrirse siempre hay una opción marcada). */
export type CopyGhostPick = NonNullable<CopyOpciones['fantasmas']>;

const RADIO_ROW: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 8px',
  cursor: 'pointer',
  fontSize: 12.5,
  color: 'var(--txt)',
};

interface CopyGhostOptionsProps {
  onConfirm: (modo: CopyGhostPick) => void;
  onCancel: () => void;
}

/** Pregunta originales, fantasmas o ambos antes de copiar; al abrirse no escribe nada en el destino.
 *  Ej: se abre con "Ambos" marcado; Cancelar cierra sin llamar a copiar. */
export function CopyGhostOptions({ onConfirm, onCancel }: CopyGhostOptionsProps) {
  const [fantPick, setFantPick] = useState<CopyGhostPick>('ambos');

  return (
    <ModalOverlay onClose={onCancel} ariaLabel="Qué copiar con fantasmas">
      <div
        style={{
          background: 'var(--bg2)',
          color: 'var(--txt)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          padding: 16,
          minWidth: 300,
          boxShadow: '0 8px 32px rgba(0,0,0,.5)',
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
          El piso origen tiene bajantes fantasmas entre pisos
        </div>
        <div style={{ fontSize: 12, color: 'var(--txt2)', marginBottom: 8 }}>
          ¿Qué deseas copiar al piso actual?
        </div>
        <label style={RADIO_ROW}>
          <input
            type="radio"
            name="fant-copia"
            checked={fantPick === 'fantasmas'}
            onChange={() => setFantPick('fantasmas')}
          />
          Solo fantasmas
        </label>
        <label style={RADIO_ROW}>
          <input
            type="radio"
            name="fant-copia"
            checked={fantPick === 'originales'}
            onChange={() => setFantPick('originales')}
          />
          Solo originales
        </label>
        <label style={RADIO_ROW}>
          <input
            type="radio"
            name="fant-copia"
            checked={fantPick === 'ambos'}
            onChange={() => setFantPick('ambos')}
          />
          Ambos
        </label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '5px 12px',
              borderRadius: 4,
              border: '1px solid var(--line)',
              background: 'transparent',
              color: 'var(--txt2)',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onConfirm(fantPick)}
            style={{
              padding: '5px 12px',
              borderRadius: 4,
              border: 'none',
              background: 'linear-gradient(135deg, #1a8a4e, #2dbb6a)',
              color: '#fff',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            Copiar
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
