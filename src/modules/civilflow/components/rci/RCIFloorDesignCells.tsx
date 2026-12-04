import type { ReactElement } from 'react';
import {
  AUTO_SI_NO,
  CONSTR_OPCIONES,
  RIESGOS,
  SINO,
  SISTEMAS,
  type FilaTipologia,
} from '../../utils/rci/RCIRowsModel.ts';
import { RIESGOS_BAJO_MINIMO_ALMACENAMIENTO } from '../../lib/rci/tables.ts';
import type { PisoRow } from '../../lib/rci/types.ts';
import { celdaEditable } from './RCIEditableCell.tsx';

export type RciFloorCellError = { i: number; k: string; msg: string };

/** Ayuda corta por opción del desplegable Techo (title de cada option). */
const CONSTR_AYU: Record<string, string> = {
  [CONSTR_OPCIONES[0]]:
    'Losa de concreto, cubierta metálica, o combustible sin elementos que obstruyan — cobertura máx. riesgo leve 225 ft² (20,9 m²)',
  [CONSTR_OPCIONES[1]]:
    'Combustible obstruida: vigas o viguetas expuestas a 0,91 m o más entre ejes — cobertura máx. riesgo leve 168 ft² (15,6 m²)',
  [CONSTR_OPCIONES[2]]:
    'Combustible con elementos a menos de 0,91 m (3 ft) entre ejes — cobertura máx. riesgo leve 130 ft² (12,1 m²)',
};

/** Opciones de Salidas (NFPA 14, el catálogo SALIDAS del HTML). */
const SALIDAS: string[] = ['Ninguna', '2½"', '1½"', '2½" + 1½"'];

/** Construcción del techo (NFPA 13): el valor es el de CONSTR_OPCIONES (el mismo de Entradas →
 *  Clasificación) y la etiqueta es la corta del HTML (.pisos) para que el select quepa en 84 px.
 *  Ej: 'Combustible obstruida' se muestra 'Comb. ≥ 0,91'. */
const CONSTR_CORTO: [string, string][] = [
  [CONSTR_OPCIONES[0], 'No comb.'],
  [CONSTR_OPCIONES[1], 'Comb. ≥ 0,91'],
  [CONSTR_OPCIONES[2], 'Comb. < 0,91'],
];
/** Bloque "Pisos del edificio" (ancla rci-tipologias del «Ir al dato»): la tabla de pisos del
 *  PLANO con su botón EDITAR en el header del card. Ej: el select de riesgo mueve el piso de
 *  tipología al vuelo (clasificar reagrupa por criterios). */
interface DesignCellsProps {
  f: FilaTipologia;
  edit: boolean;
  err: RciFloorCellError | null;
  setErr: (error: RciFloorCellError | null) => void;
  setPiso: (i: number, k: keyof PisoRow) => (v: string) => void;
  sProy: (k: 'Pmin') => string;
  numCel: (f: FilaTipologia, k: 'S' | 'L') => ReactElement;
}

/** Edita los criterios de diseño de un piso usando los controles de la tabla. */
export function RciFloorDesignCells({
  f,
  edit,
  err,
  setErr,
  setPiso,
  sProy,
  numCel,
}: DesignCellsProps) {
  const conAlmacenDe = (fila: FilaTipologia) => String(fila.almacen) === 'Sí';
  return (
    <>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.riesgo}
            onChange={(e) => {
              // Rechaza riesgos inferiores a G2 y mantiene visible el error en la celda.
              if (conAlmacenDe(f) && RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(e.target.value)) {
                setErr({
                  i: f.i,
                  k: 'riesgo',
                  msg: 'Con almacenamiento el riesgo mínimo es Riesgo ordinario G2. Elija G2 o un riesgo superior.',
                });
                return;
              }
              setErr(null);
              setPiso(f.i, 'riesgo')(e.target.value);
            }}
            className={`ds-celda12 ds-px-144${
              err && err.i === f.i && err.k === 'riesgo'
                ? ' ds-err-border'
                : conAlmacenDe(f) && RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(f.riesgo)
                  ? ' ds-err-border'
                  : ''
            }`}
            title={
              err && err.i === f.i && err.k === 'riesgo'
                ? err.msg
                : conAlmacenDe(f) && RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(f.riesgo)
                  ? 'Con almacenamiento el riesgo mínimo es Riesgo ordinario G2: cambie este piso a G2 o a un riesgo superior.'
                  : conAlmacenDe(f)
                    ? 'Riesgo NFPA 13 — con almacenamiento se exige Riesgo ordinario G2 como mínimo.'
                    : undefined
            }
          >
            <option value="">—</option>
            {RIESGOS.map((o) => (
              <option
                key={o}
                value={o}
                disabled={conAlmacenDe(f) && RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(o)}
              >
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.sistema}
            onChange={(e) => setPiso(f.i, 'sistema')(e.target.value)}
            className="ds-celda12 ds-px-84"
          >
            {SISTEMAS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c" data-campo={`piso:${f.i}:htecho`}>
        {celdaEditable(
          edit,
          <input
            type="number"
            step="any"
            min={0}
            value={f.htecho}
            onChange={(e) => setPiso(f.i, 'htecho')(e.target.value)}
            aria-label="Altura de techo del piso"
            className="ds-celda12 ds-px-60"
          />,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.constr}
            onChange={(e) => setPiso(f.i, 'constr')(e.target.value)}
            className="ds-celda12 ds-px-84"
          >
            {CONSTR_CORTO.map(([v, l]) => (
              <option key={v} value={v} title={CONSTR_AYU[v]}>
                {l}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.techoIncl}
            onChange={(e) => setPiso(f.i, 'techoIncl')(e.target.value)}
            className="ds-celda12 ds-px-58"
          >
            {SINO.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.ocultoComb}
            onChange={(e) => setPiso(f.i, 'ocultoComb')(e.target.value)}
            className="ds-celda12 ds-px-58"
          >
            {SINO.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.qr}
            onChange={(e) => setPiso(f.i, 'qr')(e.target.value)}
            className="ds-celda12 ds-px-58 ds-qr-sel"
          >
            {['', ...SINO].map((o) => (
              <option key={o || 'pd'} value={o}>
                {o || '—'}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <input
            type="number"
            step="any"
            value={f.K}
            onChange={(e) => setPiso(f.i, 'K')(e.target.value)}
            className="ds-celda12 ds-px-60"
          />,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <input
            type="number"
            step="any"
            value={f.Pmin ?? ''}
            placeholder={sProy('Pmin') || ''}
            onChange={(e) => setPiso(f.i, 'Pmin')(e.target.value)}
            aria-label="Presión mínima del piso"
            className="ds-celda12 ds-px-60"
          />,
        )}
      </td>
      <td className="ds-td-13 c">{celdaEditable(edit, numCel(f, 'S'))}</td>
      <td className="ds-td-13 c">{celdaEditable(edit, numCel(f, 'L'))}</td>

      <td className="ds-td-13 ds-td-nowrap c">
        {celdaEditable(
          edit,
          <select
            value={f.salida}
            onChange={(e) => setPiso(f.i, 'salida')(e.target.value)}
            className="ds-celda12 ds-px-96"
          >
            {SALIDAS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.vreg}
            onChange={(e) => setPiso(f.i, 'vreg')(e.target.value)}
            className="ds-celda12 ds-px-60"
          >
            {AUTO_SI_NO.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
      <td className="ds-td-13 c">
        {celdaEditable(
          edit,
          <select
            value={f.vrp}
            onChange={(e) => setPiso(f.i, 'vrp')(e.target.value)}
            className="ds-celda12 ds-px-60"
          >
            {AUTO_SI_NO.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>,
        )}
      </td>
    </>
  );
}

interface AssignmentProps {
  f: FilaTipologia;
  edit: boolean;
  tipos: { tipo: string; rep: string; count: number }[];
  onAssign: (i: number, tipo: string) => void;
}

/** Muestra el piso base de cada nivel tipo y permite reasignar la fila. */
export function RciFloorAssignmentCell({ f, edit, tipos, onAssign }: AssignmentProps) {
  return (
    <td className="ds-td-13 ds-td-nowrap c">
      {/* Lista los niveles tipo y el nombre del piso base, no los ids del motor. */}
      {celdaEditable(
        edit,
        <select
          value={f.pisoTipo || 'auto'}
          aria-label={`Asignación de ${f.nombre}`}
          onChange={(e) => onAssign(f.i, e.target.value === 'auto' ? '' : e.target.value)}
          className="ds-celda12 ds-px-104"
        >
          <option value="auto">Auto</option>
          {tipos.map((t) => (
            <option
              key={t.tipo}
              value={t.tipo}
              title={`Piso base: ${t.rep || '—'} · ${t.count} piso(s)`}
            >
              {t.tipo} · {t.rep || '—'}
            </option>
          ))}
        </select>,
      )}
    </td>
  );
}
