import React from 'react';
import ChipList from './shared/ChipList.tsx';
import { chequeoBajanteLluvia } from '../utils/calcRainwater.ts';
import { renderStatus } from '../utils/componentHelpers.tsx';
import { DIAM_BAN, DIAM_BAN_LL } from '../constants';
import { MATERIALES_CUBIERTA_LL } from '../constants/engineeringDataMaterials.ts';
import { fmt } from '../utils/formatUtils.ts';
import { entradaPor } from '../utils/diamLookup';
import { sanitizarInputDecimal } from '../utils/parseDecimal.ts';

export interface BajanteLlRowData {
  key: string;
  bajante: string;
  areaParcial: number;
  /** Área Otras: metros cuadrados de techo extra que el usuario suma a mano (pedido del cliente); editable, por
   * defecto 0. */
  areaOtras: number;
  /** TOTAL = areaParcial + areaOtras — de ella sale el caudal (Q) del bajante. */
  areaAcum: number;
  intensidad: number;
  /** C, el coeficiente de escorrentía (cuánta lluvia llega al tubo), que sale del material de la cubierta (hoja 1
   * del cuaderno); 0 si no hay material elegido. */
  coeficienteC: number;
  /** Material de cubierta (nombre completo en MATERIALES_CUBIERTA_LL). */
  materialCubierta: string;
  R: string;
  manning: number;
  diamPropuesto: number;
  /** Bajante dibujado en el plano: lo que escribas en Llenado se guarda también en el trazo (y al revés). */
  drawId?: string;
  drawPlanId?: string;
  nivel: string;
  asociadosSup: string[];
  canalesAsoc: string[];
  ramalesAsoc: string[];
}

const RainDownpipesCheck_S1: React.CSSProperties = {
  width: 56,
  padding: '2px 4px',
  background: 'var(--bg2)',
  border: '1px solid var(--line)',
  borderRadius: 2,
  color: 'var(--txt)',
  fontFamily: 'var(--mono)',
  fontSize: 11,
  textAlign: 'center',
};

// Área Otras (orig. usuario): SIEMPRE editable — estado local de texto con commit en blur.
// (Un input controlado con value fijo + onChange no-op congela la tipografía: no se podía
// borrar el 0.)
const OtrasField = React.memo(function OtrasField({
  rowKey,
  bajante,
  value,
  onCommit,
  disabled = false,
}: {
  rowKey: string;
  bajante: string;
  value: number;
  onCommit: (bajante: string, v: number) => void;
  /** Edición habilitada solo con el botón EDITAR de la tabla (en LISTO es solo lectura). */
  disabled?: boolean;
}) {
  const [text, setText] = React.useState('');
  const [editing, setEditing] = React.useState(false);
  const display = editing ? text : fmt(value ?? 0, 2);
  // Patrón sanitaria (orig. usuario): EDITAR apagado = TEXTO PLANO.
  if (disabled) {
    return (
      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 600 }}>
        {fmt(value ?? 0, 2)}
      </span>
    );
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      value={display}
      aria-label="Área otras"
      key={rowKey + '_otras'}
      disabled={disabled}
      onFocus={() => {
        setEditing(true);
        // Al enfocar un 0 el campo arranca vacío: no hay que "quitar el 0" a mano.
        setText(value > 0 ? fmt(value, 2) : '');
      }}
      onChange={(e) => {
        setText(sanitizarInputDecimal(e.target.value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={() => {
        setEditing(false);
        // Área física: negativo = basura de tipeo (I·C·A negativo aguas abajo).
        const v = Math.max(0, parseFloat(text) || 0);
        if (bajante) onCommit(bajante, v);
      }}
      style={{ ...RainDownpipesCheck_S1, opacity: disabled ? 0.6 : 1 }}
    />
  );
});

/** Muestra qué caudal recoge una bajante de lluvias. Ej: un aporte adicional debe reflejarse en el total de esa
 * bajante. */
export function RainDownpipeRow({
  row,
  edit,
  onOtrasCommit,
  onMaterialCommit,
  onDiamChange,
}: {
  row: BajanteLlRowData;
  edit: boolean;
  onOtrasCommit: (bajante: string, v: number) => void;
  onMaterialCommit: (bajante: string, material: string) => void;
  onDiamChange: (row: BajanteLlRowData, nom: string) => void;
}) {
  const {
    Q,
    dCalc: diamCalc,
    Qcap,
    cociente,
    chequeo,
  } = chequeoBajanteLluvia({
    ...row,
    areaAcumulada: row.areaAcum || 0,
  });
  return (
    <tr key={row.key}>
      <td className="c">
        <span className="sigla" style={{ fontSize: 11 }}>
          {/* Sector + piso (orig. usuario): etiqueta tipo BALL1-C. */}
          {row.bajante || '—'}
          {row.nivel !== '—' ? `-${row.nivel}` : ''}
        </span>
      </td>
      <td className="c">
        <ChipList items={row.asociadosSup} />
      </td>
      <td className="c">
        <ChipList items={row.canalesAsoc} />
      </td>
      <td className="c">
        <ChipList items={row.ramalesAsoc} />
      </td>
      <td className="c">
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>
          {row.areaParcial > 0 ? fmt(row.areaParcial, 2) : '—'}
        </span>
      </td>
      <td className="c">
        {/* Otras (orig. usuario): editable siempre, default 0 — nunca vacía. */}
        <OtrasField
          rowKey={row.key}
          bajante={row.bajante}
          value={row.areaOtras ?? 0}
          onCommit={onOtrasCommit}
          disabled={!edit}
        />
      </td>
      <td className="c">
        <span
          style={{
            fontFamily: 'var(--mono)',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          {row.areaAcum > 0 ? fmt(row.areaAcum, 2) : '—'}
        </span>
      </td>
      <td className="c">
        {/* Material de cubierta (port hoja 1): abreviatura en la opción con
        title del nombre completo (hover). Persiste como override. */}
        {edit ? (
          <select
            value={row.materialCubierta}
            aria-label="Material de cubierta"
            title={row.materialCubierta || 'Material de cubierta'}
            onChange={(e) => {
              if (row.bajante) {
                onMaterialCommit(row.bajante, e.target.value);
              }
            }}
            style={{
              ...RainDownpipesCheck_S1,
              width: '100%',
              cursor: 'pointer',
            }}
          >
            <option value="">—</option>
            {MATERIALES_CUBIERTA_LL.map((m) => (
              <option key={m.nombre} value={m.nombre} title={m.nombre}>
                {m.abrev}
              </option>
            ))}
          </select>
        ) : (
          <span
            title={row.materialCubierta || undefined}
            style={{ fontFamily: 'var(--mono)', fontSize: 11 }}
          >
            {MATERIALES_CUBIERTA_LL.find((m) => m.nombre === (row.materialCubierta ?? ''))?.abrev ||
              '—'}
          </span>
        )}
      </td>
      <td className="c">
        {/* C derivado del material (hoja 1, criterio "por material"). */}
        <span
          title={row.materialCubierta || undefined}
          style={{ fontFamily: 'var(--mono)', fontSize: 11 }}
        >
          {row.coeficienteC > 0 ? row.coeficienteC.toFixed(2) : '—'}
        </span>
      </td>
      <td className="c">
        {/* Intensidad: fórmula del Excel (col. F) — solo lectura. */}
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>
          {row.intensidad > 0 ? row.intensidad : '—'}
        </span>
      </td>
      <td className="c" style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 11 }}>
        {Q > 0 ? fmt(Q, 2) : '—'}
      </td>
      <td className="c">
        {/* Llenado r: fijo en el Excel (col. H) — solo lectura, sin desplegable. */}
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{row.R || '7/24'}</span>
      </td>
      <td className="c">
        {/* Manning = n de referencia del coeficiente K (0.009) — fijo, no
        editable; para otro n se ajusta K·(n ref/n) en la fórmula. */}
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>
          {(row.manning || 0.009).toFixed(3)}
        </span>
      </td>
      <td className="c" style={{ fontFamily: 'var(--mono)', fontWeight: 600, fontSize: 11 }}>
        {diamCalc > 0 ? fmt(diamCalc, 2) : '—'}
      </td>
      <td className="c">
        {edit ? (
          <select
            value={entradaPor(DIAM_BAN, 'pulg', row.diamPropuesto)?.nom ?? ''}
            aria-label="Diámetro propuesto"
            onChange={(e) => onDiamChange(row, e.target.value)}
            style={{
              ...RainDownpipesCheck_S1,
              cursor: 'pointer',
            }}
          >
            <option value="">—</option>
            {/* Legacy: bajantes ll de 1.5" (excluida del catálogo) persisten —
              sin esta option el select renderiza vacío y un click la borra. */}
            {row.diamPropuesto === 1.5 && <option value="1-1/2">1-1/2"</option>}
            {DIAM_BAN_LL.map((d) => (
              <option key={d.pulg} value={d.nom}>
                {d.nom}
              </option>
            ))}
          </select>
        ) : (
          <span style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>
            {row.diamPropuesto > 0
              ? (entradaPor(DIAM_BAN, 'pulg', row.diamPropuesto)?.nom ?? `${row.diamPropuesto}"`)
              : '—'}
          </span>
        )}
      </td>
      <td className="c" style={{ fontFamily: 'var(--mono)', fontWeight: 600, fontSize: 11 }}>
        {Qcap > 0 ? fmt(Qcap, 2) : '—'}
      </td>
      <td className="c" style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>
        {cociente > 0 ? `${(cociente * 100).toFixed(2)}%` : '—'}
      </td>
      <td className="c" style={{ fontSize: 11 }}>
        {renderStatus(chequeo)}
      </td>
    </tr>
  );
}
