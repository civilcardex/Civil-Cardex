import { useRef, useState } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { TD } from '../../styles/sharedTableStyles.ts';
import { filasGabinete, fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import { celdaEditable, IN_CELDA } from './RCIEditableCell.tsx';
import { ACC_TXT } from './RCIInputTableStyles.ts';
import { DIAMETROS_MONTANTE } from '../../utils/rci/rowsModel/defaults.ts';

const TDC = { ...TD, fontSize: 14, padding: '2px 4px' } as const;

/** Estilo del chip de estado de la ruta: color y tono por resultado. */
const CHIP_ESTADO: Record<
  string,
  { fg: string; bg: string; bd: string; title: string; label?: string }
> = {
  OK: {
    fg: 'var(--succ, #5DBB83)',
    bg: 'rgba(93,187,131,.14)',
    bd: 'rgba(93,187,131,.55)',
    title: 'Tramo dentro de los límites de velocidad y presión',
  },
  'P alta': {
    label: 'Presión alta',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'Presión por encima del límite de los componentes en este tramo',
  },
  'P baja': {
    label: 'Presión baja',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'Presión por debajo del mínimo requerido en la salida de este piso',
  },
  'V alta': {
    label: 'Velocidad alta',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'La velocidad supera el máximo del proyecto. Revise el diámetro del tramo.',
  },
  'Válv. reguladora': {
    label: 'Válvula reguladora',
    fg: '#E0A400',
    bg: 'rgba(224,164,0,.15)',
    bd: 'rgba(224,164,0,.5)',
    title: 'La salida de manguera de este piso exige válvula reguladora',
  },
  'Falta reguladora': {
    label: 'Falta reguladora',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'Se requiere válvula reguladora y la columna V. reg. está en «No» (Tipologías)',
  },
  Incompleto: {
    fg: 'var(--txt3)',
    bg: 'rgba(148,163,178,.12)',
    bd: 'var(--line)',
    title: 'Faltan datos o el cálculo del tramo no cerró',
  },
  'Sin tramo': {
    fg: 'var(--txt2)',
    bg: 'rgba(148,163,178,.10)',
    bd: 'var(--line)',
    title: 'El cuarto de bombas aún no tiene tramo guardado: créelo con el botón',
  },
};

function ChipEstado({
  estado,
  detalle,
  valor,
}: {
  estado: string;
  detalle?: string | null;
  valor?: string;
}) {
  const s = CHIP_ESTADO[estado] ?? {
    fg: 'var(--txt2)',
    bg: 'transparent',
    bd: 'var(--line)',
    title: '',
  };
  const label = s.label ?? estado;
  return (
    <InfoPopover
      texto={
        <div style={{ borderLeft: `3px solid ${s.fg}`, paddingLeft: 10, overflowWrap: 'anywhere' }}>
          <strong style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>
            {label}
            {valor && ` · ${valor}`}
          </strong>
          {detalle || s.title}
        </div>
      }
      etiquetaEstilo={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '1px 8px',
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 700,
        lineHeight: 1.5,
        color: s.fg,
        background: s.bg,
        border: `1px solid ${s.bd}`,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          background: 'currentColor',
          flexShrink: 0,
        }}
      />
      {label}
    </InfoPopover>
  );
}

type FilaGab = ReturnType<typeof filasGabinete>[number];
type ErrorLeq = { clave: string; msg: string };

interface CabinetFloorRowsProps {
  /** Filas de la ruta del montante ya preparadas, una por tramo entre pisos. */
  filas: ReturnType<typeof filasGabinete>;
  /** Modo edición de la tabla Ruta (botón propio): solo la celda Leq (Longitud Equivalente, Leq) se habilita. */
  edit: boolean;
  /** Permiso de escritura (WriteGuard): sin él no se edita ni se restaura, aunque la tabla esté en EDITAR. */
  puedeEditar: boolean;
  /** N.º de filas persistidas del cuarto (Base→CB…): índice válido para guardar la Leq manual del cuarto. */
  cuartoCount: number;
  /** Pisos (nombre) cuyo nudo inicial no tiene sección de montante asociada: aviso «Montante pendiente». */
  pisosMontantePendiente?: ReadonlySet<string>;
  /** Enlace al piso pendiente (Tipologías → Pisos del edificio, celda Salidas). */
  alIrAlPiso?: (nombrePiso: string) => void;
  /** Persiste la Leq manual: número ≥ 0 (0 explícito vale) o null = restaurar automático/vaciar. */
  onLeqManual?: (fila: FilaGab, cuartoIdx: number | null, valor: number | null) => void;
  /** Avisar al padre de una Leq digitada inválida (bloquea LISTO y muestra el aviso bajo la tabla). */
  alCambiarError?: (error: ErrorLeq | null) => void;
  /** true si hay ruta pero el cuarto de bombas no tiene tramo Base→CB guardado: se muestra la
   *  fila final para crearlo (no se fabrica solo). */
  faltaCuarto?: boolean;
  /** Crea y persiste el tramo Base→CB de referencia desde la propia tabla. */
  onCrearCuarto?: () => void;
  /** Abre el editor de accesorios de una fila del cuarto (índice persistido). */
  onEditarAccesorios?: (cuartoIdx: number) => void;
  /** Cambia el Ø del tramo: por identidad de piso (dnKey) o de la fila del cuarto. */
  onDnManual?: (fila: FilaGab, cuartoIdx: number | null, valor: string) => void;
}

/** Nombre del piso de un nudo «Gab P2» o «Cambio P2»; null en Base/CB. Ej: 'Gab P2' → 'P2'. */
const pisoDe = (desde: string): string | null =>
  desde.startsWith('Gab ') ? desde.slice(4) : desde.startsWith('Cambio ') ? desde.slice(7) : null;

/** Filas de la ruta del montante con 21 columnas (contrato §2.4 del plan): Desde/Hasta separados,
 *  Ø efectivo único por sección del piso inicial, cotas y Leq (Longitud Equivalente, Leq) como
 *  resultado. En edición solo la celda Leq es editable (manual sustituye la automática; vacío =
 *  Auto; 0 explícito persiste); Accesorios muestra la misma Leq efectiva sin segundo campo.
 *  Ej: fila automática de 8 m editada a 10 m → L total sube 2 m y Accesorios sigue con sus piezas. */
export function CabinetFloorRows({
  filas,
  edit,
  puedeEditar,
  cuartoCount,
  pisosMontantePendiente,
  alIrAlPiso,
  onLeqManual,
  alCambiarError,
  faltaCuarto,
  onCrearCuarto,
  onEditarAccesorios,
  onDnManual,
}: CabinetFloorRowsProps) {
  /* Borrador local de la celda enfocada: se confirma al salir/Enter (patrón Nivel tipo de Pisos);
   * Escape lo descarta sin tocar lo guardado. Lo inválido queda visible, no se guarda y se refocaliza. */
  const [draft, setDraft] = useState<{ clave: string; val: string } | null>(null);
  const [error, setError] = useState<ErrorLeq | null>(null);
  const baselineRef = useRef(new Map<string, string>());
  const dirtyRef = useRef(new Map<string, string>());
  const cancelRef = useRef(new Set<string>());

  const claveDe = (f: FilaGab, cuartoIdx: number | null): string =>
    f.rutaId ?? (cuartoIdx !== null ? `cuarto:${cuartoIdx}` : `tramo:${f.desde}->${f.hasta}`);
  /* Sin borrador se muestra el valor persistido formateado (coma, 2 decimales); la precisión
   * guardada no se toca porque sin tecleo no se persiste nada (dirty solo nace en onChange). */
  const valorPersistido = (f: FilaGab): string => {
    const v = f.LeqManual ?? f.Leq;
    return v !== null ? fmt(v) : '';
  };
  const limpiar = (clave: string): void => {
    dirtyRef.current.delete(clave);
    setDraft((d) => (d?.clave === clave ? null : d));
    if (error?.clave === clave) {
      setError(null);
      alCambiarError?.(null);
    }
  };
  /* Confirmación (blur/Enter): vacío = Auto; válido ≥0 persiste (coma o punto); inválido/negativo
   * no guarda, mantiene la edición y devuelve el foco a la celda con la causa en su title. */
  const confirmar = (
    clave: string,
    f: FilaGab,
    cuartoIdx: number | null,
    crudo: string,
    input: HTMLInputElement,
  ): boolean => {
    if (cancelRef.current.has(clave)) {
      cancelRef.current.delete(clave);
      return false;
    }
    if (!dirtyRef.current.has(clave)) {
      setDraft((d) => (d?.clave === clave ? null : d));
      return true;
    }
    const v = crudo.trim();
    if (v === '') {
      limpiar(clave);
      onLeqManual?.(f, cuartoIdx, null);
      return true;
    }
    const n = num(v);
    if (n === null || !Number.isFinite(n) || n < 0) {
      const msg =
        'Leq inválida: digite un número válido no negativo (coma o punto decimal) en metros, o vacío para automático — no se guarda.';
      setError({ clave, msg });
      alCambiarError?.({ clave, msg });
      input.focus();
      return false;
    }
    limpiar(clave);
    onLeqManual?.(f, cuartoIdx, n);
    return true;
  };

  let cuartoIdx = -1;
  return (
    <tbody>
      {filas.map((f, i) => {
        /* Las filas sin rutaId son las del cuarto persistido, en orden: su ajuste vive en su fila. */
        if (!f.rutaId) cuartoIdx++;
        const idxCuarto = f.rutaId ? null : cuartoIdx;
        const clave = claveDe(f, idxCuarto);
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
        /* Ø actual del desplegable: el de la sección del montante (dibujo) o el del cuarto. */
        const dnActual = String(f.dn || 'auto');
        const dnEnLista = (DIAMETROS_MONTANTE as readonly string[]).includes(dnActual);
        const leqTxt = f.Leq !== null && f.Leq > 0 ? `Leq ${fmt(f.Leq)} m` : '';
        const interiorAcc =
          f.acc || leqTxt ? (
            <>
              {f.acc ? <span>{f.acc}</span> : null}
              {leqTxt ? <span style={{ color: '#fff', fontWeight: 700 }}>{leqTxt}</span> : null}
            </>
          ) : null;
        const tituloLeq =
          error?.clave === clave
            ? error.msg
            : !puedeLeq
              ? 'Tramo sin cálculo: complete el dato faltante antes de ajustar la Leq (Longitud Equivalente).'
              : f.LeqManual !== null
                ? `Leq manual: ${fmt(f.LeqManual)} m; la automática es ${f.LeqAuto !== null ? `${fmt(f.LeqAuto)} m` : '—'}. Sustituye el total automático; vacío vuelve a Auto y 0 explícito se conserva.`
                : f.LeqAuto !== null
                  ? `Leq automática: ${fmt(f.LeqAuto)} m, sale de los accesorios del tramo.`
                  : 'Leq (Longitud Equivalente) sin cálculo.';
        return (
          <tr key={`${f.desde}-${f.hasta}-${i}`}>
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
            <td
              className="c"
              style={TDC}
              data-leq-origen={f.LeqManual !== null ? 'manual' : 'auto'}
            >
              {celdaEditable(
                on,
                <input
                  type="text"
                  inputMode="decimal"
                  data-leq={clave}
                  value={draft?.clave === clave ? draft.val : valorPersistido(f)}
                  aria-label={`Leq del tramo ${f.desde} a ${f.hasta}${f.LeqManual !== null ? ' (manual)' : ' (automática)'}`}
                  aria-invalid={error?.clave === clave}
                  title={tituloLeq}
                  style={{ ...IN_CELDA, fontSize: 13, width: 58 }}
                  onFocus={(e) => {
                    if (!on) return;
                    /* Sin teclear no se guarda nada (H-03): la base es lo que se veía al entrar. */
                    if (draft?.clave !== clave)
                      baselineRef.current.set(clave, e.currentTarget.value);
                  }}
                  onChange={(e) => {
                    if (!on) return;
                    const v = e.target.value;
                    setDraft({ clave, val: v });
                    if (v === (baselineRef.current.get(clave) ?? valorPersistido(f)))
                      dirtyRef.current.delete(clave);
                    else dirtyRef.current.set(clave, v);
                    if (error?.clave === clave) {
                      setError(null);
                      alCambiarError?.(null);
                    }
                  }}
                  onBlur={(e) =>
                    confirmar(clave, f, idxCuarto, e.currentTarget.value, e.currentTarget)
                  }
                  onKeyDown={(e) => {
                    if (!on) return;
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (confirmar(clave, f, idxCuarto, e.currentTarget.value, e.currentTarget))
                        e.currentTarget.blur();
                    } else if (e.key === 'Escape') {
                      /* Deshacer solo esta celda: se devuelve lo persistido antes del blur. */
                      cancelRef.current.add(clave);
                      dirtyRef.current.delete(clave);
                      setDraft((d) => (d?.clave === clave ? null : d));
                      if (error?.clave === clave) {
                        setError(null);
                        alCambiarError?.(null);
                      }
                      e.currentTarget.value = valorPersistido(f);
                      e.currentTarget.blur();
                    }
                  }}
                />,
              )}
              <button
                type="button"
                disabled={!mostrarRestaurar}
                onClick={() => {
                  limpiar(clave);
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
      })}
      {faltaCuarto ? (
        /* La ruta termina en Base: el tramo del cuarto (Base → CB) no existe todavía y se
         * ofrece crearlo con la fila de referencia editable, con la misma tabla y columnas. */
        <tr>
          <td className="c" style={{ ...TDC, textAlign: 'left', fontWeight: 700 }}>
            Base
          </td>
          <td className="c" style={{ ...TDC, textAlign: 'left', fontWeight: 700 }}>
            CB
          </td>
          {Array.from({ length: 8 }, (_, i) => (
            <td key={`v${i}`} className="c" style={TDC}>
              —
            </td>
          ))}
          {Array.from({ length: 10 }, (_, i) => (
            <td key={`r${i}`} className="c" style={TDC}>
              —
            </td>
          ))}
          <td className="c" style={{ ...TDC, textAlign: 'left' }}>
            <ChipEstado estado="Sin tramo" />
            <button
              type="button"
              disabled={!onCrearCuarto}
              onClick={onCrearCuarto}
              title="Crea el tramo Base → CB de referencia (5 m, acero SCH 10, 1 tee, 1 compuerta y 1 retención), editable después en Entradas → Montantes"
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
                cursor: onCrearCuarto ? 'pointer' : 'default',
                whiteSpace: 'nowrap',
              }}
            >
              Crear tramo
            </button>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}
