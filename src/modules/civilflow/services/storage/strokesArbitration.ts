// Arbitraje puro de carga de trazos: qué copia prevalece (local vs BD) y qué se escribe.
// Sin localStorage, red ni motor: entradas son los dos documentos y sus `ts`; la ejecuta el loader.
import { localGanaABdPorTs } from './localStorage.ts';

/** Dice si un documento de trazos tiene al menos un elemento real en alguna de sus 7 colecciones: es la base de la tumba anti-vacío al guardar y del árbitro al cargar, para que un vacío con `ts` (marca de tiempo en ms) fresco no borre un piso poblado en la BD (Base de Datos).
 *  Ej: `trazosDocHasContent({ ramales: [{ id: 'R1' }] })` → `true`; `{ ramales: [] }` → `false`. */
export function trazosDocHasContent(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const d = doc as Record<string, unknown>;
  return [
    'ramales',
    'bajantes',
    'areas',
    'dims',
    'textAnnots',
    'guideLines',
    'crossFloorGhosts',
  ].some((k) => Array.isArray(d[k]) && (d[k] as unknown[]).length > 0);
}

/** Anti-vacío al abrir un piso: la caché local con contenido gana a una copia vacía en la BD (Base de Datos) aunque la BD traiga un `ts` (marca de tiempo en ms) mayor por un vaciado accidental.
 *  Ej: `trazosLocalGanaABdVacia({ ramales: [{ id: 'R1' }] }, { ramales: [] })` → `true`. */
export function trazosLocalGanaABdVacia(local: unknown, db: unknown): boolean {
  return trazosDocHasContent(local) && !trazosDocHasContent(db);
}

/** Espejo anti-vacío: la copia de la BD (Base de Datos) con contenido gana a una caché local vacía o ausente aunque el `ts` (marca de tiempo en ms) local sea mayor; un borrado total legítimo solo prevalece cuando el vacío ya subió a la BD.
 *  Ej: `trazosBdGanaALocalVacia({ ramales: [] }, { ramales: [{ id: 'R1' }] })` → `true`. */
export function trazosBdGanaALocalVacia(local: unknown, db: unknown): boolean {
  return trazosDocHasContent(db) && !trazosDocHasContent(local);
}

/** Etiquetas de `arbitrarCarga` (las mismas del diario de trazos): `'bd'` = cargar la copia BD (Base de Datos) en motor y caché; `'local-contenido'`/`'local-ts'` = conservar la caché local y re-subirla; `'nada'` = empate de `ts` (marca de tiempo en ms), no sobrescribe ni re-sube.
 *  Ej: BD ts 2000 vs local ts 1000 → `'bd'`; local con datos vs BD vacía → `'local-contenido'`; ambos vacíos con ts local mayor → `'local-ts'` (caracterizado en test). */
export type DecisionCarga = 'bd' | 'local-contenido' | 'local-ts' | 'nada';

/** Decide qué copia manda al abrir un piso: primero anti-vacío (un vacío nunca pisa contenido) y después el mayor `ts` (marca de tiempo en ms); complementa el LWW (ultima escritura gana) del guardado.
 *  Ej: local ts 1000 vs BD ts 2000 → `'bd'`; local con R1 (ts 100) vs BD vacía (ts 999) → `'local-contenido'`; empate → `'nada'`.
 *  @param localData/dbData documentos leídos (local o `null`); @param localTs/dbTs ts en ms (`null`/`undefined` = 0). @returns una `DecisionCarga` para el loader. */
export function arbitrarCarga(
  localData: unknown,
  dbData: unknown,
  localTs: number | null | undefined,
  dbTs: number | null | undefined,
): DecisionCarga {
  const ganaLocal = trazosLocalGanaABdVacia(localData, dbData);
  const ganaBd =
    !ganaLocal &&
    (Number(dbTs ?? 0) > Number(localTs ?? 0) ||
      !localData ||
      trazosBdGanaALocalVacia(localData, dbData));
  if (ganaLocal) return 'local-contenido';
  if (ganaBd) return 'bd';
  if (localGanaABdPorTs(localTs, dbTs) && localData) return 'local-ts';
  return 'nada';
}

/** Efectos de escritura de cada `DecisionCarga`, derivados SOLO de la etiqueta (sin segunda regla): quién gana, qué documento manda y qué se escribe en la caché, para que el loader no reinterpret la regla.
 *  Ej: local atrasada (ts 1000) vs BD (ts 2000) → gana la BD, se escribe la caché con el doc de la BD y `pisaCacheLocal` queda `true` (había copia local).
 *  Ojo: `pisaCacheLocal` solo describe la escritura en caché; NO manda a borrar la copia local leída: el loader puede fusionar asociaciones desde ella (`restaurarAsociacionesDesdeLocal`) y re-subir el doc fusionado, y esa fusión no es arbitraje (aquí `subirCacheLocalABd` queda `false`). */
export interface DecisionArbitrajeCarga {
  /** Etiqueta de `arbitrarCarga`, tal cual: la consume el diario de trazos y el loader. */
  decision: DecisionCarga;
  /** Lado que prevalece; `null` en `'nada'` (nadie sobrescribe a nadie). */
  gana: 'bd' | 'local' | null;
  /** Documento que prevalece (la misma referencia recibida); `null` en `'nada'`. */
  documentoGanador: unknown;
  /** `'bd'` = escribir la caché local con el documento BD; `null` = la caché no se toca. */
  escribirCacheLocal: 'bd' | null;
  /** `true` = re-subir la copia local ganadora a la BD (`'local-contenido'` y `'local-ts'`). */
  subirCacheLocalABd: boolean;
  /** `true` = había copia local y escribir el documento BD en la caché la pisa (local atrasada o vacía). NO implica descartar la copia local leída: el loader puede fusionar asociaciones desde ella antes de escribir (ver nota de la interfaz). Ej: local ts 1000 vs BD ts 2000 → `true`; sin copia local → `false`. */
  pisaCacheLocal: boolean;
}

/** Arbitra la carga y traduce la etiqueta a efectos de escritura, para que quien abre el piso no reinterpret la regla.
 *  Ej: `arbitrarCargaDetalle(localVieja, bdNueva, 1000, 2000)` → `{ decision: 'bd', gana: 'bd', escribirCacheLocal: 'bd', subirCacheLocalABd: false, pisaCacheLocal: true }`.
 *  @param localData/dbData documentos (local o `null`); @param localTs/dbTs ts en ms (`null`/`undefined` = 0). @returns la decisión con sus efectos derivados de `arbitrarCarga`. */
export function arbitrarCargaDetalle(
  localData: unknown,
  dbData: unknown,
  localTs: number | null | undefined,
  dbTs: number | null | undefined,
): DecisionArbitrajeCarga {
  const decision = arbitrarCarga(localData, dbData, localTs, dbTs);
  const ganaBd = decision === 'bd';
  const ganaLocal = decision === 'local-contenido' || decision === 'local-ts';
  return {
    decision,
    gana: ganaBd ? 'bd' : ganaLocal ? 'local' : null,
    documentoGanador: ganaBd ? dbData : ganaLocal ? localData : null,
    escribirCacheLocal: ganaBd ? 'bd' : null,
    subirCacheLocalABd: ganaLocal,
    pisaCacheLocal: ganaBd && localData != null,
  };
}
