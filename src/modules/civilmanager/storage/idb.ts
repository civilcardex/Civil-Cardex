import type { FilasPendientes } from './confirmedBase.ts';
import { devError } from '../../../utils/devError.ts';
import { idbTx, openIdb } from '../../../lib/idb';
import { migrateState } from './serialize.ts';
import type { CivilManagerState } from '../types.ts';
import { cmScopeKey, type CmStorageScope } from './session.ts';

/**
 * Respaldo local en IDB (IndexedDB) por cuenta y proyecto para CM (CivilManager).
 * Ej: abrir el proyecto B sin conexión nunca lee el borrador del proyecto A.
 */
const DB_NAME = 'CivilManagerDB';
const STORE_NAME = 'state';
const DB_VERSION = 1;

interface StoredSnapshot {
  k: string;
  d: Partial<CivilManagerState>;
  version: string | null;
  pending: boolean;
  /** Alcance del borrador: claves de `CLAVES_CM` que difieren de la base confirmada (ej: `['insumos']`).
   *  `null` indica borrador legado sin alcance registrado, que al recuperar se aplica entero. */
  scope: string[] | null;
  /** Alcance fino por ID de presupuestos respecto a la base confirmada (ej: `{ editados: ['P2'], eliminados: ['P0'] }`).
   *  Ausente en borradores anteriores al parche: la recuperación cae al alcance por colección. */
  filas?: FilasPendientes;
  presupuestos?: { editados: string[]; eliminados: string[] };
}

/**
 * Lee el borrador guardado en IDB (IndexedDB) para una cuenta y proyecto y migra claves faltantes.
 * Devuelve `null` tanto si no hay borrador como si IDB falla (el consumidor continúa cargando desde el servidor).
 * Ej: `loadFromIdb({ userId: 'u1', proyectoId: 'p1' })` → `{ state, pending: true, scope: ['insumos'], ... }`.
 */
export async function loadFromIdb(scope: CmStorageScope) {
  try {
    const db = await openIdb(DB_NAME, DB_VERSION, STORE_NAME, 'k');
    const record = await idbTx<StoredSnapshot | undefined>(db, STORE_NAME, 'readonly', (store) =>
      store.get(cmScopeKey(scope)),
    );
    return record
      ? {
          state: migrateState(record.d),
          version: record.version,
          pending: record.pending,
          scope: record.scope ?? null,
          presupuestos: record.presupuestos,
          filas: record.filas,
        }
      : null;
  } catch (e) {
    devError('civilManagerStorage load IDB:', e);
    return null;
  }
}

/**
 * Escribe el borrador local en IDB (IndexedDB) junto con su alcance (`scopeCol` y `presupuestos`)
 * para que la recuperación solo pise lo editado. Devuelve `false` si IDB falla (cuota o bloqueo):
 * el consumidor debe mostrar aviso real de respaldo fallido. Ej: `saveToIdb(scope, st, null, true, ['insumos'])` → `true`.
 */
export async function saveToIdb(
  scope: CmStorageScope,
  state: CivilManagerState,
  version: string | null,
  pending: boolean,
  /** Claves de `CLAVES_CM` pendientes frente a la base confirmada; `null` si ya está confirmado. */
  scopeCol: string[] | null = null,
  /** IDs de presupuestos editados y eliminados frente a la base; ausente en borradores legados. */
  presupuestos?: { editados: string[]; eliminados: string[] },
  filas?: FilasPendientes,
): Promise<boolean> {
  try {
    const db = await openIdb(DB_NAME, DB_VERSION, STORE_NAME, 'k');
    await idbTx<void>(db, STORE_NAME, 'readwrite', (store) =>
      store.put({
        k: cmScopeKey(scope),
        d: state,
        version,
        pending,
        scope: scopeCol,
        filas,
        presupuestos,
      } satisfies StoredSnapshot),
    );
    return true;
  } catch (e) {
    devError('civilManagerStorage save IDB:', e);
    return false;
  }
}

/**
 * Detecta si existe el respaldo legado (clave `'civilmanager'`, anterior a la separación por proyecto)
 * en IDB (IndexedDB) con al menos un registro de APU (Analisis de Precio Unitario), equipos, insumos o cuadrillas.
 * Nunca se carga para trabajar: solo dispara el aviso de recuperación manual. Ej: clave ausente → `false`.
 */
export async function hayRespaldoLegado(): Promise<boolean> {
  try {
    const db = await openIdb(DB_NAME, DB_VERSION, STORE_NAME, 'k');
    const record = await idbTx<(StoredSnapshot & { d: Partial<CivilManagerState> }) | undefined>(
      db,
      STORE_NAME,
      'readonly',
      (store) => store.get('civilmanager'),
    );
    if (!record) return false;
    const d = record.d ?? {};
    return [d.apus, d.equipos, d.insumos, d.cuadrillas].some(
      (xs) => Array.isArray(xs) && xs.length > 0,
    );
  } catch {
    return false;
  }
}
