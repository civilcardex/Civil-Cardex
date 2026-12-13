/** Controles de valor de los campos del grupo RCI (Red Contra Incendio) y su conversión con
 *  rango: cada campo se pinta según su naturaleza (desplegable o entrada tecleada) y solo se
 *  guarda lo válido. */
import type { CSSProperties } from 'react';
import { celdaEditable } from './RCIEditableCell.tsx';
import type { DefCampo } from './RCIGroupTable.tsx';
import type { RciResult, RciState } from '../../lib/rci/types.ts';

const txtRango = (rg: { min?: number; max?: number }): string => {
  const partes: string[] = [];
  if (rg.min !== undefined) partes.push(`mínimo ${rg.min}`);
  if (rg.max !== undefined) partes.push(`máximo ${rg.max}`);
  return partes.join(' y ');
};

/** Resultado de convertir el tecleo numérico: válido trae el valor ya normalizado (coma→punto)
 *  listo para guardarse; inválido trae el borrador tal cual se tecleó y el mensaje de rango. */
export type ConversionNumerica =
  { valido: true; valor: string } | { valido: false; borrador: string; mensaje: string };

/** Convierte el tecleo numérico de un campo con rango y decide si se puede guardar: normaliza
 *  la coma decimal a punto y contrasta el número con el rango normativo del campo. Ej: «2,5»
 *  dentro del rango → { valido: true, valor: '2.5' }; «0,5» fuera → borrador sin guardar. */
export function convertirNumero(
  d: DefCampo,
  v: string,
  estado: RciState,
  R: RciResult,
): ConversionNumerica {
  const rg = d.rango?.(estado, R) ?? null;
  const normalized = v.trim().replace(',', '.');
  if (rg && v !== '') {
    const n = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) ? Number(normalized) : NaN;
    const fuera =
      isNaN(n) || (rg.min !== undefined && n < rg.min) || (rg.max !== undefined && n > rg.max);
    if (fuera) {
      return {
        valido: false,
        borrador: v,
        mensaje: `Fuera de rango: ${txtRango(rg)} — no se guarda.`,
      };
    }
  }
  return { valido: true, valor: normalized };
}

interface PropsRciGroupField {
  def: DefCampo;
  /** Valor persistido del campo ya resuelto a texto (el booleano llega como 'Sí'/'No'). */
  valor: string;
  /** Valor que se pinta en la entrada: el borrador inválido si este campo lo tiene, o `valor`. */
  valorMostrado: string;
  /** Si el grupo edita este dato ahora (en GrupoTabla se decide con EDITAR y la dependencia). */
  editable: boolean;
  /** Estilo del control según el modo de la tabla (compacta o letra grande). */
  estiloControl: CSSProperties;
  /** Si este campo tiene borrador fuera de rango: la entrada va con borde de error. */
  conError: boolean;
  /** Envía el valor tecleado o elegido hacia arriba (solo existe si el campo es editable). */
  alCambiar?: (v: string) => void;
  /** Convierte y valida el tecleo numérico con rango antes de guardarlo (vive en GrupoTabla). */
  alCambiarNumero: (d: DefCampo, v: string) => void;
  /** Descarta el borrador inválido al salir de la entrada (vive en GrupoTabla). */
  alSalirNumero: () => void;
}

/** Pinta el control de valor de un campo según su naturaleza: desplegable si tiene opciones o
 *  entrada tecleada si no, editable o de solo lectura según `editable`. Ej: un límite normativo
 *  se consulta y un dato de proyecto puede modificarse. */
export function RciGroupField({
  def: d,
  valor: v,
  valorMostrado,
  editable,
  estiloControl: ctrlS,
  conError,
  alCambiar: set,
  alCambiarNumero: onChangeNum,
  alSalirNumero: blurNum,
}: PropsRciGroupField) {
  /* Opciones [valor, etiqueta]: los pares tal cual, o cada opción simple como su
   * propia etiqueta. Ej: clas.constr guarda el value corto y muestra el largo. */
  const pares: readonly (readonly [string, string])[] =
    d.optsPar ?? (d.opts || []).map((o) => [o, o] as const);
  /* Ancho del control: se mide sobre la OPCIÓN más larga del desplegable (no solo
   * el valor guardado — ped. usuario 2026-11-17: «Construcción del techo» debe
   * verse completa). Techo 60ch; la celda cede si la tabla se aprieta. */
  const maxLbl = Math.max(v.length, ...pares.map(([, l]) => l.length), 6);
  const anchoCtl = `calc(${Math.min(60, maxLbl + 2)}ch + 30px)`;
  return celdaEditable(
    editable,
    d.opts || d.optsPar ? (
      <select
        data-campo={d.path}
        aria-label={d.lbl}
        value={v}
        onChange={(e) => set?.(e.target.value)}
        style={{ ...ctrlS, width: anchoCtl }}
      >
        {v && !pares.some(([value]) => value === v) ? (
          <option value={v} disabled>
            {v} (guardado; revisar)
          </option>
        ) : null}
        {pares.map(([val, lbl]) => (
          <option key={val} value={val}>
            {val === '' ? '— / Auto' : lbl}
          </option>
        ))}
      </select>
    ) : (
      <input
        data-campo={d.path}
        aria-label={d.lbl}
        /* Con rango: type="text" + inputMode decimal (misma vía que el
         * modal de dibujo automático) — el number nativo en locale en
         * devuelve '' para «2,5» (coma) y el valor inválido burlaba el
         * gate a mitad de tecleo. El parseo coma→punto lo hace
         * onChangeNum. Sin rango: number nativo como siempre. */
        type={d.num && !d.rango ? 'number' : 'text'}
        inputMode={d.rango ? 'decimal' : undefined}
        step="any"
        value={valorMostrado}
        onChange={(e) => (d.rango ? onChangeNum(d, e.target.value) : set?.(e.target.value))}
        onBlur={d.rango ? blurNum : undefined}
        style={{
          ...ctrlS,
          width: anchoCtl,
          ...(conError ? { borderColor: 'var(--err, #F04545)' } : {}),
        }}
      />
    ),
  );
}
