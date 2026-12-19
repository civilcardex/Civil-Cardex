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
  <div
    style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: 1.45 }}
  >
    <b style={{ fontSize: 16 }}>¿Dónde se carga la tee?</b>
    <span>
      La tee se carga en la tubería cuyo <b>flujo gira 90°</b> al pasar por ella. La que sigue recta
      es <b>de paso</b> y no se cuenta. Flechas en el sentido real del agua (desde la bomba):
    </span>
    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
      <svg viewBox="0 0 120 76" width="168" height="106" role="img" aria-label="Nudo A: tee en R1">
        <line
          x1="8"
          y1="52"
          x2="112"
          y2="52"
          stroke="#8a9496"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <line
          x1="78"
          y1="12"
          x2="78"
          y2="52"
          stroke="#8a9496"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <polyline points="112,52 78,52 78,18" fill="none" stroke="#e5484d" strokeWidth="2.5" />
        <polygon points="78,10 73,20 83,20" fill="#e5484d" />
        <line x1="78" y1="52" x2="16" y2="52" stroke="#46a758" strokeWidth="2.5" />
        <polygon points="8,52 18,47 18,57" fill="#46a758" />
        <text x="84" y="14" fontSize="11" fill="#c9d1d9">
          R1
        </text>
        <text x="84" y="32" fontSize="11" fill="#e5484d">
          llega
        </text>
        <text x="6" y="70" fontSize="11" fill="#c9d1d9">
          R2
        </text>
        <text x="34" y="72" fontSize="11" fill="var(--txt3)">
          Nudo A: tee en R1
        </text>
      </svg>
      <svg
        viewBox="0 0 120 76"
        width="168"
        height="106"
        role="img"
        aria-label="Nudo B: tee en A a B"
      >
        <line
          x1="8"
          y1="30"
          x2="78"
          y2="30"
          stroke="#8a9496"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <line
          x1="78"
          y1="8"
          x2="78"
          y2="64"
          stroke="#8a9496"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <line x1="78" y1="30" x2="16" y2="30" stroke="#46a758" strokeWidth="2.5" />
        <polygon points="8,30 18,25 18,35" fill="#46a758" />
        <line x1="78" y1="30" x2="78" y2="56" stroke="#e5484d" strokeWidth="2.5" />
        <polygon points="78,64 73,54 83,54" fill="#e5484d" />
        <text x="84" y="14" fontSize="11" fill="#e5484d">
          llega
        </text>
        <text x="84" y="62" fontSize="11" fill="#c9d1d9">
          R3
        </text>
        <text x="6" y="22" fontSize="11" fill="#c9d1d9">
          hacia A
        </text>
        <text x="30" y="72" fontSize="11" fill="var(--txt3)">
          Nudo B: tee en A → B
        </text>
      </svg>
      <svg viewBox="0 0 120 76" width="168" height="106" role="img" aria-label="Cabeza de toro">
        <line
          x1="8"
          y1="52"
          x2="112"
          y2="52"
          stroke="#8a9496"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <line
          x1="60"
          y1="10"
          x2="60"
          y2="52"
          stroke="#8a9496"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <polyline points="60,12 60,52 16,52" fill="none" stroke="#e5484d" strokeWidth="2.5" />
        <polygon points="8,52 18,47 18,57" fill="#e5484d" />
        <line x1="60" y1="12" x2="60" y2="44" stroke="#e5484d" strokeWidth="2.5" />
        <polygon points="60,52 55,42 65,42" fill="#e5484d" />
        <text x="66" y="14" fontSize="11" fill="#e5484d">
          llega
        </text>
        <text x="22" y="72" fontSize="11" fill="var(--txt3)">
          Cabeza de toro: en ambos
        </text>
      </svg>
    </div>
    <span>
      <b style={{ color: '#e5484d' }}>Rojo:</b> gira, lleva la tee ·{' '}
      <b style={{ color: '#46a758' }}>Verde:</b> va recto, no la lleva.
    </span>
    <span style={{ borderLeft: '3px solid #e5484d', paddingLeft: 8, color: 'var(--txt2)' }}>
      Influye en el resultado: la pérdida se calcula con el caudal de esa tubería. Cargarla en el
      ramal que va recto (y que además gobierna el nudo) sobrestima la presión en la derivación.
    </span>
  </div>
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
