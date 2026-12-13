/** Busca la bomba disponible para presentar su cálculo. Ej: si se retira la bomba seleccionada, la vista debe
 * revisar qué equipo puede mostrar (la primera disponible); sin bombas devuelve ''. */
export function resolverBombaSeleccionada<T extends { code: string }>(
  equipos: readonly T[],
  selBomba: string,
): string {
  return equipos.some((e) => e.code === selBomba) ? selBomba : equipos[0]?.code || '';
}
