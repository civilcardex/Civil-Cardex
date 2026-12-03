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

/** Captura el alcance activo leyendo `cm_proyecto_activo_id` de localStorage y la sesión de Supabase; devuelve `null` si falta alguno. Ej: sin proyecto abierto → `null`. */
export async function captureCmScope(): Promise<CmStorageScope | null> {
  const proyectoId = localStorage.getItem('cm_proyecto_activo_id');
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
