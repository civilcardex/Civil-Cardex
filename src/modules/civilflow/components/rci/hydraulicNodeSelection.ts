import type { Red } from '../../lib/rci/types.ts';

/** Identifica el nudo seleccionado de la red activa para consultar su cálculo: la raíz guardada
 *  en la propia red, o 'D' si la red no trae. Ej: red de la planta nueva con raiz 'B' → 'B';
 *  sin raiz guardada → 'D' (el detalle consulta esa planta, no la anterior). */
export function nodoSeleccionadoDeRed(red: Red | undefined): string {
  return String(red?.raiz || '').trim() || 'D';
}

/** Nudos disponibles de la red para el select de derivación: conexiones de ramales + extremos
 *  de tramos + la raíz, que va al final. Ej: con raiz 'C' → ['A','B','C']. */
export function nudosDeRed(red: Red | undefined, raiz: string): string[] {
  const s = new Set<string>();
  for (const r of red?.ramales || []) {
    const c = String(r.con || '').trim();
    if (c) s.add(c);
  }
  for (const t of red?.tramos || []) {
    const de = String(t.de || '').trim();
    const a = String(t.a || '').trim();
    if (de) s.add(de);
    if (a) s.add(a);
  }
  return [...s]
    .filter(Boolean)
    .sort(
      (x, y) =>
        (x === raiz ? 1 : 0) - (y === raiz ? 1 : 0) || x.localeCompare(y, 'es', { numeric: true }),
    );
}
