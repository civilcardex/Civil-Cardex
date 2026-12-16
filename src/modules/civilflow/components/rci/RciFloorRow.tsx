import type { ReactElement } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { celdaEditable } from './RCIEditableCell.tsx';
import type { FilaTipologia } from '../../utils/rci/RCIRowsModel.ts';
import type { PisoRow } from '../../lib/rci/types.ts';
import {
  RciFloorAssignmentCell,
  RciFloorDesignCells,
  type RciFloorCellError,
} from './RCIFloorDesignCells.tsx';

interface FilaPisoProps {
  f: FilaTipologia;
  edit: boolean;
  tipos: { tipo: string; rep: string; count: number }[];
  setPiso: (i: number, k: keyof PisoRow) => (v: string) => void;
  err: RciFloorCellError | null;
  setErr: (error: RciFloorCellError | null) => void;
  sProy: (k: 'K' | 'Pmin' | 'S' | 'L' | 'Dmuro') => string;
  numCel: (f: FilaTipologia, k: 'S' | 'L') => ReactElement;
  /** Valor visible del nivel tipo: el borrador mientras se escribe, o el persistido. */
  tipoValor: string;
  /** La fila quedó sin nivel tipo mientras otra sí lo tiene (error visual). */
  pendienteTipo: boolean;
  conAlmacen: boolean;
  zonasCount: number;
  /** Abre el modal de zonas de ESTE piso; la identidad del piso la guarda la tabla. */
  alAbrirZonas: () => void;
  alCambiarTipo: (valor: string) => void;
  alConfirmarTipo: (valor: string) => void;
  alCancelarTipo: () => void;
  alAsignar: (i: number, tipo: string) => void;
}

/** Muestra los criterios de una planta y permite editar su tipología. Ej: cambiar la fila del piso 2 debe conservar la zona del piso 1. */
export function RciFloorRow({
  f,
  edit,
  tipos,
  setPiso,
  err,
  setErr,
  sProy,
  numCel,
  tipoValor,
  pendienteTipo,
  conAlmacen,
  zonasCount,
  alAbrirZonas,
  alCambiarTipo,
  alConfirmarTipo,
  alCancelarTipo,
  alAsignar,
}: FilaPisoProps) {
  /* La fila es el ancla de «Ir al dato» del piso base (Criterios/Rectángulo):
     tabIndex -1 permite enfocarla sin abrir la edición de la tabla. */
  return (
    <tr tabIndex={-1} data-campo={`piso:${f.i}:riesgo`}>
      <td className="ds-td-13 ds-td-bg3 c" title="Del plano (no editable aquí)">
        {f.nombre}{' '}
        {f.esRep ? <InfoPopover texto="Piso representativo de su tipología">★</InfoPopover> : null}
      </td>
      <td className="ds-td-13 ds-td-bg3 c">{f.npt}</td>
      <td className="ds-td-13 c">
        {/* Uso: solo se edita con EDITAR activado (ped. usuario). */}
        {celdaEditable(
          edit,
          <input
            value={f.uso}
            onChange={(e) => setPiso(f.i, 'uso')(e.target.value)}
            title={
              String(f.uso ?? '').trim() === ''
                ? 'Campo obligatorio: digite el uso del piso.'
                : undefined
            }
            className={`ds-celda12 ds-px-84${String(f.uso ?? '').trim() === '' ? ' ds-err-border' : ''}`}
          />,
        )}
      </td>
      <td className="ds-td-13 c">
        {/* Nivel tipo DIGITADO: nace vacío, MAYÚSCULA, distinto de `planta` (el id del
            plano que el motor usa para su red). El ★ se decide al crearlo y manda. */}
        {celdaEditable(
          edit,
          <input
            value={tipoValor}
            onChange={(e) => alCambiarTipo(e.target.value)}
            onBlur={(e) => alConfirmarTipo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                alConfirmarTipo(e.currentTarget.value);
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                /* React aún no ha re-renderizado: devolver el valor persistido ANTES
                   del blur, si no onBlur confirmaría el borrador que se está cancelando. */
                e.currentTarget.value = f.pisoTipo ?? '';
                alCancelarTipo();
                e.currentTarget.blur();
              }
            }}
            className={`ds-celda12 ds-px-60${
              pendienteTipo || (err && err.i === f.i && err.k === 'pisoTipo')
                ? ' ds-err-border'
                : ''
            }`}
            aria-label={`Nivel tipo de ${f.nombre}`}
            aria-invalid={pendienteTipo || Boolean(err && err.i === f.i && err.k === 'pisoTipo')}
            title={
              err && err.i === f.i && err.k === 'pisoTipo'
                ? err.msg
                : pendienteTipo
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
            title={
              String(f.almacen ?? '').trim() === ''
                ? 'Campo obligatorio: elija Sí o No (las zonas se registran aparte).'
                : undefined
            }
            onChange={(e) => {
              setErr(null);
              setPiso(f.i, 'almacen')(e.target.value);
            }}
            className={`ds-celda12 ds-px-58${String(f.almacen ?? '').trim() === '' ? ' ds-err-border' : ''}`}
          >
            <option value="" disabled />
            <option value="No">No</option>
            <option value="Sí">Sí</option>
          </select>,
        )}
      </td>
      <td className="ds-td-13 c" data-campo={`piso:${f.i}:zonas`}>
        {/* Sin almacenamiento no se ofrecen fichas de zona. */}
        {conAlmacen ? (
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
              onClick={alAbrirZonas}
            >
              {zonasCount ? `${zonasCount} zona${zonasCount > 1 ? 's' : ''}` : 'Agregar zona'}
            </button>
          ) : zonasCount ? (
            <span
              title="Active EDITAR para gestionar las zonas de este piso"
              style={{ color: 'var(--txt2)' }}
            >
              {zonasCount} zona{zonasCount > 1 ? 's' : ''}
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
      <RciFloorAssignmentCell f={f} edit={edit} tipos={tipos} onAssign={alAsignar} />
    </tr>
  );
}
