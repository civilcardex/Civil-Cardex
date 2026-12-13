/** Cómo se alimenta la red de agua fría (af (Agua Fría)): equipo de presión (ep), tanque alto o red directa. */
export type AfAlim = 'ep' | 'tanque' | 'red';

// Padre de cada subred: sin él activo su fila ni siquiera se ofrece.
const PADRE_SUBRED: Record<string, string> = { vent: 'san', recolectora: 'll', rejillas: 'gas' };

/** Resuelve las redes que quedan disponibles tras un cambio. Ej: una sección dependiente puede dejar de estar
 * disponible al desactivar su red principal. Orden visual de la tarjeta: principales primero (ll, af, ac, rci,
 * gas), cada subred tras su padre y san/vent al final; ep y bom no van en esta lista. */
export function ordenarRedesActivas<T extends { id: string }>(redes: readonly T[]): T[] {
  const mainNets = redes.filter(
    (r) =>
      r.id !== 'ep' &&
      r.id !== 'bom' &&
      r.id !== 'san' &&
      r.id !== 'vent' &&
      r.id !== 'recolectora' &&
      r.id !== 'rejillas',
  );
  const sanRede = redes.find((x) => x.id === 'san');
  const ventRede = redes.find((x) => x.id === 'vent');
  const llRede = redes.find((x) => x.id === 'll');
  const recolectoraRede = redes.find((x) => x.id === 'recolectora');
  const gasRede = redes.find((x) => x.id === 'gas');
  const rejillasRede = redes.find((x) => x.id === 'rejillas');
  const ordered = [...mainNets];
  if (sanRede) ordered.push(sanRede);
  if (ventRede) ordered.push(ventRede);
  if (llRede && recolectoraRede) {
    const llIdx = ordered.indexOf(llRede);
    if (llIdx >= 0) ordered.splice(llIdx + 1, 0, recolectoraRede);
  }
  if (gasRede && rejillasRede) {
    const gasIdx = ordered.indexOf(gasRede);
    if (gasIdx >= 0) ordered.splice(gasIdx + 1, 0, rejillasRede);
  }
  return ordered;
}

/** Filas visibles de la tarjeta: una subred con el padre apagado se oculta (no se deshabilita). Ej: sin ll activa,
 * recolectora no aparece aunque siga marcada en el set. */
export function filasRedesActivas<T extends { id: string }>(
  ordenadas: readonly T[],
  activas: ReadonlySet<string>,
): Array<{ red: T; on: boolean; esSub: boolean; padreOn: boolean }> {
  const filas: Array<{ red: T; on: boolean; esSub: boolean; padreOn: boolean }> = [];
  for (const r of ordenadas) {
    const padre = PADRE_SUBRED[r.id];
    const esSub = padre !== undefined;
    const padreOn = padre === undefined ? true : activas.has(padre);
    if (esSub && !padreOn) continue;
    filas.push({ red: r, on: activas.has(r.id), esSub, padreOn });
  }
  return filas;
}

/** Alterna una red y devuelve el set nuevo (sin mutar el de entrada). Ej: apagar san también apaga vent; apagar ll
 * deja recolectora latente en el set hasta reactivar ll. */
export function alternarRedActiva(activas: ReadonlySet<string>, id: string): Set<string> {
  const on = activas.has(id);
  const sanOn = activas.has('san');
  const llOn = activas.has('ll');
  const gasOn = activas.has('gas');
  const n = new Set(activas);
  if (id === 'recolectora' && !llOn && !on) {
    n.add('ll');
    n.add(id);
  } else if (id === 'rejillas' && !gasOn && !on) {
    n.add('gas');
    n.add(id);
  } else if (id === 'vent' && !sanOn && !on) {
    n.add(id);
  } else {
    if (on) n.delete(id);
    else n.add(id);
    // La ventilación siempre acompaña a la sanitaria: activar san activa vent, desactivar
    // san la apaga también.
    if (id === 'san') {
      if (on) n.delete('vent');
      else n.add('vent');
    }
  }
  return n;
}

/** Set de redes tras elegir la alimentación de af: con ep suma ep; con tanque o red lo quita. Ej: pasar de tanque a
 * equipo de presión marca ep activa sin tocar la tarjeta de equipos. */
export function redesTrasAlimentacionAf(activas: ReadonlySet<string>, v: AfAlim): Set<string> {
  const n = new Set(activas);
  if (v === 'ep') n.add('ep');
  else n.delete('ep');
  return n;
}

/** Alimentación de af (Agua Fría) que se muestra: si pide ep pero ep no está activa, se muestra red (solo lectura,
 * no muta el estado guardado). Ej: ep apagado desde Equipos con alimentación en ep → la tarjeta enseña «Red». */
export function alimentacionAfEfectiva(activas: ReadonlySet<string>, afAlim: AfAlim): AfAlim {
  return activas.has('af') && afAlim === 'ep' && !activas.has('ep') ? 'red' : afAlim;
}

const EXCLUIDAS_DEL_CONTEO = new Set(['ep', 'bom', 'vent', 'recolectora', 'rejillas']);

/** Cuenta las redes principales activas sobre el total principal (sin equipos ni subredes). Ej: san+af+ep activas →
 * 2 de 6. */
export function contarRedesPrincipales(
  catalogo: readonly { id: string }[],
  activas: ReadonlySet<string>,
): { activas: number; total: number } {
  return {
    activas: [...activas].filter((id) => !EXCLUIDAS_DEL_CONTEO.has(id)).length,
    total: catalogo.filter((r) => !EXCLUIDAS_DEL_CONTEO.has(r.id)).length,
  };
}

/** Color efectivo de una red y su variable CSS: recolectora hereda el de ll y rejillas el de gas. Ej: recolectora
 * sin color propio se pinta con el de lluvias. */
export function colorEfectivoRed(
  id: string,
  netColors: Record<string, string>,
): { cssVar: string; currentColor: string } {
  const cssVar = `--${id === 'recolectora' ? 'll' : id === 'rejillas' ? 'gas' : id}`;
  const currentColor =
    id === 'recolectora'
      ? netColors['ll'] || '#8B5CF6'
      : id === 'rejillas'
        ? netColors['gas'] || '#A855F7'
        : netColors[id] || '#666';
  return { cssVar, currentColor };
}
