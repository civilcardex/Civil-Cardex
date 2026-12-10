import { fmtGuion } from '../../utils/formatUtils.ts';

/** Formateadores compartidos de las tablas del módulo ep (Equipo de Presión). Los cálculos
 *  viven en epEngine.ts; aquí solo queda la presentación de los resultados. Ej: fmtMca(14.06) -> '14.06' m.c.a.; fmtBar(0) -> '—'. */
// Todos los resultados a 2 decimales; '—' cuando el valor no existe (0 o negativo = celda sin dato, no un resultado).
// La regla vive una sola vez en fmtGuion; aquí solo los nombres de dominio de cada columna.
export const fmtMm = fmtGuion();
export const fmtMs = fmtGuion();
export const fmtHp = fmtGuion();
export const fmtBar = fmtGuion(false);
export const fmtLps = fmtGuion();
export const fmtM3h = fmtGuion();
export const fmtGpm = fmtGuion();
export const fmtMca = fmtGuion(false);
export const fmtL = fmtGuion();
export const fmtW = fmtGuion();
