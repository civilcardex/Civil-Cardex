/** Formateadores y columnas compartidas por las 4 páginas de Diseño de Grupo de Presión
 *  (Bomba AR): entrada, pérdidas, bomba y cámara. Módulo inferior sin imports de páginas,
 *  para que pumpARPages.tsx solo agregue y no se forme un ciclo.
 *  Ej: Fmt2(12.345) -> "12.35". */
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

/** Valor equivalente REAL (orig. usuario): muestra `valor × factor + unidad` de la propia
 *  celda — p.ej. Qd 12 lps → "190.20 GPM". Sin valor → "—". */
export const Eq = (raw: string | number | undefined, f: number, u: string) => {
  const v = typeof raw === 'number' ? raw : parseFloat(String(raw ?? '').replace(',', '.'));
  if (!v || !isFinite(v)) return '—';
  return `${(v * f).toFixed(2)} ${u}`;
};
