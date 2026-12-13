import { bajRDe } from '../../../lib/PlanoEngine/nodeTypes.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoBajante, PlanoElement } from '../../../lib/PlanoEngine/PlanoState.ts';
import { SELECT_STYLE, INPUT_50_STYLE } from './context.ts';

/** Campo Código del bajante/montante: escribe directo en el motor del plano cargado (sin pasar por handleUpdateSel), por eso dos pisos pueden compartir código con ediciones separadas.
 *  Ej: renombrar B1 a B1A en P1 se ve al instante y no toca el B1 de P2. */
export function CodigoField({
  selElement,
  engineRef,
  setSelElement,
}: {
  selElement: PlanoBajante;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  setSelElement: React.Dispatch<React.SetStateAction<PlanoElement | null>>;
}) {
  return (
    <div>
      <div className="tramo-detail">Código</div>
      <input
        value={selElement.code || ''}
        placeholder="Código bajante"
        aria-label="Código"
        onChange={(e) => {
          if (engineRef.current) {
            const v = e.target.value;
            engineRef.current.updateSelected({ code: v });
            setSelElement({ ...selElement, code: v });
          }
        }}
        style={INPUT_50_STYLE}
      />
    </div>
  );
}

/** Selector de llenado (R) del bajante ll (Lluvias): 7/24 por defecto o 1/4. Ej: elegir 1/4 baja el caudal de diseño del bajante. */
export function SelectorLlenado({
  selElement,
  handleUpdateSel,
}: {
  selElement: PlanoBajante;
  handleUpdateSel: (field: string, value: unknown) => void;
}) {
  return (
    <div style={{ flex: 1 }}>
      <div className="tramo-label">Llenado (R)</div>
      <select
        value={Math.abs((bajRDe(selElement) ?? 7 / 24) - 7 / 24) < 0.001 ? '7/24' : '1/4'}
        aria-label="Llenado (R)"
        onChange={(e) => {
          const val = e.target.value;
          handleUpdateSel('bajR', val === '7/24' ? 7 / 24 : 0.25);
        }}
        style={SELECT_STYLE}
      >
        <option value="7/24">7/24</option>
        <option value="1/4">1/4</option>
      </select>
    </div>
  );
}

/** Selector de área servida del bajante: lista las áreas de su red. Ej: asignar 12 m² suma esa superficie al caudal (Q (Caudal)) del bajante. */
export function SelectorArea({
  selElement,
  engineRef,
  handleUpdateSel,
}: {
  selElement: PlanoBajante;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  handleUpdateSel: (field: string, value: unknown) => void;
}) {
  return (
    <div style={{ flex: 1 }}>
      <div className="tramo-label">Área</div>
      <select
        value={selElement.area_m2 ? String(selElement.area_m2) : ''}
        aria-label="Área"
        onChange={(e) => {
          handleUpdateSel('area_m2', parseFloat(e.target.value) || 0);
        }}
        style={SELECT_STYLE}
      >
        <option value="">— Sin área —</option>
        {(engineRef.current?.areas || [])
          .filter((a) => a.net === selElement.net)
          .map((a) => (
            <option key={a.id} value={a.areaM2}>
              {a.label} · {a.areaM2} m²
            </option>
          ))}
      </select>
    </div>
  );
}
