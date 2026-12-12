/** Franjas de acciones del visor de planos bajo el lienzo: Terminar/Cancelar el trazado en
 *  curso y Opciones (menú contextual táctil); Deshacer/Guardar solo en escritorio, porque en
 *  tablet el guardado es automático. La segunda franja cambia de plano (‹ ›) sin salir del dibujo.
 *  Ej: Terminar con menos de 2 puntos no crea nada y anuncia el rechazo real del motor. */
import { useState, type KeyboardEvent, type RefObject } from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';

interface Props {
  engineRef: RefObject<PlanoEngine | null>;
  drawing: boolean;
  disabled: boolean;
  onSave: () => void;
  onUndo: () => void;
  onOptions?: (button: HTMLButtonElement) => void;
  /** Punta táctil (tablet): la franja se reduce a «Opciones» (acceso al menú contextual, que
   *  en PC es el clic derecho). Terminar queda en escritorio; Cancelar también en tablet. */
  tablet?: boolean;
}

// Conserva la activación nativa del botón sin disparar también el Enter global del motor.
function mantenerEnterEnBoton(e: KeyboardEvent<HTMLButtonElement>): void {
  if (e.key === 'Enter') e.stopPropagation();
}

export function ViewerDrawingActions({
  engineRef,
  drawing,
  disabled,
  onSave,
  onUndo,
  onOptions,
  tablet,
}: Props) {
  const [message, setMessage] = useState('');
  return (
    <div className="viewer-drawing-actions" role="group" aria-label="Acciones del dibujo">
      {drawing && !tablet && (
        <button
          type="button"
          className="viewer-trace-action"
          disabled={disabled}
          onKeyDown={mantenerEnterEnBoton}
          onClick={() => {
            const engine = engineRef.current;
            if ((engine?.activeRamal?.pts.length ?? 0) < 2) return;
            // El anuncio sale del resultado REAL del motor: una unión rechazada limpia el
            // trazado igual, y antes el botón decía «finalizado» aunque no se creara nada.
            const ok = engine?.finishRamal();
            setMessage(ok ? 'Trazado finalizado.' : 'El trazado no se pudo finalizar.');
          }}
        >
          <span>Terminar</span>
        </button>
      )}
      {drawing && (
        <button
          type="button"
          className="viewer-trace-action"
          disabled={disabled}
          onKeyDown={mantenerEnterEnBoton}
          onClick={() => {
            engineRef.current?.cancelRamal();
            setMessage('Trazado cancelado.');
          }}
        >
          <span>Cancelar</span>
        </button>
      )}
      {onOptions && (
        <button
          type="button"
          className="viewer-trace-action"
          disabled={disabled}
          onClick={(event) => onOptions(event.currentTarget)}
        >
          <span>Opciones</span>
        </button>
      )}
      {/* Deshacer/Guardar SOLO escritorio: en tablet la franja se reduce a «Opciones» — el
       *  autosave (1,5 s) guarda solo. */}
      {!tablet && (
        <>
          <button
            type="button"
            className="viewer-coarse-action"
            disabled={disabled}
            onKeyDown={mantenerEnterEnBoton}
            onClick={onUndo}
          >
            Deshacer
          </button>
          <button
            type="button"
            className="viewer-coarse-action"
            disabled={disabled}
            onKeyDown={mantenerEnterEnBoton}
            onClick={onSave}
          >
            Guardar
          </button>
        </>
      )}
      <output aria-live="polite">{drawing ? message : ''}</output>
    </div>
  );
}

export function ViewerPlanSteps({
  index,
  count,
  onSelect,
}: {
  index: number;
  count: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div
      className="viewer-plan-steps"
      role="group"
      aria-label="Cambiar de plano"
      data-lectura="true"
    >
      <button
        type="button"
        className="viewer-plan-control"
        aria-label="Plano anterior"
        disabled={index <= 0}
        onClick={() => onSelect(index - 1)}
      >
        ‹
      </button>
      <button
        type="button"
        className="viewer-plan-control"
        aria-label="Plano siguiente"
        disabled={index < 0 || index >= count - 1}
        onClick={() => onSelect(index + 1)}
      >
        ›
      </button>
    </div>
  );
}
