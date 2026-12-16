/** Controles de valor de los campos del grupo RCI (Red Contra Incendio) y su conversión con
 *  rango: cada campo se pinta según su naturaleza (desplegable o entrada tecleada) y solo se
 *  guarda lo válido. */
import { useRef, useState, type CSSProperties } from 'react';
import { celdaEditable } from './RCIEditableCell.tsx';
import { num } from '../../lib/rci/hydraulics.ts';
import { fmtEs, fmtEntradaNum } from '../../lib/rci/fmtEs.ts';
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
  if (v === '') return { valido: true, valor: '' };
  const n = num(v);
  if (
    n === null ||
    (rg?.min !== undefined && n < rg.min) ||
    (rg?.max !== undefined && n > rg.max)
  ) {
    return {
      valido: false,
      borrador: v,
      mensaje: `Fuera de rango: ${txtRango(rg ?? {})} — no se guarda.`,
    };
  }
  // Conserva el separador final y los ceros mientras se escribe, por ejemplo «2,0».
  const texto = v.trim().replace('−', '-');
  return {
    valido: true,
    valor: texto.includes(',') ? texto.replace(/\./g, '').replace(',', '.') : texto,
  };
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
  /* Numéricos con coma a 2 decimales (ped. usuario): crudo solo con foco o borrador inválido;
   * al salir se normaliza lo persistido (coma en pantalla, parseo tolerante en num()). */
  const [foco, setFoco] = useState(false);
  /* Numérico SIN rango: borrador inválido local visible (borde de error) que no se persiste. */
  const [borradorLocal, setBorradorLocal] = useState<string | null>(null);
  /* Último tecleo en esta sesión de foco: el blur solo normaliza si hubo edición efectiva. */
  const editadaRef = useRef<string | null>(null);
  const mostrado = borradorLocal !== null ? borradorLocal : valorMostrado;
  const conErrVisible = conError || borradorLocal !== null;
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
        onChange={(e) => {
          if (!editable) return;
          set?.(e.target.value);
        }}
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
        /* Numéricos: siempre texto con teclado decimal — el number nativo no acepta coma
         * («2,5» → '') y burlaba la validación; el parseo coma→punto lo hacen onChangeNum
         * (con rango) o num() (sin rango, ya tolerante a coma). */
        type="text"
        inputMode={d.num ? 'decimal' : undefined}
        value={d.num && !foco && !conErrVisible ? fmtEntradaNum(mostrado) : mostrado}
        onFocus={
          d.num
            ? () => {
                if (!editable) return;
                editadaRef.current = null;
                setFoco(true);
              }
            : undefined
        }
        onChange={(e) => {
          if (!editable) return;
          const val = e.target.value;
          if (!d.num) {
            set?.(val);
            return;
          }
          if (d.rango) {
            editadaRef.current = val;
            setBorradorLocal(null);
            onChangeNum(d, val);
            return;
          }
          /* Sin rango: cadena completa con num(); inválido = borrador local, sin persistir.
           * Vacío conserva el comportamiento actual de Grupo (campo opcional que se limpia). */
          if (val === '') {
            editadaRef.current = null;
            setBorradorLocal(null);
            set?.(val);
            return;
          }
          const n = num(val);
          if (n === null || !Number.isFinite(n)) {
            editadaRef.current = null;
            setBorradorLocal(val);
            return;
          }
          editadaRef.current = val;
          setBorradorLocal(null);
          set?.(val);
        }}
        onBlur={
          d.num
            ? () => {
                setFoco(false);
                /* H-03: en solo lectura el blur no escribe ni normaliza (ni alCambiarNumero). */
                if (!editable) return;
                const editada = editadaRef.current;
                const habiaError = conError;
                editadaRef.current = null;
                setBorradorLocal(null);
                if (d.rango) {
                  blurNum();
                  /* Solo si el tecleo fue válido (sin error del padre) se normaliza lo editado. */
                  if (editada === null || habiaError) return;
                  const n = num(editada);
                  if (n !== null && Number.isFinite(n)) onChangeNum(d, fmtEs(n));
                } else {
                  if (editada === null) return;
                  const n = num(editada);
                  if (n !== null && Number.isFinite(n)) set?.(fmtEs(n));
                }
              }
            : undefined
        }
        style={{
          ...ctrlS,
          width: anchoCtl,
          ...(conErrVisible ? { borderColor: 'var(--err, #F04545)' } : {}),
        }}
      />
    ),
  );
}
