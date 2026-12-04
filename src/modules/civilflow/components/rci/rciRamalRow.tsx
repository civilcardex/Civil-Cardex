/**
 * Una fila de la tabla de ramales RCI, memoizada. Se extrae de RCIRamalesTable para que abrir
 * el panel de ayuda (o cambiar estado local del padre) no repinta las 21 celdas de cada ramal.
 * Ej: alternar «Ver ayuda» deja intactas las filas R1/R2/R3.
 */
import { memo, type CSSProperties } from 'react';
import { anchoValor, celdaEditable, TDC, CELDA } from './RCIEditableCell.tsx';
import type { FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';
import { brazoAccessories } from '../../utils/rci/RCIRowsModel.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type { EspAcc } from '../../lib/rci/types.ts';
import { DIAM_BY_MAT, diamListPorMaterial } from '../../constants/engineeringDataMaterials.ts';

/** Botón «acc-btn» de la celda Accesorios del brazo (el del HTML de referencia): borde
 *  DISCONTINUO, alineado a la izquierda y en DOS LÍNEAS — la lista de partes («1 codo 90° ·
 *  1 tee giro») y debajo el Leq en azul acero; vacío → «+ Agregar». */
const ACC_BTN: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 1,
  width: '100%',
  minHeight: 28,
  border: '1px dashed var(--line)',
  background: 'transparent',
  color: 'var(--txt2)',
  borderRadius: 5,
  fontSize: 10,
  lineHeight: 1.2,
  padding: '2px 5px',
  cursor: 'pointer',
  font: 'inherit',
  fontWeight: 400,
  textAlign: 'left',
};

/** Nombre EXACTO de la etiqueta del trazo en el dibujo (RRCI1…): vive en f.id tras el «|»
 *  (planId|idTrazo). Sin id estable (fila de ejemplo) cae al nombre calculado R1… */
const nombreDibujoDe = (f: FilaRamalRci, piso: string): string => {
  const id = String(f.id || '');
  const base = id.includes('|') ? id.slice(id.indexOf('|') + 1) : f.nombre;
  // Sufijo del piso activo (ped. usuario 2026-11-20): «RRCI5» → «RRCI5-P1».
  return piso ? `${base}-${piso}` : base;
};
/** Opciones del desplegable Ø = MISMAS del dibujo (diamListPorMaterial resuelve el alias de
 *  migración rci); material vacío/desconocido → la default rci (Acero SCH 40). 'auto' primero. */
const diamOpcionesDe = (mat: string): string[] => [
  'auto',
  ...(diamListPorMaterial(mat).length
    ? diamListPorMaterial(mat).map((d) => d.n)
    : (DIAM_BY_MAT['Acero SCH 40'] || []).map((d) => d.n)),
];

/** Tipos de rociador del ramal (v1.7.80) y su abreviatura en la celda. */
const TROC = ['Colgante', 'Montante', 'Oculto', 'Colgante seco'] as const;
const TROC_C: Record<string, string> = {
  Colgante: 'Colg.',
  Montante: 'Mont.',
  Oculto: 'Oculto',
  'Colgante seco': 'C. seco',
};

interface RciRamalRowProps {
  f: FilaRamalRci;
  i: number;
  /** Etiqueta del piso activo (P1…): sufijo de la columna Ramal. */
  piso: string;
  editRam: boolean;
  setRamal: (i: number, k: 'dn' | 'troc') => (v: string) => void;
  zRamTxt: string;
  /** Sistema del piso activo ('' = húmedo asumido): corrige el Leq (longitud equivalente) de los accesorios del brazo. */
  sistema?: string;
  /** Catálogo de accesorios especiales del proyecto (para el texto esp de la fila). */
  catEsp?: EspAcc[];
  /** Abrir el detalle de accesorios del brazo de esta fila. */
  onAccesorios: (i: number) => void;
}

function RciRamalRow_({
  f,
  i,
  piso,
  editRam,
  setRamal,
  zRamTxt,
  sistema,
  catEsp,
  onAccesorios,
}: RciRamalRowProps) {
  return (
    <tr key={f.id || i}>
      <th
        scope="row"
        className="c"
        style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}
        title="Etiqueta del trazo en el dibujo"
      >
        {nombreDibujoDe(f, piso)}
      </th>
      <td className="c" style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}>
        {f.iniDibujo || (f.rocIni !== null ? `ROC-${f.rocIni}` : '—')}
      </td>
      <td className="c" style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}>
        {f.finDibujo || f.con.toUpperCase() || '—'}
      </td>
      <td className="c" style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}>
        {f.dib ?? '—'}
      </td>
      <td className="c" style={TDC}>
        {/* LECTURA (ped. usuario 2026-11-19): la cantidad de rociadores que fluyen
         *  SIEMPRE sale del dibujo (contados por el extractor + reparto automático
         *  del compute) — el override manual de este campo se retiró. */}
        {f.fluyen ?? '—'}
      </td>
      <td className="c" style={{ padding: '1px 2px' }}>
        {celdaEditable(
          editRam,
          <select
            value={f.troc}
            onChange={(e) => setRamal(i, 'troc')(e.target.value)}
            aria-label={`Tipo de rociador de ${f.nombre}`}
            style={{ ...CELDA, width: 66 }}
          >
            {TROC.map((n) => (
              <option key={n} value={n}>
                {TROC_C[n]}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="c" style={TDC}>
        {f.rocIni !== null
          ? f.rocIni === f.rocFin
            ? `${f.rocIni}`
            : `${f.rocIni}–${f.rocFin}`
          : '—'}
      </td>
      <td className="c" style={{ padding: '1px 2px' }}>
        {celdaEditable(
          editRam,
          <select
            value={f.dn}
            onChange={(e) => setRamal(i, 'dn')(e.target.value)}
            aria-label={`Diámetro del ramal ${f.nombre}`}
            style={{ ...CELDA, width: anchoValor(f.dn) }}
          >
            {diamOpcionesDe(f.mat).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td
        className="c"
        style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}
        title="Del dibujo (con la bajada si llega a la derivación)"
      >
        {f.Lr !== null ? f.Lr.toFixed(2) : '—'}
      </td>
      <td className="c" style={{ padding: '1px 2px' }}>
        {(() => {
          const res = brazoAccessories(f, sistema ?? '', catEsp);
          const partes = res.partes
            .filter((p) => p.n > 0)
            .map((p) => `${Number.isInteger(p.n) ? p.n : fmtEs(p.n)} ${p.nombre}`)
            .join(' · ');
          return (
            <button
              type="button"
              onClick={() => onAccesorios(i)}
              title="Ver el detalle de accesorios del brazo (codos, tees y especiales) con sus longitudes equivalentes (Leq)"
              style={ACC_BTN}
            >
              <span>{partes || '+ Agregar'}</span>
              {partes ? (
                <span style={{ color: 'var(--acc, #4b9fd8)', fontWeight: 600 }}>
                  {res.total !== null ? `Leq ${fmtEs(res.total)} m` : 'Leq con el Ø usado'}
                </span>
              ) : null}
            </button>
          );
        })()}
      </td>
      <td className="c" style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}>
        {zRamTxt || '—'}
      </td>
      <td
        className="c"
        style={TDC}
        title={
          f.fluyen === 0
            ? 'El ramal no tiene rociadores con flujo: no hay brazo que calcular'
            : undefined
        }
      >
        {f.fluyen === 0 ? 'No aplica' : f.brazo !== null ? f.brazo.toFixed(2) : '—'}
      </td>
      <td className="c" style={TDC}>
        {f.Pf !== null ? f.Pf.toFixed(2) : '—'}
      </td>
      <td className="c" style={TDC}>
        {f.Pe !== null ? f.Pe.toFixed(2) : '—'}
      </td>
      <td className="c" style={{ ...TDC, fontWeight: 600 }}>
        {f.Q !== null ? f.Q.toFixed(2) : '—'}
      </td>
      <td className="c" style={{ ...TDC, fontWeight: 600 }}>
        {f.P !== null ? f.P.toFixed(2) : '—'}
      </td>
      <td className="c" style={TDC}>
        {f.Keq !== null ? f.Keq.toFixed(3) : '—'}
      </td>
      <td className="c" style={TDC}>
        {f.Vmax !== null ? f.Vmax.toFixed(2) : '—'}
      </td>
      <td className="c" style={TDC}>
        {f.Qeq !== undefined && f.Qeq !== null ? f.Qeq.toFixed(2) : '—'}
      </td>
      <td className="c" style={TDC}>
        {f.Peq !== undefined && f.Peq !== null ? f.Peq.toFixed(2) : '—'}
      </td>
      <td
        className="c"
        style={{
          ...TDC,
          color: f.ok ? 'var(--succ, #5DBB83)' : 'var(--err, #F04545)',
          fontWeight: 700,
        }}
      >
        {f.ok ? 'OK' : 'revisar'}
      </td>
    </tr>
  );
}

export const RciRamalRow = memo(RciRamalRow_);
