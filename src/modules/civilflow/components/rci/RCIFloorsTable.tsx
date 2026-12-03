/** Bloque "Pisos del edificio" de la pestaña Tipologías RCI (extraído de RCITypologies por el
 *  guard de líneas): la tabla de pisos del PLANO con EDITAR en el header y los paneles «Ver
 *  ayuda» de sus columnas. El ALMACENAMIENTO es por piso (vacío/No/Sí) y su celda «Zonas»
 *  abre el modal de fichas al activar EDITAR. Ej: <TablaPisos ctx={ctx} filas={filas} ... />. */
import { useRef, useState, type ReactElement } from 'react';
import { EditTablaBtn, SecRci, useEditarTabla } from './RCIUI.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { celdaEditable } from './RCIEditableCell.tsx';
import type { FilaTipologia } from '../../utils/rci/RCIRowsModel.ts';
import {
  FLOOR_COLUMN_COUNT,
  FLOOR_TYPE_COLUMN,
  RciFloorColumnHelp,
  RciFloorHeader,
} from './RCIFloorHeader.tsx';
import {
  RciFloorAssignmentCell,
  RciFloorDesignCells,
  type RciFloorCellError,
} from './RCIFloorDesignCells.tsx';
import { RCIStorageZonesModal } from './RCIStorageZonesModal.tsx';
import type { RciCtx } from './RCIUI.tsx';
import { HZ } from '../../lib/rci/tables.ts';
import type { PisoRow, RciState } from '../../lib/rci/types.ts';
import { indexarZonasPorPiso, pisoDeZona } from '../../lib/rci/storageZones.ts';
import { esRepDeTipo, normalizarTipo, repDeTipo } from '../../utils/rci/rciTypes.ts';
function TablaPisos({
  filas,
  nota,
  tipos = [],
  asignar,
  renombrar,
  setPiso,
  globalEstado,
  ctx,
}: {
  filas: FilaTipologia[];
  /** Nota del header: cuántos pisos y tipologías hay. */
  nota: string;
  /** Niveles tipo existentes con su ★ y número de pisos: opciones de Asignación. */
  tipos: { tipo: string; rep: string; count: number }[];
  /** Asigna un nivel tipo (copia criterios del ★) o lo quita con ''. */
  asignar: (i: number, tipo: string) => void;
  /** Renombra el tipo en todos sus pisos; devuelve un mensaje si el nombre ya existe. */
  renombrar: (viejo: string, nuevo: string) => string | null;
  setPiso: (i: number, k: keyof PisoRow) => (v: string) => void;
  /** Estado completo del proyecto (para los placeholders de la global). */
  globalEstado?: RciState | null;
  /** Contexto RCI: el modal de zonas edita clas.zonasAlmacenamiento vía ctx.editar. */
  ctx: RciCtx;
}) {
  const [edit, toggleEdit] = useEditarTabla();
  /* Panel «Ver ayuda» de las columnas (el phelp del HTML): una clave a la vez. */
  const [ph, setPh] = useState<string | null>(null);
  /* Modal de zonas: índice del piso abierto (o reasignación de huérfanas). */
  const [zonasPiso, setZonasPiso] = useState<number | null>(null);
  const [reasignar, setReasignar] = useState(false);
  /* Chequeo de RANGOS en S/L/DMR (mismo gesto que GrupoTabla: inválido se ve rojo pero NO se
   * guarda; al salir del input la celda vuelve al valor persistido). Límites por RIESGO del
   * piso: S 1,8–S máx · L 1,8–L máx · DMR ≤ S máx/2 (NFPA 13, mismos de Verificaciones). */
  const [borrador, setBorrador] = useState<{ i: number; k: string; val: string } | null>(null);
  const [err, setErr] = useState<RciFloorCellError | null>(null);
  /* Nivel tipo: borrador local con commit en blur/Enter. Escribir carácter a carácter crearía
     y renombraría tipos intermedios («A» → «AB») propagando el cambio a todos los pisos. */
  const [tipoDraft, setTipoDraft] = useState<{ i: number; val: string } | null>(null);
  /* Enter dispara commit y blur en la misma pulsación: la firma evita aplicar dos veces. */
  const tipoCommitRef = useRef<string | null>(null);
  /* Vacío por defecto. En cuanto una fila trae tipo, TODAS deben traerlo — validación SOLO
     VISUAL: la celda se puede borrar y reescribir libremente. */
  const conPlanta = filas.some((f) => String(f.pisoTipo ?? '').trim() !== '');
  const sinPlanta = conPlanta ? filas.filter((f) => !String(f.pisoTipo ?? '').trim()) : [];
  const commitTipo = (f: FilaTipologia, v: string): void => {
    setTipoDraft(null);
    const nuevo = v.trim().toUpperCase();
    const firma = `${f.i}:${nuevo}`;
    if (tipoCommitRef.current === firma) return;
    tipoCommitRef.current = firma;
    const actual = String(f.pisoTipo ?? '')
      .trim()
      .toUpperCase();
    if (nuevo === actual) return;
    setErr(null);
    /* Editar el nombre en el ★ renombra el tipo en TODOS sus pisos (incluidas variantes). */
    if (actual && esRepDeTipo(ctx.estado, f.i) && nuevo) {
      const mensaje = renombrar(actual, nuevo);
      if (mensaje) setErr({ i: f.i, k: 'pisoTipo', msg: mensaje });
      return;
    }
    asignar(f.i, nuevo);
  };
  const hzDe = (riesgo: string): (typeof HZ)[string] => HZ[riesgo] || HZ['Riesgo leve'];
  /* Almacenamiento POR PISO: la restricción de G2 aplica solo a los pisos con «Sí». */
  const conAlmacenDe = (f: FilaTipologia): boolean => String(f.almacen) === 'Sí';
  /* Fichas de zonas por piso (contador de la celda) y huérfanas (piso que ya no existe). */
  const zonas = ctx.estado.clas.zonasAlmacenamiento ?? [];
  const clavesVivas = new Set(filas.map(pisoDeZona).filter(Boolean));
  const { porPiso, huerfanas } = indexarZonasPorPiso(clavesVivas, zonas);
  const zonasDe = (f: FilaTipologia) => porPiso.get(pisoDeZona(f)) ?? [];
  /* Un piso asignado a un tipo se calcula con la RED del ★. Si su plano tiene trazos propios,
     avisamos: siguen guardados pero el motor no los usa (nada de silencios). */
  const estadoVivo = globalEstado ?? ctx.estado;
  const conRedPropia = filas.filter((f) => {
    const tipo = normalizarTipo(f.pisoTipo);
    if (!tipo) return false;
    /* Una VARIANTE ya se calcula con su propia red: no es una red «sin usar». */
    const gid = ctx.tips?.tipOf[f.i];
    if (gid && ctx.tips?.groups.find((g) => g.id === gid)?.variante) return false;
    const nombreRep = repDeTipo(estadoVivo, tipo);
    if (!nombreRep || nombreRep === f.nombre) return false;
    const repFila = estadoVivo.pisos.rows.find((r) => r.nombre === nombreRep);
    const plantaRep = String(repFila?.planta || '')
      .trim()
      .toUpperCase();
    const plantaFila = String(f.planta || '')
      .trim()
      .toUpperCase();
    return plantaFila !== plantaRep && !!estadoVivo.redes?.[plantaFila];
  });
  /** Valor GLOBAL del proyecto para un campo (placeholder de K/Pmin/S/L cuando la fila está vacía). */
  const sProy = (k: 'K' | 'Pmin' | 'S' | 'L' | 'Dmuro'): string => {
    const v = globalEstado?.roc?.[k];
    return v === undefined || v === null || v === '' ? '' : String(v);
  };
  const rangoDe = (k: 'S' | 'L', riesgo: string): { min?: number; max?: number } => {
    const hz = hzDe(riesgo);
    return k === 'S' ? { min: 1.8, max: hz.s } : { min: 1.8, max: hz.l };
  };
  const txtRango = (rg: { min?: number; max?: number }): string => {
    const partes: string[] = [];
    if (rg.min !== undefined) partes.push(`mínimo ${rg.min}`);
    if (rg.max !== undefined) partes.push(`máximo ${rg.max}`);
    return partes.join(' y ');
  };
  /** Cambio de S/L/DMR con rango: valida y solo persiste lo válido (vacío siempre pasa: DMR
   *  vacía = hereda la global). Ej: S=6 en riesgo leve (máx 4,6) → rojo y sin guardar. */
  const onChangeNum = (f: FilaTipologia, k: 'S' | 'L', v: string): void => {
    if (v === '') {
      setBorrador(null);
      setErr(null);
      setPiso(f.i, k)('');
      return;
    }
    const rg = rangoDe(k, f.riesgo);
    const n = parseFloat(v.replace(',', '.'));
    const fuera =
      isNaN(n) || (rg.min !== undefined && n < rg.min) || (rg.max !== undefined && n > rg.max);
    if (fuera) {
      setBorrador({ i: f.i, k, val: v });
      setErr({ i: f.i, k, msg: `Fuera de rango: ${txtRango(rg)} — no se guarda.` });
      return;
    }
    setBorrador(null);
    setErr(null);
    setPiso(f.i, k)(v);
  };
  const numCel = (f: FilaTipologia, k: 'S' | 'L'): ReactElement => (
    <input
      type="number"
      step="any"
      value={borrador && borrador.i === f.i && borrador.k === k ? borrador.val : String(f[k] ?? '')}
      onChange={(e) => onChangeNum(f, k, e.target.value)}
      onBlur={() => {
        setBorrador(null);
        setErr(null);
      }}
      title={err && err.i === f.i && err.k === k ? err.msg : undefined}
      className={`ds-celda12 ds-px-32${err && err.i === f.i && err.k === k ? ' ds-err-border' : ''}`}
    />
  );
  /* La cubierta no participa en la tabla ni en el desplegable: sin rociadores, no tiene red
   * que calcular. Match EXACTO del nombre («Cubierta técnica» sigue siendo piso editable).
   * Se filtra SOLO la vista — los datos quedan intactos para el motor. */
  return (
    <SecRci
      id="tipologias"
      titulo="Pisos del edificio"
      nota={nota}
      icono="/iconos/pisos_edificio.webp"
      extra={<EditTablaBtn on={edit} onToggle={toggleEdit} />}
    >
      <TableScroll label="Tabla de pisos del edificio" className="ds-scroll-x">
        <table className="ds-tbl-12 tbl">
          <caption className="sr-only">Pisos y tipologías</caption>
          <RciFloorHeader ph={ph} setPh={setPh} />
          <tbody>
            {filas.map((f) => (
              /* La fila es el ancla de «Ir al dato» del piso base (Criterios/Rectángulo):
                 tabIndex -1 permite enfocarla sin abrir la edición de la tabla. */
              <tr key={f.i} tabIndex={-1} data-campo={`piso:${f.i}:riesgo`}>
                <td className="ds-td-13 ds-td-bg3 c" title="Del plano (no editable aquí)">
                  {f.nombre}{' '}
                  {f.esRep ? <span title="Piso representativo de su tipología">★</span> : null}
                </td>
                <td className="ds-td-13 ds-td-bg3 c">{f.npt}</td>
                <td className="ds-td-13 c">
                  {/* Uso: solo se edita con EDITAR activado (ped. usuario). */}
                  {celdaEditable(
                    edit,
                    <input
                      value={f.uso}
                      onChange={(e) => setPiso(f.i, 'uso')(e.target.value)}
                      className="ds-celda12 ds-px-84"
                    />,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {/* Nivel tipo DIGITADO: nace vacío, MAYÚSCULA, distinto de `planta` (el id del
                      plano que el motor usa para su red). El ★ se decide al crearlo y manda. */}
                  {celdaEditable(
                    edit,
                    <input
                      value={tipoDraft?.i === f.i ? tipoDraft.val : (f.pisoTipo ?? '')}
                      onChange={(e) => {
                        setErr(null);
                        tipoCommitRef.current = null;
                        setTipoDraft({ i: f.i, val: e.target.value.toUpperCase() });
                      }}
                      onBlur={(e) => commitTipo(f, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitTipo(f, e.currentTarget.value);
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          /* React aún no ha re-renderizado: devolver el valor persistido ANTES
                             del blur, si no onBlur confirmaría el borrador que se está cancelando. */
                          e.currentTarget.value = f.pisoTipo ?? '';
                          tipoCommitRef.current = `${f.i}:${normalizarTipo(f.pisoTipo)}`;
                          setTipoDraft(null);
                          e.currentTarget.blur();
                        }
                      }}
                      className={`ds-celda12 ds-px-60${
                        sinPlanta.some((x) => x.i === f.i) ||
                        (err && err.i === f.i && err.k === 'pisoTipo')
                          ? ' ds-err-border'
                          : ''
                      }`}
                      aria-label={`Nivel tipo de ${f.nombre}`}
                      aria-invalid={
                        sinPlanta.some((x) => x.i === f.i) ||
                        Boolean(err && err.i === f.i && err.k === 'pisoTipo')
                      }
                      title={
                        err && err.i === f.i && err.k === 'pisoTipo'
                          ? err.msg
                          : sinPlanta.some((x) => x.i === f.i)
                            ? 'Completa el piso tipo: si un piso tiene planta, todos deben tenerla.'
                            : undefined
                      }
                    />,
                  )}
                </td>
                <td className="ds-td-13 c" data-campo={`piso:${f.i}:almacen`}>
                  {celdaEditable(
                    edit,
                    <select
                      value={f.almacen}
                      aria-label={`Almacenamiento de ${f.nombre}`}
                      onChange={(e) => {
                        setErr(null);
                        setPiso(f.i, 'almacen')(e.target.value);
                      }}
                      className="ds-celda12 ds-px-58"
                    >
                      <option value="" disabled />
                      <option value="No">No</option>
                      <option value="Sí">Sí</option>
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c" data-campo={`piso:${f.i}:zonas`}>
                  {/* Sin almacenamiento no se ofrecen fichas de zona. */}
                  {conAlmacenDe(f) ? (
                    /* La celda Zonas SOLO abre el modal con EDITAR activo (ped. 2026-11-27);
                       sin EDITAR muestra el conteo como texto plano, sin botón. */
                    edit ? (
                      <button
                        type="button"
                        /* Pequeño y discreto (ped. 2026-11-27): bordes sí, color no. */
                        style={{
                          border: '1px solid var(--line)',
                          background: 'var(--bg3)',
                          color: 'var(--txt2)',
                          fontWeight: 500,
                          fontSize: 11,
                          padding: '1px 10px',
                          borderRadius: 'var(--r, 6px)',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                        title="Zonas de almacenamiento de este piso"
                        onClick={() => setZonasPiso(f.i)}
                      >
                        {zonasDe(f).length
                          ? `${zonasDe(f).length} zona${zonasDe(f).length > 1 ? 's' : ''}`
                          : 'Agregar zona'}
                      </button>
                    ) : zonasDe(f).length ? (
                      <span
                        title="Active EDITAR para gestionar las zonas de este piso"
                        style={{ color: 'var(--txt2)' }}
                      >
                        {zonasDe(f).length} zona{zonasDe(f).length > 1 ? 's' : ''}
                      </span>
                    ) : (
                      '—'
                    )
                  ) : (
                    '—'
                  )}
                </td>
                <RciFloorDesignCells
                  f={f}
                  edit={edit}
                  err={err}
                  setErr={setErr}
                  setPiso={setPiso}
                  sProy={sProy}
                  numCel={numCel}
                />
                <RciFloorAssignmentCell
                  f={f}
                  edit={edit}
                  tipos={tipos}
                  onAssign={(i, tipo) => {
                    setErr(null);
                    asignar(i, tipo);
                  }}
                />
              </tr>
            ))}
            {filas.length === 0 && (
              <tr>
                <td colSpan={FLOOR_COLUMN_COUNT} className="ds-td-13 ds-td-txt3">
                  Sin pisos: confirme planos en el proyecto para registrarlos aquí.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>
      {/* Alerta de rango (misma frase que GrupoTabla): la celda inválida se ve roja y el valor
       *  NO se guarda — al salir del input vuelve al valor persistido. */}
      {err ? (
        <p role="alert" className="rci-err-note">
          {filas.find((f) => f.i === err.i)?.nombre || `Piso ${err.i + 1}`}: {err.msg}
        </p>
      ) : null}
      {sinPlanta.length > 0 && !err ? (
        <p role="alert" className="rci-err-note rci-err-note-highlight">
          <b>Nivel tipo pendiente</b> en {sinPlanta.length} de {filas.length} piso(s):{' '}
          {sinPlanta.map((f) => f.nombre).join(', ')}. Completa la columna {FLOOR_TYPE_COLUMN}.
        </p>
      ) : null}
      {conRedPropia.length > 0 ? (
        <p role="status" className="rci-err-note rci-err-note-highlight">
          <b>Red propia sin usar</b>: {conRedPropia.map((f) => f.nombre).join(', ')} tiene(n) trazos
          en su plano, pero al pertenecer a un nivel tipo se calcula con la red del piso ★. Asigne
          el tipo solo a plantas iguales.
        </p>
      ) : null}
      {/* Zonas por reasignar: fichas cuyo piso ya no existe — la reasignación es explícita
          (plan 2026-11-27): se conservan y nunca se infiere su destino por nombre. */}
      {huerfanas.length > 0 ? (
        <p
          role="status"
          tabIndex={-1}
          data-campo="zonas-reasignar"
          className="rci-err-note rci-err-note-highlight"
        >
          <b>Zonas por reasignar</b>: {huerfanas.length} ficha(s) cuyo piso ya no existe o quedó sin
          asignar.{' '}
          <button type="button" className="btn" onClick={() => setReasignar(true)}>
            Reasignar zonas
          </button>
        </p>
      ) : null}
      {/* Modal de zonas del piso abierto (celda Zonas) y el de reasignación de huérfanas. */}
      {zonasPiso !== null && filas[zonasPiso] ? (
        <RCIStorageZonesModal
          ctx={ctx}
          puedeAgregar={edit}
          piso={{
            clave: pisoDeZona(filas[zonasPiso]),
            nombre: filas[zonasPiso].nombre,
          }}
          onClose={() => setZonasPiso(null)}
        />
      ) : null}
      {reasignar ? (
        <RCIStorageZonesModal ctx={ctx} piso={null} onClose={() => setReasignar(false)} />
      ) : null}
      {/* Panel «Ver ayuda» (el phelp del HTML): tarjeta compartida con la ayuda de la columna. */}
      <RciFloorColumnHelp ph={ph} onClose={() => setPh(null)} />
    </SecRci>
  );
}
export { TablaPisos };
