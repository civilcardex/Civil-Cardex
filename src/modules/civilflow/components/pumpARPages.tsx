/** Ensamblador de las páginas de tabla de Diseño de Grupo de Presión (Bomba AR): define el
 *  PumpPageCtx compartido y los formateadores/columnas que usan las 4 páginas, y reexporta
 *  las páginas en su orden (entrada, pérdidas, bomba, cámara) desde pumpInputPages y
 *  pumpOutputPages. Ej: pageEntrada(ctx) devuelve el JSX de "1. Datos de entrada". */
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { equiposBombaDesdeTrazos } from '../utils/pumpAssociation';
import { calcsDe, type BombaInputs } from './pumpARCalcs';

export { pageEntrada, pagePerdidas } from './pumpInputPages.tsx';
export { pageBomba, pageCamara } from './pumpOutputPages.tsx';

/** Fila de vista de una bomba: los datos de equiposBombaDesdeTrazos + inputs y cálculo. */
type PumpRow = ReturnType<typeof equiposBombaDesdeTrazos>[number] & {
  inp: BombaInputs;
  c: ReturnType<typeof calcsDe>;
};

/** Todo lo que las 4 páginas leen del componente padre: la bomba elegida (sel/c/selCode),
 *  el modo edición y sus celdas, y el filtro/nota del header. */
export interface PumpPageCtx {
  filtroBombas: ReactNode;
  sinBombas: boolean;
  sel: PumpRow | undefined;
  c: ReturnType<typeof calcsDe> | undefined;
  selCode: string;
  edit: boolean;
  setEdit: Dispatch<SetStateAction<boolean>>;
  cellInp: (code: string, k: keyof BombaInputs, aria: string, w?: number) => ReactNode;
  cellSel: (code: string, aria: string, w?: number) => ReactNode;
  sinBombasNote: ReactNode;
}
/** Celda de valor mono; d decimales (default 3), '—' gris si vacío. */
export const Fmt = (v: string | number, u = '', d = 3) => {
  if (v === '' || v === null || v === undefined) return <span className="ar-dim-13">—</span>;
  const val = typeof v === 'number' ? v.toFixed(d) : v;
  return (
    <span className="ar-mono-14">
      {val}
      {u ? ` ${u}` : ''}
    </span>
  );
};
export const Fmt2 = (v: string | number, u = '') => Fmt(v, u, 2);

/** Celda de encabezado de las tablas de Bomba AR. */
/** Celda de valor de las tablas de Bomba AR. */
/** Columna Parámetro/Componente compacta: sin el ancho grande por defecto de Tbl. */
/** Columna de notas (Equivalencia/Fuente): el texto sí puede partir en varias líneas. */
/** Borde EXTERIOR izquierdo en la 1ª celda (orig. usuario: al ras del contenido — el borde de <table> quedaba separado de la grilla por el reparto de columnas). */
/** Borde EXTERIOR derecho en la última celda (misma razón; además hereda el estilo de notas). */
/** Encabezados de la tabla de ENTRADA (6 columnas). */
export const COLS_IN = [
  'Parámetro',
  'Símbolo',
  'Valor',
  'Unidad',
  'Equivalencia',
  'Fuente / norma',
];
/** Encabezados de la tabla de SALIDA (6 columnas). */
export const COLS_OUT = ['Componente', 'Símbolo', 'Valor', 'Unidad', 'Equivalencia', 'Observación'];
/** Tooltips columna a columna de la tabla de entrada. */
export const TIPS_IN = [
  'Nombre del parámetro de entrada.',
  'Símbolo con el que se representa el parámetro.',
  'Valor ingresado o calculado.',
  'Unidad del valor.',
  'Equivalencia del valor en otra unidad.',
  'Fuente o norma de la que proviene el dato.',
];
/** Tooltips columna a columna de la tabla de salida. */
export const TIPS_OUT = [
  'Componente o variable del cálculo.',
  'Símbolo con el que se representa.',
  'Valor calculado.',
  'Unidad del valor.',
  'Equivalencia del valor en otra unidad.',
  'Observación sobre el resultado.',
];
/** Estilo por columna (índice): borde exterior + notas en 1ª y última. */

/** Valor equivalente REAL (orig. usuario): muestra `valor × factor + unidad` de la propia
 *  celda — p.ej. Qd 12 lps → "190.20 GPM". Sin valor → "—". */
export const Eq = (raw: string | number | undefined, f: number, u: string) => {
  const v = typeof raw === 'number' ? raw : parseFloat(String(raw ?? '').replace(',', '.'));
  if (!v || !isFinite(v)) return '—';
  return `${(v * f).toFixed(2)} ${u}`;
};
