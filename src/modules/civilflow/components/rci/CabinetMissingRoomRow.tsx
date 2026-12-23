/** Fila final de la ruta de Gabinetes RCI (Red Contra Incendio) cuando el cuarto de bombas no
 *  tiene tramo Base→CB guardado: ofrece crearlo con la fila de referencia editable. Ej: ruta
 *  terminada en Base sin fila en el cuarto → fila «Base → CB · Sin tramo · Crear tramo». */
import { ChipEstado } from './CabinetStatusChip.tsx';
import { TDC } from './cabinetTableStyles.ts';

/** Pinta la fila Base→CB de referencia con «Sin tramo» y el botón «Crear tramo». */
export function CabinetMissingRoomRow({ onCrearCuarto }: { onCrearCuarto?: () => void }) {
  return (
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
  );
}
