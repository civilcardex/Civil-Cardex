/**
 * Una fila de la tabla de ramales RCI, memoizada. Se extrae de RCIRamalesTable para que abrir
 * el panel de ayuda (o cambiar estado local del padre) no repinta las 21 celdas de cada ramal.
 * Ej: alternar «Ver ayuda» deja intactas las filas R1/R2/R3.
 */
import { memo, useId, type CSSProperties } from 'react';
import { anchoValor, celdaEditable, TDC, CELDA } from './RCIEditableCell.tsx';
import type { FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';
import { brazoAccessories } from '../../utils/rci/RCIRowsModel.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type { EspAcc } from '../../lib/rci/types.ts';
import { DIAM_BY_MAT, diamListPorMaterial } from '../../constants/engineeringDataMaterials.ts';

/** Texto de la celda Accesorios del brazo: DOS LÍNEAS de solo lectura — la lista de partes
 *  («1 codo 90° · 1 tee giro») y debajo la longitud equivalente total. La longitud adicional
 *  se puede editar por separado. */
const ACC_TXT: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 1,
  width: '100%',
  minHeight: 28,
  color: 'var(--txt2)',
  fontSize: 10,
  lineHeight: 1.2,
  padding: '2px 5px',
  textAlign: 'left',
};

/** Nombre EXACTO de la etiqueta del trazo en el dibujo (RRCI1…): vive en f.id tras el «|»
 *  (planId|idTrazo). Sin id estable (fila de ejemplo) cae al nombre calculado R1… Sin
 *  sufijo de piso: el piso ya va en el desplegable de arriba (ped. usuario 2026-12-09). */
const nombreDibujoDe = (f: FilaRamalRci): string => {
  const id = String(f.id || '');
  return id.includes('|') ? id.slice(id.indexOf('|') + 1) : f.nombre;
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
  editRam: boolean;
  setRamal: (fila: FilaRamalRci, k: 'dn' | 'troc' | 'leqOtros') => (v: string) => void;
  zRamTxt: string;
  /** Sistema del piso activo ('' = húmedo asumido): corrige el Leq (longitud equivalente) de los accesorios del brazo. */
  sistema?: string;
  /** Catálogo de accesorios especiales del proyecto (para el texto esp de la fila). */
  catEsp?: EspAcc[];
}

function RciRamalRow_({ f, editRam, setRamal, zRamTxt, sistema, catEsp }: RciRamalRowProps) {
  const leqId = useId();
  const leqTexto = String(f.leqOtros ?? '').replace('.', ',');
  return (
    <tr>
      <th
        scope="row"
        className="c"
        style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}
        title="Etiqueta del trazo en el dibujo"
      >
        {nombreDibujoDe(f)}
      </th>
      <td className="c" style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}>
        {f.iniDibujo || (f.rocIni !== null ? `ROC-${f.rocIni}` : '—')}
      </td>
      <td className="c" style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}>
        {f.finDibujo || f.conNombre || f.con.toUpperCase() || '—'}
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
            onChange={(e) => setRamal(f, 'troc')(e.target.value)}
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
            onChange={(e) => setRamal(f, 'dn')(e.target.value)}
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
            .map((p) => `${Number.isInteger(p.n) ? p.n : fmtEs(p.n)} ${p.nombre}`)
            .join(' · ');
          return !res.vacio ? (
            <div style={ACC_TXT}>
              {partes ? <span>{partes}</span> : null}
              <span style={{ color: '#fff', fontWeight: 700 }}>
                {res.total !== null ? `Leq ${fmtEs(res.total)} m` : 'Leq con el Ø usado'}
              </span>
            </div>
          ) : null;
        })()}
        {editRam && (
          <div style={ACC_TXT}>
            <label htmlFor={leqId}>Otra longitud equivalente ({f.nombre}, m)</label>
            {celdaEditable(
              editRam,
              <input
                id={leqId}
                inputMode="decimal"
                defaultValue={leqTexto}
                key={f.leqOtros ?? ''}
                onBlur={({ currentTarget: input }) => {
                  const texto = input.value.trim();
                  const valor = texto.replace(',', '.');
                  const esDecimal = /^\d+(?:\.\d+)?$/.test(valor) && Number.isFinite(Number(valor));
                  if (texto === '' || esDecimal) setRamal(f, 'leqOtros')(valor);
                  else input.value = leqTexto;
                }}
                style={{ ...CELDA, width: '8ch' }}
              />,
            )}
          </div>
        )}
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
