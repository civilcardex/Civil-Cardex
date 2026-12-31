// Tarjeta ?Resumen del proyecto? de la pesta?a Informe: filas de cumplimiento por red con
// sus chips de fallos y el detalle desplegable de normativa aplicable. Extra?da de
// reportTab.tsx (etapa A04) sin cambio de comportamiento: solo presentaci?n.
import type { useWorkAreaState } from '../useWorkAreaState.ts';
import { NormativeInfo } from '../shared/NormativeInfo.tsx';
import { NormativeEvidenceEditor } from './NormativeEvidenceEditor.tsx';
import { REGLAS_NORMATIVAS } from '../../lib/normative/rules.ts';
import type { ChequeoNormativo } from '../../lib/normative/evaluate.ts';
import { getActiveProyectoId } from '../../services/storageService.ts';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';

type WorkAreaState = ReturnType<typeof useWorkAreaState>;

const SUMMARY_ROW_STYLE: React.CSSProperties = {
  display: 'flex',
  gap: 10,
  alignItems: 'flex-start',
  flexWrap: 'wrap',
  minWidth: 0,
  padding: '6px 10px',
  background: 'var(--bg3)',
  borderRadius: 'var(--r)',
  border: '1px solid var(--line)',
};

/** Resumen del proyecto: items [clave, valor, fallos?] + normativa aplicable plegable. */
export function ReportSummaryCard({
  items,
  normChecks,
  state,
}: {
  items: [string, string, string[]?][];
  normChecks: ChequeoNormativo[];
  state: WorkAreaState;
}) {
  return (
    <section className="card">
      <div className="card-h">
        <h2 className="card-t">
          <img
            src="/Informes.webp"
            alt="Informes"
            width={24}
            height={24}
            style={{ width: 24, height: 24, verticalAlign: 'middle', marginRight: 4 }}
            loading="lazy"
          />
          Resumen del proyecto
        </h2>
      </div>
      <div className="card-b">
        <dl
          style={{
            margin: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 6,
            alignItems: 'start',
          }}
        >
          {items.map(([k, v, fallos]) => (
            <div key={k} style={SUMMARY_ROW_STYLE}>
              <dt
                style={{
                  fontSize: 12,
                  color: 'var(--txt3)',
                  minWidth: 110,
                  flexShrink: 0,
                  textTransform: 'uppercase',
                  fontWeight: 600,
                }}
              >
                {k}
              </dt>
              <dd
                style={{
                  fontSize: 14,
                  fontWeight: 500,
                  margin: 0,
                  minWidth: 0,
                  flex: '1 1 140px',
                  overflowWrap: 'anywhere',
                  color: String(v).includes('✗')
                    ? 'var(--err)'
                    : String(v).includes('✓')
                      ? 'var(--ok)'
                      : 'var(--txt)',
                }}
              >
                {v}
              </dd>
              {fallos && fallos.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 4,
                    marginLeft: 8,
                    minWidth: 0,
                    maxWidth: '100%',
                  }}
                >
                  {fallos.slice(0, 14).map((e, i) => (
                    <span
                      key={`${e}-${i}`}
                      style={{
                        fontSize: 10.5,
                        fontFamily: 'var(--mono)',
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: 5,
                        background: 'rgba(239,68,68,.12)',
                        border: '1px solid rgba(239,68,68,.45)',
                        color: 'var(--err)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <InfoPopover texto={`${e} no cumple — revíselo en su tabla de diseño`}>
                        {e}
                      </InfoPopover>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </dl>
        {normChecks.length > 0 ? (
          <details style={{ marginTop: 10, fontSize: 12 }}>
            <summary style={{ cursor: 'pointer' }}>
              Normativa aplicable ({normChecks.length}) — cita, estado y fuente por requisito
            </summary>
            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {normChecks.map((c) => (
                <li key={c.reglaId} style={{ marginBottom: 4 }}>
                  <code style={{ fontSize: 11 }}>{c.reglaId}</code> <NormativeInfo check={c} />
                </li>
              ))}
            </ul>
            {(['EC-RCI-VISTO', 'PE-RCI-OBLIG'] as const)
              .filter((id) => normChecks.some((c) => c.reglaId === id))
              .map((id) => (
                <NormativeEvidenceEditor
                  key={`${getActiveProyectoId()}:${id}`}
                  state={state}
                  reglaId={id}
                  titulo={REGLAS_NORMATIVAS.find((r) => r.id === id)?.titulo ?? id}
                />
              ))}
          </details>
        ) : null}
      </div>
    </section>
  );
}
