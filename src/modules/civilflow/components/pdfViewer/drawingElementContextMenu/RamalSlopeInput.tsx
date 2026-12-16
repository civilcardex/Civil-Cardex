import { useEffect, useState } from 'react';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import type { ContextMenuState } from './context.ts';

/** Input de pendiente del ramal (san (Sanitaria)/ll (Lluvias)/vent (Ventilacion), orig. usuario): commit en blur/Enter, rango físico 0 < v ≤ 15
 * (mismo criterio del canal) — fuera de rango alerta y conserva. */
export function RamalSlopeInput({
  ramalEl,
  engineRef,
  selElement,
  setSelElement,
  setContextMenuState,
}: {
  ramalEl: PlanoRamal;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
}) {
  const leePend = (): string => {
    const vivo = engineRef.current?.ramales.find((x) => x.id === ramalEl.id);
    const p = vivo?.pendiente ?? ramalEl.pendiente ?? 0;
    return p > 0 ? String(p) : '';
  };
  const [val, setVal] = useState<string>(leePend);
  // En vivo (orig. usuario): si el valor cambia desde otro lado (panel/tablas) con el menú
  // abierto, el input lo refleja — el elemento del menú se re-sincroniza por identidad.
  useEffect(() => {
    setVal(leePend);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ramalEl]);
  const commit = (): void => {
    const eng = engineRef.current;
    if (!eng) return;
    const t = val.trim().replace(',', '.');
    if (t === '') return;
    const v = parseFloat(t);
    if (!Number.isFinite(v) || v <= 0 || v > 15) {
      eng.triggerAlert(
        'Pendiente no permitida',
        'La pendiente debe ser mayor que 0% y hasta 15%. Se conserva el valor anterior.',
      );
      setVal(leePend());
      return;
    }
    const updates = { pendiente: v };
    eng.updateElementById(ramalEl.id, updates);
    // En vivo (orig. usuario): panel derecho y menú ven el cambio SIN re-seleccionar.
    setContextMenuState((prev) =>
      prev ? { ...prev, element: { ...prev.element, ...updates } } : null,
    );
    if (selElement?.id === ramalEl.id) {
      setSelElement({ ...selElement, ...updates });
    }
    eng.render();
    eng._markDirty();
  };
  return (
    <input
      value={val}
      aria-label="Pendiente del ramal"
      inputMode="decimal"
      onChange={(e) => setVal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
      className="dcm-select dcm-select-center-tight"
      placeholder="—"
    />
  );
}
