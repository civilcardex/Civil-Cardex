/** Celda «Accesorios» del tramo RCI (Red Contra Incendio): lista de partes dibujadas
 *  («1 codo 90° · 1 tee») + Leq (longitud equivalente) total en metros; editable abre el
 *  modal de accesorios. Espejo de «Accesorios del brazo» en Ramales. Ej: tramo con codo y
 *  tee → botón «1 codo 90° · 1 tee giro / Leq 9,15 m». */
import type { CSSProperties } from 'react';
import { brazoAccessories, type FilaTramoRci } from '../../utils/rci/RCIRowsModel.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type { EspAcc } from '../../lib/rci/types.ts';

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

/** Celda de accesorios de una fila de tramo; `editable` la vuelve botón que abre el modal. */
export function RciTramosAccesoriosCell({
  f,
  sistema,
  catEsp,
  editable,
  onAbrir,
}: {
  f: FilaTramoRci;
  sistema?: string;
  catEsp?: EspAcc[];
  editable: boolean;
  onAbrir: () => void;
}) {
  /* teePaso (ped. usuario): la tee de la unión compartida se cuenta por ramal —
   * brazoAccessories ya la trae en partes y en la Leq. */
  const res = brazoAccessories(f, sistema ?? '', catEsp);
  const texto = res.partes
    .map((p) => `${Number.isInteger(p.n) ? p.n : fmtEs(p.n)} ${p.nombre}`)
    .join(' · ');
  const interior = res.vacio ? null : (
    <>
      {texto ? <span>{texto}</span> : null}
      <span style={{ color: '#fff', fontWeight: 700 }}>
        {res.total !== null ? `Leq ${fmtEs(res.total)} m` : 'Leq con el Ø usado'}
      </span>
    </>
  );
  if (!editable) return interior ? <div style={ACC_TXT}>{interior}</div> : null;
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={`Accesorios del tramo ${f.nombre}`}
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
      {interior ? (
        <>
          <span
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            {interior}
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
  );
}
