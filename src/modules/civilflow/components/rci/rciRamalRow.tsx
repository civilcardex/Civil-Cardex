/**
 * Una fila de la tabla de ramales RCI, memoizada. Se extrae de RCIRamalesTable para que abrir
 * el panel de ayuda (o cambiar estado local del padre) no repinta las 21 celdas de cada ramal.
 * Ej: alternar «Ver ayuda» deja intactas las filas R1/R2/R3.
 */
import { memo, useState, type CSSProperties } from 'react';
import { anchoValor, celdaEditable, TDC, CELDA } from './RCIEditableCell.tsx';
import { RciAccessoriesModal, type AccChanges } from './RCIAccessoriesModal.tsx';
import type { FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';
import { brazoAccessories } from '../../utils/rci/RCIRowsModel.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type { EspAcc } from '../../lib/rci/types.ts';
import { DIAM_BY_MAT, diamListPorMaterial } from '../../constants/engineeringDataMaterials.ts';

/** Texto de la celda Accesorios del brazo: DOS LÍNEAS de solo lectura — la lista de partes
 *  («1 codo 90° · 1 tee») y debajo la longitud equivalente total, solo del cálculo y de
 *  lo leído del dibujo (sin longitud adicional editable). */
const ACC_TXT: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 1,
  width: '100%',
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
 *  migración rci); material vacío/desconocido → la default rci (Acero SCH 40). La primera
 *  opción es «Auto» (HTML v1.7.82): sin asignar, el motor elige el Ø por velocidad máxima. */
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
  setRamal: (fila: FilaRamalRci, k: string) => (v: string) => void;
  zRamTxt: string;
  /** Sistema del piso activo ('' = húmedo asumido): corrige el Leq (longitud equivalente) de los accesorios del brazo. */
  sistema?: string;
  /** Catálogo de accesorios especiales del proyecto (para el texto esp de la fila). */
  catEsp?: EspAcc[];
}

/** Fila de un ramal rci (Red Contra Incendio) en la tabla de ramales: extremos, tramos y Leq
 *  (longitud equivalente) del brazo. Ej: dn 'auto' o vacío se muestra como sin asignar (guion). */
function RciRamalRow_({ f, editRam, setRamal, zRamTxt, sistema, catEsp }: RciRamalRowProps) {
  /* Ø asignado en el dibujo; 'auto'/vacío = Auto (el motor elige por velocidad máxima). */
  const dnSel = f.dn && f.dn !== 'auto' ? f.dn : 'auto';
  const resAcc = brazoAccessories(f, sistema ?? '', catEsp);
  const [accAbierto, setAccAbierto] = useState(false);
  const aplicarAccesorios = (cambios: AccChanges): void => {
    for (const [k, v] of Object.entries(cambios)) setRamal(f, k)(v);
    setRamal(f, 'accManual')('true');
  };
  const usarDibujo = (): void => {
    for (const k of ['c45', 'c90', 'clr', 'tee', 'mar', 'comp', 'ret', 'esp', 'leqOtros', 'mat'])
      setRamal(f, k)('');
    setRamal(f, 'accManual')('false');
    setAccAbierto(false);
  };
  return (
    <>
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
              value={dnSel}
              onChange={(e) => setRamal(f, 'dn')(e.target.value)}
              aria-label={`Diámetro del ramal ${f.nombre}`}
              style={{ ...CELDA, width: anchoValor(dnSel) }}
            >
              {diamOpcionesDe(f.mat).map((o) => (
                <option key={o} value={o}>
                  {o === 'auto' ? 'Auto' : o}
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
          {fmtEs(f.Lr)}
        </td>
        <td className="c" style={{ padding: '1px 2px' }}>
          {(() => {
            const partesTxt = resAcc.partes
              .map((p) => `${Number.isInteger(p.n) ? p.n : fmtEs(p.n)} ${p.nombre}`)
              .join(' · ');
            const interior = !resAcc.vacio ? (
              <>
                {partesTxt ? <span>{partesTxt}</span> : null}
                <span style={{ color: '#fff', fontWeight: 700 }}>
                  {resAcc.total !== null ? `Leq ${fmtEs(resAcc.total)} m` : 'Leq con el Ø usado'}
                </span>
              </>
            ) : null;
            if (!editRam) return interior ? <div style={ACC_TXT}>{interior}</div> : null;
            return (
              <button
                type="button"
                onClick={() => setAccAbierto(true)}
                aria-label={`Accesorios del brazo de ${nombreDibujoDe(f)}`}
                title="Agregar o modificar los accesorios del brazo"
                style={{
                  ...ACC_TXT,
                  flexDirection: 'row',
                  alignItems: 'center',
                  cursor: 'pointer',
                  background: 'transparent',
                  border: 0,
                  font: 'inherit',
                  width: '100%',
                }}
              >
                {interior ? (
                  <>
                    <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                      {interior}
                    </span>
                    <span
                      aria-hidden="true"
                      title="Agregar accesorio"
                      style={{ fontSize: 16, fontWeight: 700, color: 'var(--acc)', marginLeft: 6 }}
                    >
                      +
                    </span>
                  </>
                ) : (
                  <span style={{ color: 'var(--acc)' }}>Agregar accesorios</span>
                )}
              </button>
            );
          })()}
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
          {f.fluyen === 0 ? 'No aplica' : fmtEs(f.brazo)}
        </td>
        <td className="c" style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}>
          {zRamTxt || '—'}
        </td>
        <td className="c" style={TDC}>
          {f.fluyen === 0 ? '—' : f.dnUsado || '—'}
        </td>
        <td className="c" style={TDC}>
          {fmtEs(f.Pf)}
        </td>
        <td className="c" style={{ ...TDC, fontWeight: 600 }}>
          {fmtEs(f.Q)}
        </td>
        <td className="c" style={{ ...TDC, fontWeight: 600 }}>
          {fmtEs(f.P)}
        </td>
        <td className="c" style={TDC}>
          {fmtEs(f.Keq)}
        </td>
        <td className="c" style={TDC}>
          {fmtEs(f.Vmax)}
        </td>
        <td className="c" style={TDC}>
          {fmtEs(f.Qeq)}
        </td>
        <td className="c" style={TDC}>
          {fmtEs(f.Peq)}
        </td>
        <td
          className="c"
          style={TDC}
          title={
            f.gobiernaEn && f.gobiernaEn !== f.nombre
              ? `Equilibrado a la presión que exige ${f.gobiernaEn} en el nudo ${f.conNombre || f.con}`
              : undefined
          }
        >
          {f.gobiernaEn || '—'}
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
      {accAbierto ? (
        <RciAccessoriesModal
          titulo={`Accesorios del brazo · ${nombreDibujoDe(f)}`}
          vivo={[
            { label: 'Leq brazo', valor: resAcc.total !== null ? `${fmtEs(resAcc.total)} m` : '—' },
            { label: 'Pérdidas', valor: f.Pf !== null ? `${fmtEs(f.Pf)} psi` : '—' },
            { label: 'Q ramal', valor: f.Q !== null ? `${fmtEs(f.Q)} gpm` : '—' },
            { label: 'P req.', valor: f.P !== null ? `${fmtEs(f.P)} psi` : '—' },
          ]}
          fila={f}
          sistema={sistema ?? ''}
          catEsp={catEsp}
          esRamal
          matRed={f.mat || undefined}
          onGuardar={aplicarAccesorios}
          onUsarDibujo={usarDibujo}
          onCerrar={() => setAccAbierto(false)}
        />
      ) : null}
    </>
  );
}

export const RciRamalRow = memo(RciRamalRow_);
