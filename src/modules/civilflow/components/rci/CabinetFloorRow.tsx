/** Fila de la ruta del montante de Gabinetes RCI (Red Contra Incendio): 21 celdas con
 *  Desde/Hasta, Ø editable, accesorios, cotas, resultados, Leq editable y chip de estado.
 *  Ej: fila de P3 a P2 con Leq automática 6,10 m y estado OK. */
import { DIAMETROS_MONTANTE } from '../../utils/rci/rowsModel/defaults.ts';
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { celdaEditable, IN_CELDA } from './RCIEditableCell.tsx';
import { ACC_TXT } from './RCIInputTableStyles.ts';
import { TDC } from './cabinetTableStyles.ts';
import { ChipEstado } from './CabinetStatusChip.tsx';
import { claveLeq, tituloLeq, valorLeqPersistido } from './cabinetLeq.ts';
import { pisoDe } from './cabinetNode.ts';
import type { CabinetFloorDraft } from './useCabinetFloorDraft.ts';
import type { FilaGab } from './cabinetTypes.ts';

interface CabinetFloorRowProps {
  f: FilaGab;
  i: number;
  edit: boolean;
  puedeEditar: boolean;
  cuartoCount: number;
  idxCuarto: number | null;
  pisosMontantePendiente?: ReadonlySet<string>;
  alIrAlPiso?: (nombrePiso: string) => void;
  onDnManual?: (fila: FilaGab, cuartoIdx: number | null, valor: string) => void;
  onEditarAccesorios?: (cuartoIdx: number) => void;
  onLeqManual?: (fila: FilaGab, cuartoIdx: number | null, valor: number | null) => void;
  leq: CabinetFloorDraft;
}

/** Pinta una fila calculada de la ruta del montante con sus 21 columnas. */
export function CabinetFloorRow({
  f,
  i,
  edit,
  puedeEditar,
  cuartoCount,
  idxCuarto,
  pisosMontantePendiente,
  alIrAlPiso,
  onDnManual,
  onEditarAccesorios,
  onLeqManual,
  leq,
}: CabinetFloorRowProps) {
  const { draft, error } = leq;
  const clave = claveLeq(f, idxCuarto);
  const puedeLeq =
    (f.rutaId !== null || (idxCuarto !== null && idxCuarto < cuartoCount)) &&
    (f.Leq !== null || f.LeqManual !== null);
  const on = edit && puedeEditar && puedeLeq;
  const mostrarRestaurar = on && f.LeqManual !== null;
  const piso = pisoDe(f.desde);
  const montantePendiente = !!piso && !!pisosMontantePendiente?.has(piso);
  /* Mismo estilo que la celda de accesorios del brazo de ramales: dos líneas compactas
   * (partes y Leq total). En edición el bloque entero es el disparador del modal (+). */
  const idxAcc = idxCuarto !== null && idxCuarto < cuartoCount ? idxCuarto : null;
  /* Ø actual del desplegable: el MODO de la sección ('auto' o su Ø manual), no el Ø efectivo
   * resuelto — con el efectivo, elegir 'auto' parecía no entrar (el select volvía solo). */
  const dnActual = String(f.dnNominal || f.dn || 'auto');
  const dnEnLista = (DIAMETROS_MONTANTE as readonly string[]).includes(dnActual);
  const leqTxt = f.Leq !== null && f.Leq > 0 ? `Leq ${fmt(f.Leq)} m` : '';
  const interiorAcc =
    f.acc || leqTxt ? (
      <>
        {f.acc ? <span>{f.acc}</span> : null}
        {leqTxt ? <span style={{ color: '#fff', fontWeight: 700 }}>{leqTxt}</span> : null}
      </>
    ) : null;
  return (
    <tr>
      <td className="c" style={{ ...TDC, textAlign: 'left', fontWeight: 700 }}>
        {f.desde || '—'}
      </td>
      <td className="c" style={{ ...TDC, textAlign: 'left', fontWeight: 700 }}>
        {f.hasta || '—'}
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
        {edit &&
        puedeEditar &&
        onDnManual &&
        (f.dnKey !== null || (idxCuarto !== null && idxCuarto < cuartoCount)) ? (
          <select
            value={dnActual}
            aria-label={`Diámetro del tramo ${f.desde} a ${f.hasta}`}
            title="Diámetro con el que se calcula el tramo (auto = el de la sección del montante de ese piso)"
            onChange={(e) => onDnManual(f, f.dnKey ? null : idxCuarto, e.target.value)}
            style={{
              fontSize: 11,
              padding: '0 2px',
              maxWidth: 78,
              background: 'var(--bg2)',
              color: 'var(--txt)',
              border: '1px solid var(--line)',
              borderRadius: 2,
            }}
          >
            {dnEnLista ? null : <option value={dnActual}>{dnActual} (guardado)</option>}
            {DIAMETROS_MONTANTE.map((d) => (
              <option key={d} value={d}>
                {d === 'auto' ? 'auto' : d}
              </option>
            ))}
          </select>
        ) : (
          f.dnUsado || (f.dn && f.dn !== 'auto' ? f.dn : f.dn === 'auto' ? 'auto' : '—')
        )}
      </td>
      <td className="c" style={TDC}>
        {f.L !== null ? fmt(f.L) : '—'}
      </td>
      <td className="c" style={{ ...TDC, textAlign: 'left' }}>
        {idxAcc !== null && onEditarAccesorios ? (
          <button
            type="button"
            onClick={() => onEditarAccesorios(idxAcc)}
            aria-label={`Accesorios del tramo ${f.desde} a ${f.hasta}`}
            title="Agregar o modificar los accesorios del tramo"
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
            {interiorAcc ? (
              <>
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {interiorAcc}
                </span>
                <span
                  aria-hidden="true"
                  title="Agregar accesorio"
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    color: 'var(--acc)',
                    marginLeft: 6,
                  }}
                >
                  +
                </span>
              </>
            ) : (
              <span style={{ color: 'var(--acc)' }}>Agregar accesorios</span>
            )}
          </button>
        ) : interiorAcc ? (
          <div style={ACC_TXT}>{interiorAcc}</div>
        ) : (
          <span style={{ color: 'var(--txt3)' }}>—</span>
        )}
      </td>
      <td className="c" style={TDC}>
        {f.zi !== null ? fmt(f.zi) : '—'}
      </td>
      <td className="c" style={TDC}>
        {f.zf !== null ? fmt(f.zf) : '—'}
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
      <td className="c" style={TDC} data-leq-origen={f.LeqManual !== null ? 'manual' : 'auto'}>
        {celdaEditable(
          on,
          <input
            type="text"
            inputMode="decimal"
            data-leq={clave}
            value={draft?.clave === clave ? draft.val : valorLeqPersistido(f)}
            aria-label={`Leq del tramo ${f.desde} a ${f.hasta}${f.LeqManual !== null ? ' (manual)' : ' (automática)'}`}
            aria-invalid={error?.clave === clave}
            title={tituloLeq(f, puedeLeq, error, clave)}
            style={{ ...IN_CELDA, fontSize: 13, width: 58 }}
            onFocus={(e) => {
              if (!on) return;
              leq.onFocus(clave, e.currentTarget);
            }}
            onChange={(e) => {
              if (!on) return;
              leq.onChange(clave, f, e.target.value);
            }}
            onBlur={(e) => leq.onBlur(clave, f, idxCuarto, e.currentTarget)}
            onKeyDown={(e) => {
              if (!on) return;
              leq.onKeyDown(clave, f, idxCuarto, e);
            }}
          />,
        )}
        <button
          type="button"
          disabled={!mostrarRestaurar}
          onClick={() => {
            leq.limpiar(clave);
            onLeqManual?.(f, idxCuarto, null);
          }}
          aria-label={`Restaurar Leq automática del tramo ${f.desde} a ${f.hasta}`}
          title="Restaurar automático: quita la Leq manual y vuelve a la de los accesorios actuales"
          style={{
            display: 'block',
            margin: '2px auto 0',
            padding: '0 4px',
            fontSize: 10,
            border: '1px solid var(--line)',
            borderRadius: 3,
            background: 'transparent',
            color: 'var(--txt2)',
            cursor: mostrarRestaurar ? 'pointer' : 'default',
            visibility: mostrarRestaurar ? 'visible' : 'hidden',
          }}
        >
          Restaurar
        </button>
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
          textAlign: 'center',
          verticalAlign: 'middle',
        }}
      >
        <ChipEstado
          estado={f.estado}
          detalle={f.err}
          valor={
            f.estado === 'V alta' && f.V !== null
              ? `${fmt(f.V)} m/s`
              : f.estado === 'P baja' && f.Pini !== null
                ? `${fmt(f.Pini)} psi`
                : f.estado === 'P alta' && f.Pini !== null && f.Pfin !== null
                  ? `${fmt(Math.max(f.Pini, f.Pfin))} psi`
                  : undefined
          }
        />
        {montantePendiente ? (
          <button
            type="button"
            data-lectura=""
            onClick={() => piso && alIrAlPiso?.(piso)}
            disabled={!alIrAlPiso}
            title="Este nudo no tiene sección de montante asociada en su piso: ir al piso para asociarla"
            style={{
              display: 'block',
              marginTop: 2,
              fontSize: 11,
              fontWeight: 700,
              padding: '1px 6px',
              borderRadius: 8,
              border: '1px solid var(--line)',
              background: 'transparent',
              color: 'var(--txt2)',
              cursor: alIrAlPiso ? 'pointer' : 'default',
              whiteSpace: 'nowrap',
            }}
          >
            Montante pendiente
          </button>
        ) : null}
      </td>
    </tr>
  );
}
