/** Filtros de secciones normativas: reciben el catálogo como entrada y no importan el índice
 *  desde la hoja. Ej: filtrarSecciones(secciones, 'CO', 'todos') devuelve las secciones de ese país. */

/** Secciones aplicables al país del proyecto y a la red filtrada. `'*'` = normativa común
 *  (NFPA 13 y tablas); el resto solo se muestra en el país que las adopta.
 *  Ej: filtrarSecciones(secciones, 'PE', 'gas') → NTC 3728 NO; NFPA 13 y tablas SÍ. */
export function filtrarSecciones<
  T extends { redes: readonly string[]; paises?: readonly string[] },
>(secciones: readonly T[], idPais: string, filtro: string): T[] {
  return secciones.filter((s) => {
    const paises = s.paises || [];
    if (paises.length && !paises.includes('*') && !paises.includes(idPais)) return false;
    if (filtro === 'todos') return true;
    return s.redes.includes('todos') || s.redes.includes(filtro);
  });
}

/** Secciones de un catálogo aplicables al país del proyecto y a la red filtrada. */
export function seccionesParaPais<
  T extends { redes: readonly string[]; paises?: readonly string[] },
>(secciones: readonly T[], idPais: string, filtro: string): T[] {
  return filtrarSecciones(secciones, idPais, filtro);
}
