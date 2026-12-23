/** Helpers puros de la celda Leq (Longitud Equivalente, Leq) de la ruta de gabinetes RCI (Red
 *  Contra Incendio): clave de la celda, valor persistido, validación del texto tecleado y
 *  título de ayuda. Ej: '10,5' → válida 10,5 m; '-3' → inválida, no se guarda. */
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import type { FilaGab } from './cabinetTypes.ts';

/** Error de Leq digitada: clave de la celda y mensaje visible. */
export type ErrorLeq = { clave: string; msg: string };

/** Mensaje único de Leq inválida (se muestra bajo la tabla y en el title de la celda). */
export const MENSAJE_LEQ_INVALIDA =
  'Leq inválida: digite un número válido no negativo (coma o punto decimal) en metros, o vacío para automático — no se guarda.';

/** Clave estable de la celda Leq: rutaId del tramo, 'cuarto:<idx>' para filas del cuarto o
 *  'tramo:<desde>-><hasta>' como respaldo. Ej: fila sin rutaId del cuarto 0 → 'cuarto:0'. */
export const claveLeq = (f: FilaGab, cuartoIdx: number | null): string =>
  f.rutaId ?? (cuartoIdx !== null ? `cuarto:${cuartoIdx}` : `tramo:${f.desde}->${f.hasta}`);

/** Valor persistido que se ve sin borrador: Leq manual o automática con 2 decimales (coma);
 *  sin cálculo queda vacío. Ej: LeqManual 10 y Leq 6,1 → '10,00'. */
export const valorLeqPersistido = (f: FilaGab): string => {
  const v = f.LeqManual ?? f.Leq;
  return v !== null ? fmt(v) : '';
};

/** Resultado de validar el texto tecleado en la celda Leq. */
export type ResultadoLeq = { valida: true; valor: number | null } | { valida: false; msg: string };

/** Valida el texto de la celda Leq: vacío = Auto (null), número ≥ 0 con coma o punto = manual;
 *  negativo o no numérico = inválido con su mensaje. Ej: '10,5' → { valida: true, valor: 10.5 }. */
export function validarLeq(crudo: string): ResultadoLeq {
  const v = crudo.trim();
  if (v === '') return { valida: true, valor: null };
  const n = num(v);
  if (n === null || !Number.isFinite(n) || n < 0) {
    return { valida: false, msg: MENSAJE_LEQ_INVALIDA };
  }
  return { valida: true, valor: n };
}

/** Texto de ayuda (title) de la celda Leq según el error, la ausencia de cálculo, la Leq manual o
 *  la automática. Ej: LeqManual 10 con LeqAuto 6,1 → «Leq manual: 10,00 m; la automática es
 *  6,10 m. …». */
export function tituloLeq(
  f: FilaGab,
  puedeLeq: boolean,
  error: ErrorLeq | null,
  clave: string,
): string {
  return error?.clave === clave
    ? error.msg
    : !puedeLeq
      ? 'Tramo sin cálculo: complete el dato faltante antes de ajustar la Leq (Longitud Equivalente).'
      : f.LeqManual !== null
        ? `Leq manual: ${fmt(f.LeqManual)} m; la automática es ${f.LeqAuto !== null ? `${fmt(f.LeqAuto)} m` : '—'}. Sustituye el total automático; vacío vuelve a Auto y 0 explícito se conserva.`
        : f.LeqAuto !== null
          ? `Leq automática: ${fmt(f.LeqAuto)} m, sale de los accesorios del tramo.`
          : 'Leq (Longitud Equivalente) sin cálculo.';
}
