/** Campos del elemento puntual (contador/calentador): diámetro nominal, acometida y capacidad.
 *  Ej: clic derecho en el contador -> cambiar su diámetro. */
import { normalizeDnLabel } from '../../../utils/formatUtils.ts';
import { DIAM_BY_MAT, GAS_DN_LABELS } from '../../../constants';
import { CAT_GAS } from '../../../constants/engineeringDataGas.ts';
import { CONTADORES as CONTADORES_CAT } from '../../../pages/catalog/catalogData.ts';
import { DIAMETROS_AF } from '../../../constants/hydraulicsData.ts';
import { acoDiamDe, capacidadDe } from '../../../lib/PlanoEngine/nodeTypes.ts';
import {
  writeAcoDiamToDrawing,
  writeContadorDiamToDrawing,
} from '../../../utils/writeDiameterToDrawing.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoBajante, PlanoElement } from '../../../lib/PlanoEngine/PlanoState.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import type { MaterialItem } from '../../../context/ProjectContext.tsx';
import type { ContextMenuState, ProbedElement } from './context.ts';

/** Campos de contador/calentador del editor de elemento; el editor conserva la elección de rama. */
export function PointElementFields({
  element,
  engineRef,
  selElement,
  setSelElement,
  setContextMenuState,
  mats,
  planosCtx,
}: {
  element: PlanoElement;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  mats: Record<string, MaterialItem[]>;
  planosCtx: { plans: PlanItem[] };
}) {
  const tipo = (element as ProbedElement).tipo;
  if (tipo === 'contador') {
    const bajEl = element as PlanoBajante;
    return (
      <>
        <div className="dcm-section-label">Contador: {bajEl.code || bajEl.id}</div>
        <div
          style={{
            fontSize: 12,
            color: '#849495',
            padding: '4px 8px 0',
            fontFamily: "'Geist',monospace",
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          }}
        >
          Diámetro del Contador
        </div>
        <div style={{ padding: '0 8px 8px' }}>
          <select
            value={bajEl.dNominal ? bajEl.dNominal.replace(/"/g, '').trim() : ''}
            aria-label="Diámetro del Contador"
            onChange={(e) => {
              const val = e.target.value;
              const dNom = val ? `${val}"` : '';
              if (engineRef.current) {
                const fields = { dNominal: dNom };
                engineRef.current?.updateElementById(bajEl.id, fields);
                const fresh = engineRef.current?.bajantes.find((b) => b.id === bajEl.id);
                if (fresh) {
                  setContextMenuState((prev) => (prev ? { ...prev, element: { ...fresh } } : null));
                  if (selElement?.id === bajEl.id) {
                    setSelElement({ ...selElement, dNominal: fields.dNominal } as never);
                  }
                }
                engineRef.current?.render();
                writeContadorDiamToDrawing(dNom, planosCtx.plans, bajEl.net || 'af');
              }
            }}
            className="dcm-select"
          >
            <option value="">— Sin diámetro —</option>
            {CONTADORES_CAT.map((c) => (
              <option key={c.dn} value={c.dn}>
                {normalizeDnLabel(c.dn)}"
              </option>
            ))}
          </select>
        </div>
        {(bajEl.net === 'af' || bajEl.net === 'gas') && (
          <div style={{ borderTop: '1px solid #3a494a', marginTop: 4 }}>
            <div
              style={{
                fontSize: 12,
                color: '#22D3EE',
                padding: '4px 8px',
                fontFamily: "'Geist',monospace",
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              {bajEl.net === 'gas' ? 'Conexión (Red → Contador)' : 'AC-01 (Red Pública → Contador)'}
            </div>
            <div style={{ padding: '0 8px 8px' }}>
              <div className="dcm-section-label-row">Diámetro</div>
              <select
                value={acoDiamDe(bajEl) || ''}
                aria-label="Diámetro"
                onChange={(e) => {
                  const val = e.target.value;
                  if (engineRef.current) {
                    engineRef.current?.updateElementById(bajEl.id, { acoDiam: val });
                    const fresh = engineRef.current?.bajantes.find((b) => b.id === bajEl.id);
                    if (fresh) {
                      setContextMenuState((prev) =>
                        prev ? { ...prev, element: { ...fresh } } : null,
                      );
                    }
                    engineRef.current?.render();
                    writeAcoDiamToDrawing(val, planosCtx.plans, bajEl.net || 'af');
                  }
                }}
                className="dcm-select"
              >
                <option value="">— Sin diámetro —</option>
                {(bajEl.net === 'gas'
                  ? GAS_DN_LABELS
                  : // Catálogo de la red: material activo del PROP mats (mismo criterio del
                    // montante — y la misma fuente que persiste setMatSel). Antes esto
                    // releía civilflow_mats de localStorage en cada render del menú.
                    (() => {
                      const matShort = mats?.[bajEl.net || 'af']?.[0]?.val;
                      const porMat = matShort ? DIAM_BY_MAT[matShort] : undefined;
                      return porMat?.map((x) => x.n) ?? DIAMETROS_AF.map((d) => d.nominal);
                    })()
                ).map((d) => (
                  <option key={d} value={d}>
                    {normalizeDnLabel(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </>
    );
  }

  if (tipo === 'calentador') {
    const bajEl = element as PlanoBajante;
    return (
      <>
        <div className="dcm-section-label">Calentador: {bajEl.code || bajEl.id}</div>
        <div className="dcm-section-label">Equipo (Capacidad)</div>
        <div style={{ padding: '0 8px 8px' }}>
          <select
            value={capacidadDe(bajEl) || ''}
            aria-label="Equipo (Capacidad)"
            onChange={(e) => {
              const val = e.target.value;
              if (engineRef.current) {
                const fields = { capacidad: val };
                engineRef.current?.updateElementById(bajEl.id, fields);
                const fresh = engineRef.current?.bajantes.find((b) => b.id === bajEl.id);
                if (fresh) {
                  setContextMenuState((prev) => (prev ? { ...prev, element: { ...fresh } } : null));
                  if (selElement?.id === bajEl.id) {
                    setSelElement({ ...selElement, capacidad: val } as never);
                  }
                }
                engineRef.current?.render();
              }
            }}
            className="dcm-select"
          >
            <option value="">— Seleccionar —</option>
            {CAT_GAS.filter((g) => g.id.startsWith('cal')).map((g) => (
              <option key={g.id} value={g.id}>
                {g.n}
              </option>
            ))}
          </select>
        </div>
      </>
    );
  }
  return null;
}
