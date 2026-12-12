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
 * Ej: local ts 1000 vs BD (Base de Datos) ts 2000 → 'bd'; local con R1 (ts 100) vs BD vacía (ts 999) → 'local-contenido'; empate con ambas copias presentes → 'nada'.
 * @param localData copia local o null; @param dbData copia BD o null; @param localTs/dbTs ts en ms (null/undefined = 0). @returns una DecisionCarga para el loader. */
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

/** Efectos de escritura derivados solo de la etiqueta DecisionCarga, para que el loader no reinterpret la regla: quién gana, qué doc manda y qué entra a caché.
 * Ej: local ts (marca de tiempo en ms) 1000 vs BD (Base de Datos) ts 2000 → gana BD y pisaCacheLocal=true si había copia local.
 * Ojo: pisar caché no borra la copia local leída; el loader aún puede fusionar desde ella (subirCacheLocalABd queda false). */
export interface DecisionArbitrajeCarga {
  decision: DecisionCarga;
  /** Lado que prevalece, para que el loader abra la copia ganadora; null en 'nada' (ninguno sobrescribe).
   * Ej: 'bd'→'bd'; 'local-ts'→'local'; 'nada'→null. */
  gana: 'bd' | 'local' | null;
  /** Documento ganador con la misma referencia recibida (sin copiar), para abrir/re-subir justo lo arbitrado; null en 'nada'.
   * Ej: decision 'bd' → documentoGanador === dbData recibido. */
  documentoGanador: unknown;
  /** 'bd' manda escribir en caché local el doc de BD (Base de Datos) (porque ganó); null = no tocar caché.
   * Ej: decision 'bd' → 'bd'; 'local-contenido' → null. */
  escribirCacheLocal: 'bd' | null;
  /** true re-sube la copia local ganadora a BD (Base de Datos), solo en 'local-contenido'/'local-ts'.
   * Ej: local con datos vs BD vacía → true; decision 'bd'/'nada' → false. */
  subirCacheLocalABd: boolean;
  /** true solo si decision 'bd' con copia local presente: al escribir BD (Base de Datos) en caché queda pisada, sin mandar borrar la leída (el loader puede fusionar desde ella).
   * Ej: local ts (marca de tiempo en ms) 1000 vs BD ts 2000 → true; sin copia local → false. */
  pisaCacheLocal: boolean;
}

/** Arbitra con arbitrarCarga y traduce la etiqueta a efectos, para que quien abre el piso no reinterpret la regla.
 * Ej: arbitrarCargaDetalle(localVieja, bdNueva, 1000, 2000) → {decision:'bd', gana:'bd', escribirCacheLocal:'bd', subirCacheLocalABd:false, pisaCacheLocal:true}.
 * @param localData copia local o null; @param dbData copia BD (Base de Datos) o null; @param localTs/dbTs ts (marca de tiempo en ms) (null/undefined=0). @returns decisión con efectos. */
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
