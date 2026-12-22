/** Filas editables de cantidades del modal de accesorios RCI (Red Contra Incendio):
 *  típicos NFPA 13, especiales del catálogo y otra longitud equivalente. No guarda
 *  estado: cada tecleo sale por callback y el borrador vive en el modal. */
import type { CSSProperties } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { fmtEs, fmtEntradaNum } from '../../lib/rci/fmtEs.ts';
import type { AccDetalle } from '../../utils/rci/RCIRowsModel.ts';

const TH: CSSProperties = {
  textAlign: 'left',
  padding: '3px 6px',
  color: 'var(--txt3)',
  fontWeight: 600,
};
const TD: CSSProperties = { padding: '3px 6px' };
const IN: CSSProperties = {
  width: 64,
  fontFamily: 'var(--mono)',
  fontSize: 12,
  padding: '1px 4px',
  borderRadius: 2,
  border: '1px solid var(--line)',
  background: 'var(--bg2)',
  color: 'var(--txt)',
  textAlign: 'center',
};

const fmtN = (n: number | null): string => (n === null ? '-' : fmtEs(n));

/** Primera letra en mayúscula para los nombres de la lista del panel (ped. usuario). */
const capPrimera = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Ayuda «¿Dónde se carga la tee?» (imagen del usuario): la tee va en la tubería cuyo flujo
 *  gira 90° al pasar por la unión; la que sigue recta es de paso y no se cuenta. */
const TEE_AYUDA = (
  <img
    src="/iconos_civilflow/diseno_redes/rci/teeLoss.webp"
    alt="La tee se carga en la tubería cuyo flujo gira 90°. El paso recto no se cuenta. En cabeza de toro se cuentan ambos giros."
    style={{ display: 'block', width: '100%', height: 'auto', maxWidth: '100%', margin: '0 auto' }}
  />
);
export function AccessoryCountRows({
  detalle0,
  draft,
  counts,
  espCounts,
  leqOtrosTxt,
  badTokens,
  onCountChange,
  onEspCountChange,
  onLeqOtrosChange,
  onIrEntradas,
}: {
  detalle0: AccDetalle;
  draft: AccDetalle;
  counts: Record<string, string>;
  espCounts: Record<string, string>;
  leqOtrosTxt: string;
  badTokens: string[];
  onCountChange: (cod: string, valor: string) => void;
  onEspCountChange: (cod: string, valor: string) => void;
  onLeqOtrosChange: (valor: string) => void;
  onIrEntradas: () => void;
}) {
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <caption
        style={{ textAlign: 'left', padding: '3px 6px', color: 'var(--txt3)', fontWeight: 700 }}
      >
        NFPA 13 · longitudes equivalentes corregidas por C y diámetro
      </caption>
      <thead>
        <tr>
          <th style={TH}>Accesorio</th>
          <th style={TH}>Cant.</th>
          <th style={TH}>Leq unit. (m)</th>
          <th style={TH}>Subtotal (m)</th>
        </tr>
      </thead>
      <tbody>
        {detalle0.fit.map((f) => {
          const d = draft.fit.find((x) => x.cod === f.cod) ?? f;
          return (
            <tr key={f.cod}>
              <td style={TD}>
                {capPrimera(f.nombre)}
                {f.cod === 'tee' ? (
                  <>
                    {' '}
                    <InfoPopover ancha texto={TEE_AYUDA}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          verticalAlign: 'middle',
                          marginLeft: 2,
                        }}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                          <circle
                            cx="12"
                            cy="12"
                            r="9"
                            fill="none"
                            stroke="var(--acc)"
                            strokeWidth="1.8"
                          />
                          <text
                            x="12"
                            y="16"
                            textAnchor="middle"
                            fontSize="12"
                            fontWeight="700"
                            fill="var(--acc)"
                          >
                            ?
                          </text>
                        </svg>
                      </span>
                    </InfoPopover>
                  </>
                ) : null}
              </td>
              <td style={TD}>
                <input
                  type="text"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={counts[f.cod] ?? ''}
                  onChange={(e) => onCountChange(f.cod, e.target.value)}
                  aria-label={`Cantidad de ${f.nombre}`}
                  style={IN}
                />
              </td>
              <td style={TD}>
                {/* Leq 0 = «no tabulado» en el HTML: NFPA no tabula ese accesorio en este Ø. */}
                {d.unit === 0 ? (
                  <span
                    style={{ color: 'var(--txt3)' }}
                    title="NFPA 13 no tabula este accesorio para este diámetro: use «Otra longitud equivalente» con el dato del fabricante"
                  >
                    no tabulado
                  </span>
                ) : (
                  fmtN(d.unit)
                )}
              </td>
              <td style={TD}>{d.subtotal !== null && d.n > 0 ? fmtEs(d.subtotal) : ''}</td>
            </tr>
          );
        })}
        <tr>
          <td colSpan={4} style={{ ...TD, color: 'var(--txt3)', fontWeight: 700 }}>
            Accesorios especiales · catálogo del proyecto (
            <button
              type="button"
              onClick={onIrEntradas}
              title="Ir a Entradas → Tubería (catálogo de accesorios especiales)"
              style={{
                display: 'inline',
                margin: 0,
                border: 0,
                background: 'none',
                padding: 0,
                font: 'inherit',
                color: 'var(--acc)',
                textDecoration: 'underline',
                cursor: 'pointer',
              }}
            >
              Entradas
            </button>
            )
          </td>
        </tr>
        {detalle0.esp.map((e) => {
          const d = draft.esp.find((x) => x.cod === e.cod) ?? e;
          return (
            <tr key={e.cod}>
              <td style={TD}>
                {capPrimera(e.nombre)} <span style={{ color: 'var(--txt3)' }}>({e.cod})</span>
              </td>
              <td style={TD}>
                <input
                  type="text"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={espCounts[e.cod] ?? ''}
                  onChange={(ev) => onEspCountChange(e.cod, ev.target.value)}
                  aria-label={`Cantidad de ${e.nombre}`}
                  style={IN}
                />
              </td>
              <td style={TD}>
                {d.esDp ? `Δp ${fmtN(d.unit)} psi` : d.unit !== null ? fmtEs(d.unit) : '-'}
              </td>
              <td style={TD}>
                {d.subtotal !== null && d.n > 0
                  ? `${fmtEs(d.subtotal)}${d.esDp ? ' psi' : ''}`
                  : ''}
              </td>
            </tr>
          );
        })}
        {badTokens.length ? (
          <tr>
            <td colSpan={4} style={TD}>
              Sin catálogo: {badTokens.join(', ')} — no suman pérdida
            </td>
          </tr>
        ) : null}
        <tr>
          <td style={TD}>Otra longitud equivalente</td>
          <td style={TD}>
            <input
              type="text"
              inputMode="decimal"
              min={0}
              step="any"
              value={leqOtrosTxt}
              onChange={(e) => onLeqOtrosChange(e.target.value)}
              onBlur={(e) => onLeqOtrosChange(fmtEntradaNum(e.target.value))}
              aria-label="Otra longitud equivalente (m)"
              style={IN}
            />
          </td>
          <td style={TD}>m</td>
          <td style={TD}>{draft.leqOtros > 0 ? fmtEs(draft.leqOtros) : ''}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3} style={TD}>
            <b>Total</b>
          </td>
          <td style={TD}>
            <b>{draft.total !== null ? `${fmtEs(draft.total)} m` : '-'}</b>
            {draft.dpTotal > 0 ? ` + ${fmtEs(draft.dpTotal)} psi` : ''}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
