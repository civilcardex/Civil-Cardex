import { useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import { handleLineDown } from '../../lib/PlanoEngine/lineTool.ts';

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
  const [coordX, setCoordX] = useState('');
  const [coordY, setCoordY] = useState('');
  /** Entrada por coordenadas (H-07): usa handleLineDown, el MISMO camino que el ratón, con
   *  snap, validación de cruces y chequeo de muros del motor. Escritorio, con EDITAR activo. */
  const anadirPunto = (e: FormEvent): void => {
    e.preventDefault();
    const x = Number(coordX.replace(',', '.'));
    const y = Number(coordY.replace(',', '.'));
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      setMessage('Coordenadas no válidas.');
      return;
    }
    const engine = engineRef.current;
    if (!engine) return;
    handleLineDown(engine, x, y);
    const n = engine.activeRamal?.pts.length ?? 0;
    setMessage(n ? `Punto ${n} añadido.` : 'No se pudo añadir el punto.');
  };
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
            engine?.finishRamal();
            setMessage('Trazado finalizado.');
          }}
        >
          <span>Terminar</span>
        </button>
      )}
      {drawing && !tablet && !disabled && (
        <form
          className="viewer-trace-coords"
          onSubmit={anadirPunto}
          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
        >
          <span>Trazar por coordenadas</span>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            X
            <input
              type="text"
              inputMode="decimal"
              aria-label="Coordenada X"
              value={coordX}
              onChange={(e) => setCoordX(e.target.value)}
              style={{ width: 64 }}
            />
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            Y
            <input
              type="text"
              inputMode="decimal"
              aria-label="Coordenada Y"
              value={coordY}
              onChange={(e) => setCoordY(e.target.value)}
              style={{ width: 64 }}
            />
          </label>
          <button type="submit" className="viewer-trace-action" onKeyDown={mantenerEnterEnBoton}>
            Añadir punto
          </button>
        </form>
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
            onClick={onUndo}
          >
            Deshacer
          </button>
          <button
            type="button"
            className="viewer-coarse-action"
            disabled={disabled}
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
    <div className="viewer-plan-steps" role="group" aria-label="Cambiar de plano">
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
