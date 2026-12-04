/**
 * Detalle de los accesorios del BRAZO de un ramal RCI (Red Contra Incendio): las 7 filas
 * NFPA (National Fire Protection Association) con su Leq (longitud equivalente) unitaria,
 * los especiales del texto esp (solo lectura: la detección NO se redigita aquí), la «Otra
 * longitud equivalente» y el total corregido igual que el cálculo. La edición de cantidades
 * (activada con EDITAR y un escritor conectado) es celda a celda; la retención NO se puede
 * elegir nueva: está fuera del alcance del diseño de ramales y solo conserva lo guardado.
 * Ej: <RciBrazoAccessoriesModal fila={rams[2]} i={2} editRam onClose={cerrar} />.
 */
import { ModalShell } from '../../../../components/shared/ModalShell.tsx';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { CELDA, TDC } from './RCIEditableCell.tsx';
import { TH } from '../../styles/sharedTableStyles.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import {
  cOf,
  canonicalRciPipeMaterial,
  PIPES,
  RCI_MATERIAL_DEFECTO,
} from '../../lib/rci/tables.ts';
import type { EspAcc } from '../../lib/rci/types.ts';
import { brazoAccessories, type ClaveAccesorioRamal } from '../../utils/rci/RCIRowsModel.ts';
import type { FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';

/** Título (razón) de la retención bloqueada: comparte la fila con las demás pero no se elige. */
const TITLE_RET =
  'Fuera del alcance del diseño de ramales: la válvula de retención se define aguas abajo ' +
  '(alimentación/detector). Se conserva el valor guardado, pero no se puede elegir aquí.';

/** Modal de detalle de accesorios del brazo. `setAccesorio` es el escritor opcional: sin él
 *  (o con EDITAR apagado) el detalle es de solo lectura. */
export function RciBrazoAccessoriesModal({
  fila,
  i,
  sistema,
  catEsp,
  editRam,
  setAccesorio,
  onClose,
}: {
  /** Fila del ramal cuyo brazo se detalla. */
  fila: FilaRamalRci;
  /** Índice de la fila (para el escritor de accesorios). */
  i: number;
  /** Sistema del piso activo ('' = húmedo asumido, la regla del cálculo). */
  sistema: string;
  /** Catálogo de accesorios especiales del proyecto. */
  catEsp?: EspAcc[];
  /** EDITAR de la tabla: habilita la edición si hay escritor conectado. */
  editRam: boolean;
  /** Escritor de cantidades (prop opcional); ausente = detalle de solo lectura. */
  setAccesorio?: (i: number, k: ClaveAccesorioRamal) => (v: string) => void;
  onClose: () => void;
}) {
  const res = brazoAccessories(fila, sistema, catEsp);
  const puedeEditar = !!setAccesorio && editRam;
  /* Línea de contexto (la acc-ctx del HTML de referencia): material, Ø, diámetro interior y C
   * EFECTIVOS — los mismos que usa el cálculo (sin material elegido, el del selector). */
  const matCalc = canonicalRciPipeMaterial(fila.mat) || RCI_MATERIAL_DEFECTO;
  const dnCalc = fila.dn && fila.dn !== 'auto' ? fila.dn : null;
  const dInt = dnCalc ? PIPES[matCalc]?.[dnCalc]?.id : null;
  const cCalc = cOf(matCalc, sistema);
  /* Fila viva (la acc-live del HTML): resultados del cálculo del ramal. */
  const conResultado = fila.Q !== null && fila.P !== null;
  const valor = (k: ClaveAccesorioRamal): string => String((fila[k] as number | null) || '');
  const poner = (k: ClaveAccesorioRamal) => (v: string) => setAccesorio?.(i, k)(v);
  const txtCant = (k: ClaveAccesorioRamal): string => {
    const v = fila[k] as number | null | undefined;
    return v === null || v === undefined ? '—' : String(v);
  };
  const inputCant = (k: ClaveAccesorioRamal, fija: boolean) =>
    puedeEditar && !fija ? (
      <input
        value={valor(k)}
        onChange={(e) => poner(k)(e.target.value)}
        aria-label={`Cantidad de ${k} de ${fila.nombre}`}
        style={{ ...CELDA, width: 56 }}
      />
    ) : (
      <span
        title={fija ? TITLE_RET : undefined}
        style={fija ? { color: 'var(--txt3)' } : undefined}
      >
        {txtCant(k)}
      </span>
    );
  return (
    <ModalShell
      minWidth={560}
      ariaLabel={`Accesorios del brazo de ${fila.nombre}`}
      onClose={onClose}
    >
      <div style={{ display: 'grid', gap: 8 }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b style={{ fontSize: 14 }}>Accesorios del brazo — {fila.nombre}</b>
          <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
            Leq (longitud equivalente) en m · conexión del ramal
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de accesorios"
            style={{
              marginLeft: 'auto',
              border: '1px solid var(--line)',
              background: 'var(--bg3)',
              color: 'var(--txt2)',
              borderRadius: 5,
              padding: '2px 8px',
              cursor: 'pointer',
              font: 'inherit',
            }}
          >
            ✕
          </button>
        </header>
        {/* Fila viva (acc-live del HTML): el resultado del ramal al momento. */}
        <div
          style={{
            display: conResultado ? 'grid' : 'block',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 6,
            padding: '6px 10px',
            background: 'var(--bg3)',
            borderRadius: 6,
            fontSize: 12,
          }}
        >
          {conResultado ? (
            <>
              <div>
                <span style={{ display: 'block', fontSize: 10, color: 'var(--txt3)' }}>
                  Leq brazo
                </span>
                <b>{fmtEs(res.total)} m</b>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: 10, color: 'var(--txt3)' }}>
                  Pérdidas
                </span>
                <b>{fmtEs(fila.Pf)} psi</b>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: 10, color: 'var(--txt3)' }}>
                  Q ramal
                </span>
                <b>{fmtEs(fila.Q)} gpm</b>
              </div>
              <div>
                <span style={{ display: 'block', fontSize: 10, color: 'var(--txt3)' }}>P req.</span>
                <b>{fmtEs(fila.P)} psi</b>
              </div>
            </>
          ) : (
            <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
              Sin resultado todavía: el ramal no tiene rociadores con flujo conectados a la red.
            </span>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 11.5, color: 'var(--txt3)' }}>
          {matCalc} · Ø {fila.dn || 'auto'}
          {dInt ? ` · d int ${fmtEs(dInt, 1)} mm` : ''} · <b>C = {cCalc ?? '—'}</b> · solo los del
          brazo; las tees de los rociadores no se cuentan
        </p>
        <table className="tbl tbl-sep" style={{ fontSize: 12, width: '100%' }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...TH, fontSize: 12 }}>
                Accesorio
              </th>
              <th scope="col" style={{ ...TH, fontSize: 12 }}>
                Cant.
              </th>
              <th scope="col" style={{ ...TH, fontSize: 12 }}>
                Leq unit. (m)
              </th>
              <th scope="col" style={{ ...TH, fontSize: 12 }}>
                Subtotal (m)
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={4} style={{ ...TDC, fontSize: 10.5, color: 'var(--txt3)' }}>
                NFPA 13 · longitudes equivalentes corregidas por C y diámetro
              </td>
            </tr>
            {res.partes
              .filter((p) => !p.especial)
              .map((p) => (
                <tr key={p.cod}>
                  <td style={TDC}>{p.nombreLargo}</td>
                  <td className="c" style={{ padding: '1px 2px' }}>
                    {inputCant(p.cod as ClaveAccesorioRamal, !!p.fija)}
                  </td>
                  <td
                    className="c"
                    style={TDC}
                    title={
                      p.leqUnit === 0
                        ? 'NFPA 13 no tabula este accesorio para este diámetro: use «Otra longitud equivalente» con el dato del fabricante'
                        : undefined
                    }
                  >
                    {p.leqUnit === 0 ? 'no tabulado' : fmtEs(p.leqUnit)}
                  </td>
                  <td className="c" style={TDC}>
                    {p.leqUnit === 0 ? '—' : fmtEs(p.subtotal)}
                  </td>
                </tr>
              ))}
            <tr>
              <td style={TDC}>
                <InfoPopover texto="Longitud equivalente adicional digitada a mano (m)">
                  Otra longitud equivalente
                </InfoPopover>
              </td>
              <td className="c" style={{ padding: '1px 2px' }}>
                {puedeEditar ? (
                  <input
                    value={valor('leqOtros')}
                    onChange={(e) => poner('leqOtros')(e.target.value)}
                    aria-label={`Otra longitud equivalente de ${fila.nombre}`}
                    style={{ ...CELDA, width: 56 }}
                  />
                ) : (
                  <span>
                    {fila.leqOtros !== null && fila.leqOtros !== undefined
                      ? String(fila.leqOtros)
                      : '—'}
                  </span>
                )}
              </td>
              <td className="c" style={TDC}>
                —
              </td>
              <td className="c" style={TDC}>
                {fmtEs(fila.leqOtros)}
              </td>
            </tr>
            <tr>
              <td colSpan={4} style={{ ...TDC, fontSize: 10.5, color: 'var(--txt3)' }}>
                Accesorios especiales · catálogo del proyecto (Entradas)
              </td>
            </tr>
            {res.partes.filter((p) => p.especial).length === 0 ? (
              <tr>
                <td colSpan={4} style={{ ...TDC, color: 'var(--txt3)' }}>
                  —
                </td>
              </tr>
            ) : null}
            {res.partes
              .filter((p) => p.especial)
              .map((p) => (
                <tr
                  key={p.cod}
                  title={
                    p.leqUnit === null
                      ? 'Especial en modo pérdida directa (psi): no suma longitud equivalente'
                      : undefined
                  }
                >
                  <td style={{ ...TDC, color: 'var(--txt2)' }}>{p.nombreLargo}</td>
                  <td className="c" style={TDC}>
                    {p.n}
                  </td>
                  <td className="c" style={TDC}>
                    {fmtEs(p.leqUnit)}
                  </td>
                  <td className="c" style={TDC}>
                    {fmtEs(p.subtotal)}
                  </td>
                </tr>
              ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} style={{ ...TDC, fontWeight: 700 }}>
                <InfoPopover texto="Accesorios NFPA corregidos por C de Hazen-Williams y diámetro interior, más la otra longitud y los especiales (LD/Leq)">
                  Total (corregido por C y Ø interior)
                </InfoPopover>
              </td>
              <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                {res.total !== null ? `${fmtEs(res.total)} m` : '—'}
              </td>
            </tr>
          </tfoot>
        </table>
        {res.unk.length ? (
          <p style={{ margin: 0, fontSize: 11, color: 'var(--err, #F04545)' }}>
            Códigos sin catálogo (no suman): {res.unk.join(', ')}
          </p>
        ) : null}
        <p style={{ margin: 0, fontSize: 11, color: 'var(--txt3)' }}>
          El total replica el cálculo: sumas NFPA × corrección por C (Hazen-Williams) y diámetro
          interior, + otra longitud + especiales. Los especiales «dp» (pérdida directa) no suman
          metros. El detector de flujo y demás especiales vienen del texto de la fila (solo
          lectura).
        </p>
      </div>
    </ModalShell>
  );
}

export default RciBrazoAccessoriesModal;
