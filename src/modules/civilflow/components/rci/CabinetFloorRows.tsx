import { TD } from '../../styles/sharedTableStyles.ts';
import { filasGabinete, fmt } from '../../utils/rci/RCIRowsModel2.ts';

const TDC = { ...TD, fontSize: 14, padding: '2px 4px' } as const;

/** Color del estado de cada tramo de la ruta: OK verde; P baja/P alta/V alta rojo; reguladora ámbar; Incompleto gris. */
const COLOR_GAB: Record<string, string> = {
  OK: 'var(--succ, #5DBB83)',
  'P baja': 'var(--err, #F04545)',
  'P alta': 'var(--err, #F04545)',
  'Válv. reguladora': '#E0A400',
  'V alta': 'var(--err, #F04545)',
  Incompleto: 'var(--txt3)',
};

interface CabinetFloorRowsProps {
  /** Filas de la ruta del montante ya preparadas, una por tramo entre pisos. */
  filas: ReturnType<typeof filasGabinete>;
}

/** Muestra los gabinetes correspondientes a cada planta, una fila por tramo de la ruta del
 *  montante, con los datos ya preparados. Ej: una planta sin salidas marcadas no genera fila
 *  inventada aquí; el aviso sin salidas lo muestra RciGabinetes en su lugar. Tabla informativa
 *  como en el HTML: el Ø se edita en Entradas → Montantes, no aquí. */
export function CabinetFloorRows({ filas }: CabinetFloorRowsProps) {
  return (
    <tbody>
      {filas.map((f, i) => (
        <tr key={`${f.desde}-${f.hasta}-${i}`}>
          <td className="c" style={{ ...TDC, fontWeight: 700 }}>
            {(f.desde || '—') + ' → ' + (f.hasta || '—')}
          </td>
          <td className="c" style={TDC}>
            {f.salida ? '✓' : ''}
          </td>
          <td className="c" style={TDC}>
            {f.qSalida !== null ? fmt(f.qSalida, 0) : ''}
          </td>
          <td className="c" style={TDC}>
            {f.mat || '—'}
          </td>
          <td className="c" style={TDC}>
            {f.dn || '—'}
          </td>
          <td className="c" style={TDC}>
            {f.dnUsado || (f.dn !== 'auto' && f.dn) || '—'}
          </td>
          <td className="c" style={{ ...TDC, textAlign: 'left' }}>
            {f.acc || '—'}
            {f.Leq !== null ? (
              <span style={{ display: 'block', fontWeight: 700 }}>Leq {fmt(f.Leq)} m</span>
            ) : null}
          </td>
          <td className="c" style={TDC}>
            {f.L !== null ? fmt(f.L) : '—'}
          </td>
          <td className="c" style={{ ...TDC, fontWeight: i === 0 ? 700 : 400 }}>
            {f.Pini !== null ? fmt(f.Pini) : '—'}
          </td>
          <td className="c" style={TDC}>
            {f.qEntra !== null ? fmt(f.qEntra) : '—'}
          </td>
          <td className="c" style={{ ...TDC, fontWeight: 700 }}>
            {f.Q !== null ? fmt(f.Q) : '—'}
          </td>
          <td className="c" style={TDC}>
            {f.C !== null ? fmt(f.C, 0) : '—'}
          </td>
          <td className="c" style={TDC}>
            {f.Ltotal !== null ? fmt(f.Ltotal) : '—'}
          </td>
          <td className="c" style={TDC}>
            {f.Pf !== null ? fmt(f.Pf) : '—'}
          </td>
          <td className="c" style={TDC}>
            {f.Pe !== null ? fmt(f.Pe) : '—'}
          </td>
          <td className="c" style={{ ...TDC, fontWeight: 700 }}>
            {f.Pfin !== null ? fmt(f.Pfin) : '—'}
          </td>
          <td className="c" style={TDC}>
            {f.V !== null ? fmt(f.V) : '—'}
          </td>
          <td
            className="c"
            style={{
              ...TDC,
              fontWeight: 700,
              color: COLOR_GAB[f.estado] || 'var(--txt2)',
            }}
            title={f.err || undefined}
          >
            {f.estado}
          </td>
        </tr>
      ))}
    </tbody>
  );
}
