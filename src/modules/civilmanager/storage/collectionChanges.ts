/**
 * Cambios por colección de CM (CivilManager): calcula parches por ID (altas/cambios y borrados)
 * y los aplica localmente para confirmar la base sin reenviar listas completas.
 * Ej: editar 1 de 1000 insumos → `{ upserts: [i7], deleteIds: [] }`.
 */

/**
 * Las 11 claves de colección y preferencias de CM (CivilManager) que delimitan tanto el delta parcial de guardado
 * como el alcance de un borrador local: omitir una clave preserva sus filas remotas, mandarla como `[]` las borra.
 * Ej: editar solo precios de insumos produce alcance `['insumos']` y deja las otras 10 claves intactas en el servidor.
 */
export const CLAVES_CM = [
  'factoresPrestaciones',
  'cargos',
  'proveedores',
  'cuadrillas',
  'equipos',
  'insumos',
  'apus',
  'presupuestos',
  'config',
  'config_listas',
  'categorias_apu',
] as const;

/** Colecciones que viajan por ID. `config`, `config_listas` y `categorias_apu` son
 *  singletons (objetos/lista única) y siguen viajando completos. */
export const CLAVES_POR_ID: ReadonlySet<string> = new Set([
  'factoresPrestaciones',
  'cargos',
  'proveedores',
  'cuadrillas',
  'equipos',
  'insumos',
  'apus',
  'presupuestos',
]);

/**
 * Parche incremental de UNA colección por ID: altas/ediciones completas en `upserts` y borrados explícitos en `deleteIds`.
 * Evita reenviar la colección entera al editar una fila (el server reconstruye la lista vigente y aplica el parche).
 */
export interface CmPatchColeccion {
  upserts: Record<string, unknown>[];
  deleteIds: string[];
}

/** Nombre histórico del parche de presupuestos: misma forma. */
export type CmPresupuestosPatch = CmPatchColeccion;

/**
 * Calcula qué filas cambiaron o se eliminaron contra la base confirmada, comparando por ID (nunca por posición).
 * Reordenar no genera envíos; sin base confirmada (`null`) devuelve toda la lista en `upserts`.
 * Ej: editar `i7` y eliminar `i0` en 1000 insumos → `{ upserts: [i7], deleteIds: ['i0'] }`.
 * @param actuales filas actuales de la colección (saneadas o crudas según el llamador).
 * @param base filas confirmadas en el servidor, o `null` si aún no hay base.
 * @returns parche con filas modificadas/nuevas y los IDs eliminados.
 */
export function cmPatchDeColeccion(
  actuales: Record<string, unknown>[],
  base: Record<string, unknown>[] | null,
): CmPatchColeccion {
  if (!base) return { upserts: actuales, deleteIds: [] };
  const porId = new Map(base.map((p) => [String(p.id), p]));
  const idsActuales = new Set(actuales.map((p) => String(p.id)));
  return {
    upserts: actuales.filter((p) => {
      const previo = porId.get(String(p.id));
      return !previo || JSON.stringify(previo) !== JSON.stringify(p);
    }),
    deleteIds: base.filter((p) => !idsActuales.has(String(p.id))).map((p) => String(p.id)),
  };
}

/** Parche de presupuestos: alias histórico de cmPatchDeColeccion. */
export function cmPatchDePresupuestos(
  actuales: Record<string, unknown>[],
  base: Record<string, unknown>[] | null,
): CmPresupuestosPatch {
  return cmPatchDeColeccion(actuales, base);
}

/** Aplica un parche por ID a la lista local (confirmación optimista de la base): quita los
 *  borrados, reemplaza por id y añade los nuevos al final conservando el orden previo.
 *  Ej: [A, B] + { upserts: [B'], deleteIds: ['A'] } → [B']. */
export function aplicarPatchLocal(
  actuales: Record<string, unknown>[],
  patch: CmPatchColeccion,
): Record<string, unknown>[] {
  const borrados = new Set(patch.deleteIds);
  const idsPrevios = new Set(actuales.map((p) => String(p.id)));
  const porId = new Map(
    actuales.filter((p) => !borrados.has(String(p.id))).map((p) => [String(p.id), p]),
  );
  for (const u of patch.upserts) porId.set(String(u.id), u);
  return [
    ...actuales.filter((p) => !borrados.has(String(p.id))).map((p) => porId.get(String(p.id)) ?? p),
    ...patch.upserts.filter((u) => !idsPrevios.has(String(u.id))),
  ];
}
