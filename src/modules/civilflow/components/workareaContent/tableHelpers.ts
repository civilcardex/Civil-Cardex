import type { MemoriaHeaderGroup } from '../../utils/exportReportFinal.ts';
import type { SanRow } from '../../utils/sanitaryRows.ts';

/** Formatea números de la tabla de memoria (dos decimales; guion si es 0). */
export const f2 = (n: number): string => (n > 0 ? n.toFixed(2) : '-');

/** Formatea un valor positivo con `dec` decimales, o guion largo si falta o es cero.
 * Ej: `fx(1.5)` -> `'1.50'`; `fx(0)` -> `'—'` (distinto de `f2`, que usa `'-'`).
 */
export const fx = (n: number | null | undefined, dec = 2): string =>
  n != null && n > 0 ? n.toFixed(dec) : '—';

/** Campos hidráulicos que comparten la fila SAN (sanitaria) y la fila LL (lluvias).
 * Ej: ambas traen `Qo`, `Yn` y `chequeoFT`, así que una sola cola de celdas sirve para las dos.
 */
export type HydraulicRowPart = Pick<
  SanRow,
  | 'Q'
  | 'n'
  | 'sVal'
  | 'DcalcPulg'
  | 'DdisPulg'
  | 'DintMm'
  | 'Qo'
  | 'Vo'
  | 'qqo'
  | 'Vreal'
  | 'chequeoV'
  | 'Yc'
  | 'Yn'
  | 'Froude'
  | 'tipoFlujo'
  | 'Ymax'
  | 'chequeoYn'
  | 'fuerzaTractiva'
  | 'chequeoFT'
> & {
  /** Chequeo de diámetro (ll lo trae calculado; san se deriva en hydraulicCells). */
  chequeoD?: string;
};

/** Grupo superior de las columnas hidráulicas compartidas desde el caudal (litros por segundo).
 * Ej: con `'V. real (m/s)'` sale el encabezado de lluvias; la sanitaria pasa su rótulo completo.
 */
export function hydraulicHeaderGroups(velocidadRealLabel: string): (string | MemoriaHeaderGroup)[] {
  return [
    'Caudal (LPS)',
    'Manning',
    'Pendiente (%)',
    { label: 'Diámetro', span: 4 },
    'Qo (LPS)',
    'Vo (m/s)',
    'Q/Qo',
    velocidadRealLabel,
    'Chequeo velocidad',
    'Yc (mm)',
    'Yn (mm)',
    'Froude',
    'Flujo',
    'Ymax (mm)',
    'Yn vs Yc',
    { label: 'Fuerza Tractiva', span: 2 },
  ];
}

/** Encabezado hoja de las mismas columnas hidráulicas de `hydraulicHeaderGroups`, desplegadas.
 * Ej: el grupo `Diámetro` (span 4) aquí sale como `Calculado`, `Diseño`, `Interior` y `Chequeo`.
 */
export function hydraulicHeaders(velocidadRealLabel: string): string[] {
  return [
    'Caudal (LPS)',
    'Manning',
    'Pendiente (%)',
    'Calculado (")',
    'Diseño (")',
    'Interior (mm)',
    'Chequeo',
    'Qo (LPS)',
    'Vo (m/s)',
    'Q/Qo',
    velocidadRealLabel,
    'Chequeo velocidad',
    'Yc (mm)',
    'Yn (mm)',
    'Froude',
    'Flujo',
    'Ymax (mm)',
    'Yn vs Yc',
    'Real (kg/m²)',
    '>0.15',
  ];
}

/** Celdas hidráulicas de una fila, en el mismo orden que `hydraulicHeaders`.
 * Ej: Q (Caudal) 1.5 y coeficiente de Manning (formula de flujo en tuberia) 0.009 -> `'1.50'`, `'0.009'`; la cola sigue con `f2` (`'-'`), como antes.
 */
export function hydraulicCells(r: HydraulicRowPart): (string | number)[] {
  return [
    fx(r.Q),
    fx(r.n, 3),
    r.sVal > 0 ? r.sVal : '—',
    fx(r.DcalcPulg),
    r.DdisPulg > 0 ? r.DdisPulg : '—',
    r.DintMm > 0 ? r.DintMm : '—',
    /* Chequeo de diámetro: ll lo trae; san se deriva como en pantalla (Ø calc ≤ Ø diseño).
     * Regla del proyecto: chequeo incompleto (falta Ø calculado o de diseño) = 'No cumple'. */
    r.chequeoD ??
      (r.DdisPulg > 0 && r.DcalcPulg > 0 && r.DcalcPulg <= r.DdisPulg ? 'Ok' : 'No cumple'),
    f2(r.Qo),
    f2(r.Vo),
    f2(r.qqo),
    f2(r.Vreal),
    r.chequeoV,
    f2(r.Yc),
    f2(r.Yn),
    f2(r.Froude),
    r.tipoFlujo,
    f2(r.Ymax),
    r.chequeoYn,
    f2(r.fuerzaTractiva),
    r.chequeoFT,
  ];
}
