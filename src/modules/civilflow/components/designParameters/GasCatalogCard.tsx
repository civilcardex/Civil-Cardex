import { CAT_GAS } from '../../constants';

/** Formato de la tabla: 2 decimales, '—' si el catálogo no trae el valor. */
const fmtGas = (x: number | null) => (x == null ? '—' : x.toFixed(2));

/**
 * Card del catálogo de gasodomésticos: consumo (m³/h) y potencia (kW) por aparato para
 * gas natural y GLP (Gas Licuado de Petróleo). Referencias genéricas de solo lectura.
 */
export function GasCatalogCard() {
  return (
    <section
      className="card"
      data-tour="datos-gas"
      style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}
    >
      <div className="dp-head-pad card-h">
        <h3 className="dp-fs13-flex card-t">
          <img
            src="/iconos_civilflow/parametros_de_diseno/catalogo_gasodomesticos.webp"
            alt="Catálogo de gasodomésticos"
            width={20}
            height={20}
            className="dp-icon-20"
            loading="lazy"
          />
          Catálogo de gasodomésticos
        </h3>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'auto' }}>
        {/* Ancho mínimo = suma de los th (58+106+94+76+76+68 + Aparato ~120): en tablet
         *  scrollea en vez de aplastar las columnas (antes overflowX hidden + fixed). */}
        <table
          className="tbl"
          style={{ fontSize: 12, width: '100%', minWidth: 580, tableLayout: 'fixed' }}
        >
          <thead>
            <tr>
              <th title="Aparato de gas del proyecto." scope="col" style={{ padding: '4px 8px' }}>
                Aparato
              </th>
              <th
                title="Sigla con la que se identifica el aparato."
                scope="col"
                style={{ width: 58, padding: '4px 6px' }}
              >
                Sigla
              </th>
              <th
                title="Consumo de referencia de gas natural por hora (m³/h)."
                scope="col"
                className="c"
                style={{ width: 106, padding: '4px 6px', whiteSpace: 'normal' }}
              >
                Consumo gas
                <br />
                natural (m³/h)
              </th>
              <th
                title="Potencia térmica de entrada de referencia en gas natural (kW)."
                scope="col"
                className="c"
                style={{ width: 94, padding: '4px 6px', whiteSpace: 'normal' }}
              >
                Potencia gas
                <br />
                natural (kW)
              </th>
              <th
                title="Consumo estimado de GLP en fase vapor (m³/h). Verifique el equipo y las condiciones del suministro."
                scope="col"
                className="c"
                style={{ width: 76, padding: '4px 6px', whiteSpace: 'normal' }}
              >
                Consumo
                <br />
                GLP (m³/h)
              </th>
              <th
                title="Potencia térmica de entrada equivalente para el equipo genérico (kW); use la ficha técnica para un equipo real."
                scope="col"
                className="c"
                style={{ width: 76, padding: '4px 6px', whiteSpace: 'normal' }}
              >
                Potencia
                <br />
                GLP (kW)
              </th>
              <th
                title="Tipo de control del aparato; — indica que no está verificado."
                scope="col"
                style={{ width: 68, padding: '4px 6px', whiteSpace: 'normal' }}
              >
                Tipo de
                <br />
                control
              </th>
            </tr>
          </thead>
          <tbody>
            {CAT_GAS.map((g, ix) => (
              <tr key={g.id} style={{ background: ix % 2 === 0 ? 'var(--bg3)' : 'var(--bg2)' }}>
                <td style={{ padding: '3px 8px', fontWeight: 500 }}>
                  <span
                    title={g.n}
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {g.n}
                  </span>
                </td>
                <td style={{ padding: '3px 6px' }}>
                  <span
                    style={{
                      fontFamily: 'var(--mono)',
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--txt2)',
                      padding: '0',
                    }}
                  >
                    {g.s.toUpperCase()}
                  </span>
                </td>
                <td
                  style={{
                    textAlign: 'center',
                    padding: '3px 6px',
                    fontFamily: 'var(--mono)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--txt)',
                  }}
                >
                  {fmtGas(g.q)}
                </td>
                <td
                  style={{
                    textAlign: 'center',
                    padding: '3px 6px',
                    fontFamily: 'var(--mono)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--txt)',
                  }}
                >
                  {fmtGas(g.kw)}
                </td>
                <td
                  style={{
                    textAlign: 'center',
                    padding: '3px 6px',
                    fontFamily: 'var(--mono)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--txt)',
                  }}
                >
                  {fmtGas(g.qglp)}
                </td>
                <td
                  style={{
                    textAlign: 'center',
                    padding: '3px 6px',
                    fontFamily: 'var(--mono)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--txt)',
                  }}
                >
                  {fmtGas(g.kwglp)}
                </td>
                <td style={{ padding: '3px 6px', fontSize: 12, color: 'var(--txt2)' }}>—</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
