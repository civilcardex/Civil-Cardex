import { isLdesvioRamalId } from '../../utils/associateBajanteAcrossFloors';

/** Pareja viejo→nuevo que produce la renumeración de un ramal, para aplicar el
 *  cambio conservando qué trazo era cada id. Ej: `{ ramal, oldId: 'RS3', newId: 'RS2' }`. */
export interface AsignacionIdRamal<T> {
  ramal: T;
  oldId: string;
  newId: string;
}

/** Ordena ramales por el número de su id (RAF10 después de RAF2) para reasignar consecutivos en orden. Ej: [RAF3, RAF1] con prefijo RAF → [RAF1, RAF3]. */
export function ordenarRamalesPorNumero<T extends { id?: string }>(lista: T[], pfx: string): T[] {
  lista.sort((a, b) => {
    const na = parseInt((a.id || '').replace(pfx, ''), 10) || 0;
    const nb = parseInt((b.id || '').replace(pfx, ''), 10) || 0;
    return na - nb;
  });
  return lista;
}

/** Números de rótulo que los Ldesvio (ramal desvio entrepisos) ya ocupan en una
 *  red, para que la renumeración nunca les robe el número. Ej: Ldesvio con rótulo
 *  RS2 (prefijo RS) en san (Sanitaria) → {2}. */
export function numerosOcupadosPorLdesvio(
  ramales: Array<{ net?: string; tipo?: string; id?: string; label?: string }>,
  netId: string,
  pfx: string,
): Set<number> {
  const taken = new Set<number>();
  // Los Ldesvio conservan su label como un ramal manual más: sus números quedan ocupados y la
  // renumeración de los ramales reales salta esos huecos (nunca se les roba el número).
  for (const r of ramales) {
    if (r.net !== netId || r.tipo === 'tributario') continue;
    if (!isLdesvioRamalId(r.id)) continue;
    const m = (r.label || r.id)?.match(new RegExp('^' + pfx + '(\\d+)$'));
    if (!m) continue;
    taken.add(parseInt(m[1], 10));
  }
  return taken;
}

/** Relaciona cada id viejo con su nuevo consecutivo libre (sin huecos, saltando ocupados) para conservar las referencias al aplicar. Ej: ids 2 y 3 sin ocupados → 2→1, 3→2. Devuelve también los números usados. */
export function construirAsignacionesIds<T extends { id: string }>(
  ordenados: T[],
  pfx: string,
  ocupados: Iterable<number>,
): { asignaciones: Array<AsignacionIdRamal<T>>; usados: Set<number> } {
  const usados = new Set<number>(ocupados);
  const asignaciones: Array<AsignacionIdRamal<T>> = [];
  for (const ramal of ordenados) {
    let n = 1;
    while (usados.has(n)) n++;
    usados.add(n);
    asignaciones.push({ ramal, oldId: ramal.id, newId: pfx + n });
  }
  return { asignaciones, usados };
}
