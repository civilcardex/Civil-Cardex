/** Sub-pestaña Siamesa de Gabinetes RCI (Red Contra Incendio): conexión de bomberos y ruta de
 *  la salida más remota a la siamesa en tabla de 7 columnas. Ej: P3 → Siamesa con Q 250 gpm. */
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { KvTabla, SecRci } from './RCIUI.tsx';
import { kvSiamesa } from '../../utils/rci/RCIRowsModel.ts';
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import type { RciResult } from '../../lib/rci/types.ts';
import { TH10, TDC } from './cabinetTableStyles.ts';
import { gabPiso } from './cabinetNode.ts';

/** Sección Siamesa: datos de la conexión de bomberos y ruta de tramos hasta la siamesa, con
 *  tabla de 7 columnas cuando la ruta está calculada. */
export function CabinetSiamesaSection({
  sia,
  preq,
}: {
  sia: RciResult['sia'];
  preq: number | null;
}) {
  const pasosSia = sia?.res ? sia.res.rows : [];
  return (
    <SecRci id="siamesa" titulo="Siamesa" icono="/iconos/siamesa.webp">
      {/* Una tabla «Siamesa» con las dos subtablas del HTML en dos columnas, cada una
       * con su encabezado de tarjeta (ped. usuario). */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 14,
          alignItems: 'start',
        }}
      >
        <div
          style={{
            border: '1px solid var(--line)',
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 12px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            <h3
              style={{
                margin: 0,
                fontSize: 16,
                fontWeight: 600,
                color: 'var(--txt2)',
              }}
            >
              Siamesa: conexión de bomberos
            </h3>
            <span style={{ fontSize: 11, color: 'var(--txt3)' }}>Datos en Entradas → Siamesa</span>
          </div>
          <KvTabla
            label="Siamesa: conexión de bomberos"
            filas={kvSiamesa(sia, preq)}
            titulos
            unidad
            labels={{ l: 'Parámetro', v: 'Valor', u: 'Unidad', n: 'Referencia' }}
          />
        </div>
        <div
          style={{
            border: '1px solid var(--line)',
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          {sia && pasosSia.length ? (
            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: 16,
                  fontWeight: 600,
                  color: 'var(--txt2)',
                  padding: '8px 12px',
                  borderBottom: '1px solid var(--line)',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                Ruta de la salida más remota a la siamesa
              </h3>
              <TableScroll label="Ruta del montante de gabinetes">
                <table
                  className="tbl"
                  style={{
                    fontSize: 12,
                    borderCollapse: 'collapse',
                  }}
                >
                  <caption className="visually-hidden">Ruta a la siamesa</caption>
                  <thead>
                    <tr>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Del nudo de la salida más remota a la siamesa (carro de bomberos)">
                          Tramo
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Caudal del carro de bomberos que pasa por el tramo">
                          Q (gpm)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Diámetro del tramo de la ruta">Ø</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Longitud del tramo en metros">L (m)</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Pérdida por fricción del tramo (Hazen-Williams): J × (L + Leq efectiva, con la Leq manual compartida hasta Base cuando existe), más las pérdidas directas especiales en psi si las hay">
                          Pf (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Presión por desnivel del tramo (psi): Pe = 0,433 × 3,28084 × (cota inicio − cota fin); negativa al subir, positiva al bajar">
                          Pe (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Presión al final del tramo">P fin (psi)</InfoPopover>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pasosSia.map((o, i) => {
                      const r = sia.rows[i] || {};
                      return (
                        <tr key={i}>
                          <td className="c" style={{ ...TDC, textAlign: 'left' }}>
                            {gabPiso(r.ni)} → {gabPiso(r.nf)}
                          </td>
                          <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                            {o.ok ? fmt(o.Q, 0) : '—'}
                          </td>
                          <td className="c" style={TDC}>
                            {o.ok ? o.dnUsed || r.dn || '—' : r.dn || '—'}
                          </td>
                          <td className="c" style={TDC}>
                            {fmt(num(r.L))}
                          </td>
                          <td className="c" style={TDC}>
                            {o.ok ? fmt(o.Pf) : '—'}
                          </td>
                          <td className="c" style={TDC}>
                            {o.ok ? fmt(o.Pe) : '—'}
                          </td>
                          <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                            {o.ok ? fmt(o.Pfin, 1) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableScroll>
              <p
                style={{
                  margin: '6px 2px 0',
                  fontSize: 11,
                  color: 'var(--txt3)',
                  lineHeight: 1.45,
                }}
              >
                P fin del último tramo = presión requerida en las entradas de la siamesa. El carro
                de bomberos alimenta el montante sin la bomba del edificio; se supone la siamesa
                conectada en la base del montante (si entra en otro punto, ajuste longitud y
                accesorios en Entradas → Siamesa). La Leq (Longitud Equivalente) manual de los
                tramos hasta Base se refleja en esta ruta; la de Base → CB es propia del cuarto de
                bombas y no entra aquí.
              </p>
            </div>
          ) : (
            <p style={{ margin: '8px 2px 0', fontSize: 11.5, color: 'var(--txt3)' }}>
              La ruta del carro de bomberos aparece al completar la siamesa en Entradas → Siamesa
              (material, Ø y longitud).
            </p>
          )}
        </div>
      </div>
    </SecRci>
  );
}
