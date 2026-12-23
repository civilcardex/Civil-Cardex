/**
 * Árbol de presupuestos de CivilManager: clasifica un presupuesto (sub_proyecto, principal o
 * independiente) y aplana hasta 2 niveles para el render. Ej: un presupuesto con padre es
 * 'sub_proyecto' y sus hijos se listan con level 1 debajo de su principal.
 */

/** Clasifica un presupuesto para el árbol de proyectos: 'sub_proyecto' (tiene padre), 'principal' (marcado con_sub_proyectos o con hijos) o 'independiente'. */
export function getTipoProyecto(
  p: { parent_id: string | null; con_sub_proyectos: boolean; id: string },
  presupuestos: { parent_id: string | null }[],
): 'sub_proyecto' | 'principal' | 'independiente' {
  if (p.parent_id) return 'sub_proyecto';
  const tieneHijos = presupuestos.some((x) => x.parent_id === p.id);
  if (tieneHijos || p.con_sub_proyectos) return 'principal';
  return 'independiente';
}

/** Aplana el árbol de presupuestos (hasta 2 niveles) en lista ordenada con level para indentar el render; los huérfanos (padre borrado) se tratan como raíz para que no desaparezcan de la lista. */
export function flattenPresupuestos<T extends { id: string; parent_id: string | null }>(
  presupuestos: T[],
): { pres: T; level: number }[] {
  const result: { pres: T; level: number }[] = [];
  // Huérfanos (parent_id apuntando a un padre eliminado): tratados como raíz — sin esto
  // quedaban invisibles e irrecuperables en la UI.
  const ids = new Set(presupuestos.map((p) => p.id));
  const principales = presupuestos.filter((p) => !p.parent_id || !ids.has(p.parent_id));
  for (const p of principales) {
    result.push({ pres: p, level: 0 });
    const hijos = presupuestos.filter((x) => x.parent_id === p.id);
    for (const h of hijos) result.push({ pres: h, level: 1 });
  }
  return result;
}
