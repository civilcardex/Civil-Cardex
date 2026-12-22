/** Página Cantidades de obra de RCI replicando el HTML de referencia (`cantHtml`): tres
 *  tablas independientes, cada una como su propia tarjeta con estilo de tabla (no subtablas
 *  dentro de una tarjeta mayor) — Tubería + Equipos a la izquierda, Accesorios a la derecha,
 *  y la nota de criterios al pie. Con exportación CSV del mismo cálculo.
 *  Ej: la VRP automática aparece en Equipos, como el HTML. */
import { useMemo } from 'react';
import TableScroll from '../shared/TableScroll.tsx';
import { usePlans } from '../../context/PlansContext.tsx';
import { calcularCantidadesRci } from '../../utils/rci/rciQuantities.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type { RciResult, RciState } from '../../lib/rci/types.ts';
import type { MemoriaTable } from '../../utils/reportExportShared.ts';

const TH: React.CSSProperties = {
  fontSize: 11,
  textAlign: 'center',
  background: 'var(--bg2)',
  padding: '6px 8px',
  letterSpacing: 0.4,
  borderBottom: '1px solid var(--line)',
};
const TD: React.CSSProperties = {
  fontSize: 13,
  padding: '5px 8px',
  borderBottom: '1px solid var(--line)',
  textAlign: 'center',
};
const TD_L: React.CSSProperties = { ...TD, textAlign: 'left' };

/** Cómo se presenta cada celda: las columnas numéricas con formato es-CO. */
function valorCelda(c: string | number, decimals: number | null): string {
  if (typeof c !== 'number') return String(c);
  if (decimals === null) return String(c);
  return fmtEs(c, decimals);
}

/** Una tabla de la memoria como tarjeta propia (cabecera + tabla con estilo estándar). */
function TablaCard({
  t,
  icono,
  decimalsPorCol = [],
  izquierda = false,
}: {
  t: MemoriaTable;
  icono: string;
  decimalsPorCol?: (number | null)[];
  izquierda?: boolean;
}) {
  return (
    <section className="card" style={{ maxWidth: '100%' }}>
      <div className="card-h">
        <h3 className="card-t">
          <img
            src={icono}
            alt=""
            width={20}
            height={20}
            style={{ width: 20, height: 20, verticalAlign: 'middle', marginRight: 4 }}
            loading="lazy"
          />
          {t.title}
        </h3>
      </div>
      {t.rows.length ? (
        <TableScroll label={t.title} style={{ padding: '6px 12px' }}>
          <table
            className="tbl"
            style={{ fontSize: 13, borderCollapse: 'collapse', width: '100%' }}
          >
            <thead>
              <tr>
                {t.headers.map((h) => (
                  <th key={h} scope="col" className="col-h" style={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} style={izquierda && j === 0 ? TD_L : TD}>
                      {valorCelda(c, decimalsPorCol[j] ?? null)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      ) : (
        <p style={{ padding: '8px 12px', fontSize: 12.5, color: 'var(--txt3)' }}>
          Sin datos para esta tabla con el proyecto actual.
        </p>
      )}
    </section>
  );
}

/** Descarga el CSV como blob UTF-8 con BOM (Excel en español lee tildes y «;»). */
function descargarCsv(csv: string): void {
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cantidades_obra_rci.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/** Cantidades de obra de RCI dentro del diseño. Ej:
 *  <RciQuantitiesPage estado={ctx.estado} R={ctx.R} /> con la red calculada. */
export function RciQuantitiesPage({ estado, R }: { estado: RciState; R: RciResult | null }) {
  const { plans } = usePlans();
  const calc = useMemo(
    () => (R ? calcularCantidadesRci(estado, R, plans ?? []) : null),
    [estado, R, plans],
  );
  if (!calc)
    return (
      <section className="card">
        <div className="card-h">
          <h3 className="card-t">
            <img
              src="/iconos_civilflow/diseno_redes/general/Accesorios.webp"
              alt=""
              width={22}
              height={22}
              style={{ verticalAlign: 'middle', marginRight: 6 }}
              loading="lazy"
            />
            Cantidades de obra
          </h3>
        </div>
        <p style={{ padding: '10px 12px', fontSize: 13, color: 'var(--txt2)' }}>
          Sin cálculo válido: complete la red y revise Verificaciones.
        </p>
      </section>
    );
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        flex: 1,
        paddingBottom: 24,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={() => descargarCsv(calc.csv)}
          style={{
            fontSize: 12,
            padding: '4px 10px',
            cursor: 'pointer',
            border: '1px solid var(--line)',
            borderRadius: 5,
            background: 'var(--bg2)',
            color: 'var(--txt)',
          }}
        >
          Exportar CSV
        </button>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: 12,
          alignItems: 'start',
        }}
      >
        {/* Columna izquierda: tubería + equipos (como el cgrid del HTML). */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <TablaCard
            t={calc.tuberias}
            icono="/iconos/tuberia_cuarto_bombas.webp"
            decimalsPorCol={[null, null, 1, null]}
            izquierda
          />
          <TablaCard
            t={calc.equipos}
            icono="/iconos/bomba_jockey.webp"
            decimalsPorCol={[null, null, null, null]}
            izquierda
          />
        </div>
        {/* Columna derecha: accesorios en UNA tabla (estándar + especiales + soportes). */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <TablaCard
            t={calc.accesorios}
            icono="/iconos/accesorios_especiales.webp"
            decimalsPorCol={[null, null, 0]}
            izquierda
          />
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--txt3)' }}>
        Cantidades netas del cálculo: cada tipología multiplicada por su número de pisos, el
        montante de la base a la salida o derivación más alta. No incluyen desperdicio, uniones ni
        la red de los pisos sin rociadores; los soportes dibujados se cuentan en la tabla de
        accesorios y, si no hay ninguno dibujado, se muestra la estimación indicativa de colgantes.
      </p>
    </div>
  );
}

export default RciQuantitiesPage;
