// localStorage del visor: carga/guardado con prefijo civilflow_, cuota, trazos locales y
// proyecto activo (validación UUID). Extraído verbatim de storageService (2026-10-06).
import { devError } from '../../../../utils/devError.ts';
import { TRAZOS_PREFIX, ACTIVE_PROYECTO_ID_KEY } from '../../constants/storage-keys.ts';
import type { PlanoWorkData } from '../../lib/PlanoEngine/PlanoPersistence.ts';
import { journalTrazos } from './strokesJournal.ts';

const PREFIX = 'civilflow_';

/**
 * Enumera las claves crudas de `localStorage` que empiezan por `prefix` (incluyendo `'civilflow_'` cuando corresponda),
 * para recorrer respaldos o trazos sin repetir el bucle manual. Ej: `listRawKeys('civilflow_trazos_')` → `['civilflow_trazos_501']`.
 */
export function listRawKeys(prefix: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(prefix)) out.push(k);
  }
  return out;
}

/**
 * Lee y parsea un valor JSON desde `localStorage` bajo `'civilflow_' + key`; devuelve `fallback` si falta o el JSON está roto (no lanza).
 * Ej: `loadFromStorage('trazos_501', null)`.
 */
export function loadFromStorage<T>(key: string, fallback: T): T {
  const fullKey = PREFIX + key;
  try {
    const raw = localStorage.getItem(fullKey);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch (e) {
    devError('storageService load:', key, e);
    return fallback;
  }
}

const quotaFailedKeys = new Set<string>();
/**
 * Guarda el dibujo de un piso en `localStorage` preservando la marca `assocLayout` (evita repetir la migración entre pisos al reabrir)
 * y registrando la escritura en el diario de trazos. Devuelve `false` si la cuota local falla (el consumidor debe tratar el guardado local como fallido).
 * Ej: `saveTrazosLocales('501', { ramales: [...], ts: Date.now() })` → `true`.
 */
export function saveTrazosLocales(planId: string | number, doc: Record<string, unknown>): boolean {
  try {
    const previo = loadFromStorage<{ assocLayout?: number } | null>(
      TRAZOS_PREFIX + String(planId),
      null,
    );
    if (doc.assocLayout == null && previo?.assocLayout != null) {
      doc.assocLayout = previo.assocLayout;
    }
  } catch {
    /* sin marca previa accesible: guardar tal cual */
  }
  // false = la caché local NO se pudo escribir (cuota llena): quien llama tiene que saberlo,
  // si no persiste una corrección y cree que sí (el doc viejo sigue en storage).
  const ok = saveToStorage(TRAZOS_PREFIX + String(planId), doc, { sinDiario: true });
  journalTrazos('local', planId, doc, ok ? undefined : 'cuota-llena');
  return ok;
}

/**
 * Compara marcas de tiempo (`ts`, en milisegundos) entre la caché local y la BD (Base de Datos): gana la mayor y una copia sin `ts` cuenta como `0`.
 * Por eso todo guardado local estampa `ts` fresco; si no, la BD sobrescribiría la edición en la siguiente apertura.
 * Ej: `localGanaABdPorTs(2000, 1000)` → `true`; `localGanaABdPorTs(null, 500)` → `false`.
 * @param localTs marca de tiempo en ms de la copia local (`null`/`undefined` = `0`).
 * @param dbTs marca de tiempo en ms de la copia en BD (`null`/`undefined` = `0`).
 * @returns `true` cuando la copia local es estrictamente más reciente.
 */
export function localGanaABdPorTs(
  localTs: number | null | undefined,
  dbTs: number | null | undefined,
): boolean {
  return Number(localTs ?? 0) > Number(dbTs ?? 0);
}

/**
 * Serializa a JSON y escribe en `localStorage` bajo `'civilflow_' + key`.
 * Devuelve `false` y dispara `civilflow_local_quota` en `window` si el navegador rechaza la escritura (cuota llena),
 * o `civilflow_local_quota_ok` al recuperarse: el visor escucha ambos para mostrar la alerta roja. Ej: `saveToStorage('trazos_501', doc)` → `true`.
 */
export function saveToStorage(key: string, data: unknown, opts?: { sinDiario?: boolean }): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(data));
  } catch (e) {
    devError('storageService save:', key, e);
    quotaFailedKeys.add(key);
    try {
      window.dispatchEvent(new CustomEvent('civilflow_local_quota', { detail: { key } }));
    } catch {
      /* ignore */
    }
    return false;
  }
  // Caja negra (solo DEV): las escrituras CRUDAS del doc de trazos (saveData cross-floor,
  // handleSaveConfig, drawingWrites, writePlanDoc...) no pasaban por saveTrazosLocales y eran
  // invisibles en el diario — justo el hueco donde vive el "piso vaciado". saveTrazosLocales
  // anota su propia entrada `local` (sinDiario) para no duplicar.
  if (!opts?.sinDiario && key.startsWith(TRAZOS_PREFIX)) {
    journalTrazos('raw', key.slice(TRAZOS_PREFIX.length), data);
  }
  if (quotaFailedKeys.size > 0) {
    quotaFailedKeys.clear();
    try {
      window.dispatchEvent(new Event('civilflow_local_quota_ok'));
    } catch {
      /* ignore */
    }
  }
  return true;
}

/** Elimina `'civilflow_' + key` de `localStorage` sin lanzar si el almacenamiento está bloqueado. Ej: `removeFromStorage('trazos_501')`. */
export function removeFromStorage(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch (e) {
    devError('storageService remove:', key, e);
  }
}

/** Expresión para filtrar IDs numéricos pre-conversión (ej: `"42"`) y evitar errores 22P02 en consultas por UUID (Identificador Unico Universal). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * ID del proyecto activo de ESTA pestaña en memoria (aislado de `localStorage`).
 * `localStorage` se comparte entre pestañas: leerlo en caliente haría que abrir el proyecto B en otra pestaña redirigiera guardados destructivos del RPC (llamada a procedimiento remoto de Supabase) de esta pestaña.
 */
let proyectoSesionId: string | null | undefined = undefined;

/** Devuelve el UUID (Identificador Unico Universal) del proyecto activo de esta pestaña o `null` si no hay uno válido (IDs numéricos heredados devuelven `null` sin purgar aquí). Ej: `getActiveProyectoId()` → `'11111111-...' | null`. */
export function getActiveProyectoId(): string | null {
  if (proyectoSesionId === undefined) {
    const raw = localStorage.getItem(ACTIVE_PROYECTO_ID_KEY);
    const id = raw && raw.trim() ? raw.trim() : null;
    proyectoSesionId = id && UUID_RE.test(id) ? id : null;
  }
  return proyectoSesionId;
}

/**
 * Fija el proyecto activo de esta pestaña y persiste el puntero en `localStorage` (único canal de escritura; si storage está bloqueado manda la sesión en memoria).
 * Ej: `setActiveProyectoId('11111111-1111-4111-8111-111111111111')` al abrir proyecto, o `setActiveProyectoId(null)` al cerrar sesión.
 */
export function setActiveProyectoId(id: string | null): void {
  proyectoSesionId = id;
  try {
    if (id == null) localStorage.removeItem(ACTIVE_PROYECTO_ID_KEY);
    else localStorage.setItem(ACTIVE_PROYECTO_ID_KEY, id);
  } catch {
    /* storage bloqueado: la sesión en memoria sigue mandando */
  }
}

/** Documento de dibujo de un piso (ramales, bajantes, cámara y escala) con campos opcionales. Ej: `loadPlanTrazos('501')` devuelve este tipo. */
export type PlanTrazos = Partial<PlanoWorkData>;

/** Lee el dibujo cacheado de un piso (`civilflow_trazos_<planId>`) o `null` si no existe. Ej: `loadPlanTrazos('501')`. */
export function loadPlanTrazos(planId: string): PlanTrazos | null {
  return loadFromStorage<PlanTrazos | null>(TRAZOS_PREFIX + planId, null);
}

/** Escribe el dibujo de un piso directo en `localStorage` (para preservar `assocLayout` y conocer fallos de cuota usa `saveTrazosLocales`). Ej: `savePlanTrazos('501', doc)`. */
export function savePlanTrazos(planId: string, data: unknown): void {
  saveToStorage(TRAZOS_PREFIX + planId, data);
}
