/**
 * Lectura y aplicación en el navegador de la transferencia local (Fase 2D).
 * Solo se usa desde la vista de recuperación: lee claves del origen actual, arma la
 * vista para exportar y aplica una importación ya validada sin borrar ni pisar datos.
 * Las lecturas distinguen vacío de bloqueado/corrupto (error visible, nunca [] mudo).
 * Ej: const vista = await vistaLocalActual(userId); const exp = exportar(vista).
 */
import { idbTx, openIdb } from '../idb.ts';
import type {
  EntradaAlmacen,
  EntradaIdb,
  EstadoLectura,
  ProyectoRef,
  ResultadoImportacion,
  VistaLocal,
} from './transferFormat.ts';

const DB_CM = 'CivilManagerDB';
const STORE_CM = 'state';
const VERSION_CM = 1;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lectura de localStorage con estado: `error` null = ok (aunque esté vacía). */
export interface LecturaLocal {
  entradas: EntradaAlmacen[];
  error: string | null;
}

/** Lectura de IDB con estado: `error` null = ok (aunque no haya borradores). */
export interface LecturaIdb {
  registros: EntradaIdb[];
  error: string | null;
}

/** Resultado de aplicar: lo escrito, lo que faltó, fallos y conflictos nuevos (detectados al escribir). */
export interface ResultadoAplicacion {
  escritas: string[];
  faltan: string[];
  fallidas: string[];
  conflictosNuevos: string[];
}

/** Todas las claves de localStorage del origen actual (el filtro de autorizadas vive en exportar). */
export function leerLocalStorage(): LecturaLocal {
  const salida: EntradaAlmacen[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (clave)
        salida.push({ area: 'localStorage', clave, valor: localStorage.getItem(clave) ?? '' });
    }
    return { entradas: salida, error: null };
  } catch (e) {
    return { entradas: [], error: `localStorage inaccesible: ${String(e)}` };
  }
}

/** Clave de alcance ["userId","proyectoId"] pertenece a esta cuenta. Ej: '["u1","<uuid>"]' con userId 'u1' → true. */
function claveEsDeCuenta(clave: string, userId: string): boolean {
  try {
    const p: unknown = JSON.parse(clave);
    return Array.isArray(p) && p[0] === userId;
  } catch {
    return false;
  }
}

/**
 * Enumera SOLO las claves del store con un cursor (navegadores sin getAllKeys):
 * nunca se serializa contenido, solo se recorre cada clave de alcance.
 */
function leerClavesPorCursor(db: IDBDatabase): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const claves: unknown[] = [];
    const tx = db.transaction(STORE_CM, 'readonly');
    const req = tx.objectStore(STORE_CM).openCursor();
    req.onsuccess = () => {
      const cursor = req.result as IDBCursorWithValue | null;
      if (!cursor) return;
      claves.push(cursor.key);
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve(claves);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * Registros de IDB de CM de una cuenta (clave de alcance ["userId","proyectoId"]).
 * Lee por claves (getAllKeys + get por clave coincidente): los registros de OTRA
 * cuenta nunca se piden ni se serializan. Sin getAllKeys, cursor manual con el
 * mismo contrato (solo claves propias llegan a JSON.stringify).
 */
export async function leerIdbCm(userId: string): Promise<LecturaIdb> {
  try {
    const db = await openIdb(DB_CM, VERSION_CM, STORE_CM, 'k');
    let claves: unknown[];
    try {
      claves = await idbTx<unknown[]>(db, STORE_CM, 'readonly', (store) => store.getAllKeys());
    } catch {
      // getAllKeys ausente en navegadores viejos: el cursor enumera claves sin tocar contenido.
      claves = await leerClavesPorCursor(db);
    }
    const propias = claves.filter(
      (k): k is string => typeof k === 'string' && claveEsDeCuenta(k, userId),
    );
    const registros: EntradaIdb[] = [];
    for (const clave of propias) {
      const reg = await idbTx<unknown>(db, STORE_CM, 'readonly', (store) => store.get(clave));
      if (reg && typeof reg === 'object') registros.push({ clave, valor: JSON.stringify(reg) });
    }
    return { registros, error: null };
  } catch (e) {
    return { registros: [], error: `IDB de Manager inaccesible: ${String(e)}` };
  }
}

/** Proyectos determinables solo desde lo leído (sin inventar): puntero activo de Flow/Manage si es
 *  UUID válido y alcances de los borradores IDB. Ej: entradas con civilflow_active_proyecto_id=UUID → flow. */
export function proyectosDesdeLectura(
  entradas: EntradaAlmacen[],
  idb: EntradaIdb[],
): ProyectoRef[] {
  const proyectos: ProyectoRef[] = [];
  const vistos = new Set<string>();
  const agregar = (modulo: ProyectoRef['modulo'], proyectoId: string) => {
    if (!UUID_RE.test(proyectoId)) return;
    const k = `${modulo}:${proyectoId}`;
    if (vistos.has(k)) return;
    vistos.add(k);
    proyectos.push({ modulo, proyectoId });
  };
  for (const e of entradas) {
    if (e.clave === 'civilflow_active_proyecto_id') agregar('flow', e.valor);
    if (e.clave === 'cm_proyecto_activo_id') agregar('manage', e.valor);
  }
  for (const e of idb) {
    try {
      const p: unknown = JSON.parse(e.clave);
      if (Array.isArray(p) && typeof p[1] === 'string') agregar('manage', p[1]);
    } catch {
      // clave legada sin alcance: queda inventariada, no se traslada.
    }
  }
  return proyectos;
}

/** Vista local completa del origen actual para esta cuenta, con estado de lectura visible. */
export async function vistaLocalActual(userId: string): Promise<VistaLocal> {
  const { entradas, error: errorLs } = leerLocalStorage();
  const { registros: idb, error: errorIdb } = await leerIdbCm(userId);
  const lectura: EstadoLectura = { localStorage: errorLs, idb: errorIdb };
  return {
    origen: window.location.origin,
    userId,
    entradas,
    idb,
    proyectos: proyectosDesdeLectura(entradas, idb),
    lectura,
  };
}

/** Escribe SOLO las claves autorizadas (clavesAplicadas). Re-comprueba el destino justo antes de
 *  escribir: si el valor cambió desde la validación, es conflicto nuevo y NO se escribe.
 *  @returns Resultado con escritas/faltan/fallidas/conflictosNuevos. */
export function aplicarClaves(res: ResultadoImportacion): ResultadoAplicacion {
  const out: ResultadoAplicacion = { escritas: [], faltan: [], fallidas: [], conflictosNuevos: [] };
  if (!res.ok) return out;
  for (const clave of res.clavesAplicadas) {
    const valor = res.clavesFinales[clave];
    if (valor === undefined) continue;
    let actual: string | null;
    try {
      actual = localStorage.getItem(clave);
    } catch {
      out.fallidas.push(clave);
      continue;
    }
    if (actual === valor) continue; // ya está igual: no falta, no se escribe
    if (actual !== null && actual !== res.clavesFinales[clave]) {
      // Cambió entre validación y aplicación (o era conflicto al validar): no pisar.
      out.conflictosNuevos.push(clave);
      continue;
    }
    try {
      localStorage.setItem(clave, valor);
      out.escritas.push(clave);
    } catch {
      out.fallidas.push(clave); // cuota llena o bloqueo: se reporta, no se simula éxito
    }
  }
  return out;
}

/** Restaura los registros de IDB aplicables (solo los ausentes en el destino) con add():
 *  si el registro apareció en medio, add() falla sin pisar y se reporta como conflicto.
 *  @returns Resultado con escritas/conflictosNuevos/fallidas. */
export async function aplicarIdb(res: ResultadoImportacion): Promise<ResultadoAplicacion> {
  const out: ResultadoAplicacion = { escritas: [], faltan: [], fallidas: [], conflictosNuevos: [] };
  if (!res.ok || res.idbAplicables.length === 0) return out;
  let db: IDBDatabase;
  try {
    db = await openIdb(DB_CM, VERSION_CM, STORE_CM, 'k');
  } catch {
    out.fallidas.push(...res.idbAplicables.map((e) => `idb:${e.clave}`));
    return out;
  }
  for (const e of res.idbAplicables) {
    try {
      await idbTx<void>(db, STORE_CM, 'readwrite', (store) => store.add(JSON.parse(e.valor)));
      out.escritas.push(e.clave);
    } catch (err) {
      // ConstraintError = el registro apareció entre validación y aplicación: conflicto, no pisar.
      const nombre = (err as DOMException | null)?.name ?? '';
      if (nombre === 'ConstraintError') out.conflictosNuevos.push(`idb:${e.clave}`);
      else out.fallidas.push(`idb:${e.clave}`);
    }
  }
  return out;
}

/** Descarga la exportación como JSON versionado (sin credenciales ni pendientes). */
export function descargarExportacion(contenido: object, nombre: string): void {
  const blob = new Blob([JSON.stringify(contenido, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}
