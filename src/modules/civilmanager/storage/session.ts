import { supabase } from '../../../lib/supabase';

/** Par cuenta+proyecto que aísla la caché IDB (IndexedDB) y las colas de guardado en CM (CivilManager). */
export interface CmStorageScope {
  userId: string;
  proyectoId: string;
}

/**
 * Serializa el alcance cuenta+proyecto en una clave única sin colisiones para IDB (IndexedDB) y mapas en memoria.
 * Ej: `cmScopeKey({ userId: 'u1', proyectoId: 'p1' })` → `'["u1","p1"]'`.
 * @param scope cuenta autenticada y proyecto activo de CM (CivilManager).
 * @returns clave JSON determinista del par.
 */
export const cmScopeKey = ({ userId, proyectoId }: CmStorageScope): string =>
  JSON.stringify([userId, proyectoId]);

/** Proyecto activo de ESTA pestaña, en memoria (idea Flow `getActiveProyectoId`): leer el puntero `localStorage` en cada guardado haría que abrir otro proyecto en otra pestaña redirigiera los guardados de esta. `undefined` = aún sin semilla. */
let proyectoSesionId: string | null | undefined = undefined;

/**
 * Devuelve el proyecto activo de esta pestaña: siembra en memoria desde `localStorage` la
 * primera vez y devuelve siempre ese valor, aunque otra pestaña actualice el puntero compartido.
 * Ej: pestaña con proyecto A y otra que abre proyecto B → la pestaña A sigue guardando en A.
 */
export function getCmActiveId(): string | null {
  if (proyectoSesionId === undefined) {
    proyectoSesionId = localStorage.getItem('cm_proyecto_activo_id');
  }
  return proyectoSesionId;
}

/**
 * Fija el proyecto activo de esta pestaña y persiste el puntero en `localStorage`; si el
 * almacenamiento está bloqueado, manda la memoria (único canal de escritura propio de la
 * pestaña). Ej: cambiar de proyecto desde la URL usa `setCmActiveId(nuevoId)`.
 * @param id nuevo proyecto activo de la pestaña, o `null` sin proyecto.
 */
export function setCmActiveId(id: string | null): void {
  proyectoSesionId = id;
  try {
    if (id == null) localStorage.removeItem('cm_proyecto_activo_id');
    else localStorage.setItem('cm_proyecto_activo_id', id);
  } catch {
    /* almacenamiento bloqueado: la memoria de la pestaña sigue mandando */
  }
}

/** Captura el alcance activo de ESTA pestaña (memoria, no el puntero compartido en caliente) y la sesión de Supabase; devuelve `null` si falta alguno. Ej: sin proyecto abierto → `null`. */
export async function captureCmScope(): Promise<CmStorageScope | null> {
  const proyectoId = getCmActiveId();
  const userId = await getUserId();
  return proyectoId && userId ? { userId, proyectoId } : null;
}

/** Devuelve el `user.id` de la sesión activa de Supabase, o `null` si no hay sesión o falla la lectura (el consumidor detiene el guardado sin lanzar). Ej: usuario logueado → `'uuid-cuenta'`. */
export async function getUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}
