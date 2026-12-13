// TablaTipologias: la tabla de 24 columnas por sector (aparatos en subfilas, modo borrado
// por celda con confirmación). Extraída del hub — incluye el rediseño de subfilas y los
// fixes de borrado de la ronda 2026-10-06 (no es movimiento verbatim puro).
import { useEffect, useRef, useState } from 'react';
import type { RejResultado } from '../../utils/rejillasCalc.ts';
import { quitarColumna } from './rejillasShared.ts';
import type { RejFila } from './rejillasShared.ts';
import type { OverridesMap, RejOverride } from './rejillasStorage.ts';
import { useStickyThead2Offset } from '../shared/useStickyThead2Offset';
import { TablaTipologiasConfirmDel, TablaTipologiasHeader } from './typologiesChrome.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { VentilationTypologyRow } from './VentilationTypologyRow.tsx';

/** Tabla de rejillas por sector (24 columnas): cada sector es una fila con sus aparatos en
 *  subfilas editables y su estado frente a la norma; quitar un aparato se arma con el modo
 *  eliminar y pide confirmación celda a celda, para que un clic en la fila no borre nada.
 *  Ej: sin sectores dibujados, la tabla muestra «Sin sectores» e indica crear el Área de gas. */
export function TablaTipologias({
  filas,
  resultados,
  gas,
  edit,
  sel,
  onSelect,
  onOv,
  overrides,
}: {
  filas: RejFila[];
  resultados: RejResultado[];
  gas: 'natural' | 'glp';
  edit: boolean;
  sel: number;
  onSelect: (i: number) => void;
  onOv: (key: string, patch: RejOverride) => void;
  overrides: OverridesMap;
}) {
  const tablaRef = useStickyThead2Offset();
  // Modo "eliminar aparato": activado con el − del header (solo edición); el clic se hace
  // sobre las celdas de la subfila (Aparato/UN/P/Tipo), con confirmación (ped. usuario).
  const [borrandoSub, setBorrandoSub] = useState(false);
  // Confirmación de borrado de aparato (dialog propio, sin confirm nativo).
  const [confirmDel, setConfirmDel] = useState<{ f: (typeof filas)[number]; ci: number } | null>(
    null,
  );
  /** Foco inicial del diálogo de borrado (a11y: sin autofocus JSX — el linter lo veta). */
  const cancelarRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmDel) cancelarRef.current?.focus();
  }, [confirmDel]);
  // El modo borrado es hijo de la edición: apagar EditButton lo cancela — sin esto los
  // onClick de fila seguían vivos y borraban gasodomésticos con la edición deshabilitada.
  // Ajuste de estado durante render (patrón del modal de checkout): resetear al togglear.
  const [borrPrevEdit, setBorrPrevEdit] = useState(edit);
  if (edit !== borrPrevEdit) {
    setBorrPrevEdit(edit);
    if (!edit) setBorrandoSub(false);
  }
  // ¿El modo borrado está realmente armado? (edit ON + banner ON).
  const enModoBorrado = edit && borrandoSub;
  // Encabezado de 2 filas como la tabla de referencia: grupos arriba, subcolumnas abajo.
  // Los aparatos viven en SUBFILAS bajo el sector (Aparato/UN/P/Tipo) — una por aparato.
  // Sub-campo apilado: etiqueta mini + control.
  return (
    <TableScroll label="Tabla de rejillas por sector" className="rt-scroll-x">
      {borrandoSub && (
        <div role="status" className="rt-borrar-banner">
          Haz clic en la subfila del aparato a eliminar
          <button type="button" onClick={() => setBorrandoSub(false)} className="rt-cancel-borrado">
            Cancelar
          </button>
        </div>
      )}
      <table ref={tablaRef} className="tbl">
        <TablaTipologiasHeader
          filas={filas}
          edit={edit}
          borrandoSub={borrandoSub}
          onAdd={() => {
            const f = filas[sel < 0 ? 0 : sel];
            if (f)
              onOv(f.areaId, { slotsExtra: (f.aparatos.filter((a) => a.vacio).length || 0) + 1 });
          }}
          onToggleBorrar={() => setBorrandoSub((v) => !v)}
        />
        <tbody>
          {filas.length === 0 && (
            <tr>
              <td colSpan={24} className="rt-td rt-td-empty">
                Sin sectores: dibuja en el visor un <strong>Área</strong> con la pestaña{' '}
                <strong>Gas</strong> activa (y la subred Rejillas de ventilación encendida en Redes
                activas), nómbrala y asígnale gasodomésticos desde el panel derecho.
              </td>
            </tr>
          )}
          {filas.map((f, i) => {
            const res = resultados[i];
            // Hidratación async: filas puede adelantar a resultados → sin guard crashea el render.
            if (!res) return null;
            return (
              <VentilationTypologyRow
                key={f.key}
                f={f}
                i={i}
                res={res}
                sel={sel}
                edit={edit}
                gas={gas}
                enModoBorrado={enModoBorrado}
                onSelect={onSelect}
                onOv={onOv}
                overrides={overrides}
                onSubBorrar={(ff, ci) => setConfirmDel({ f: ff, ci })}
              />
            );
          })}
        </tbody>
      </table>
      {confirmDel && (
        <TablaTipologiasConfirmDel
          sector={confirmDel.f.sector}
          cancelarRef={cancelarRef}
          onCancelar={() => setConfirmDel(null)}
          onConfirmar={() => {
            quitarColumna(confirmDel.f, confirmDel.ci, onOv);
            setConfirmDel(null);
            setBorrandoSub(false);
          }}
        />
      )}
    </TableScroll>
  );
}
