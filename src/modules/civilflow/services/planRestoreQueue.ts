import { VISOR_ACTIVE_PLAN_ID_KEY } from '../constants/storage-keys.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';

/** Id de plano que el visor tenía seleccionado la última vez (persistido en localStorage).
 *  Solo es una PREFERENCIA: si ese plano ya no existe en la lista, se ignora. */
export function leerPlanoSeleccionado(): number | null {
  try {
    const raw = localStorage.getItem(VISOR_ACTIVE_PLAN_ID_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Orden estable: primero el plano seleccionado (si sigue existiendo), el resto en el orden
 *  en que llegó la lista. Ej: seleccionado 5 + [1,2,5] → [5,1,2]. */
export function ordenarPorSeleccion<T extends { id: number }>(
  items: T[],
  seleccionado: number | null,
): T[] {
  if (seleccionado === null) return items;
  const primero = items.find((i) => i.id === seleccionado);
  if (!primero) return items;
  return [primero, ...items.filter((i) => i !== primero)];
}

/** Corre `tarea` sobre `items` con concurrencia limitada, SIN reordenar lo que ya salió.
 *  Cada resultado se anexa por la llamada `publicar` en cuanto está listo. */
export async function colaCorta<T, R>(
  items: T[],
  concurrencia: number,
  tarea: (item: T) => Promise<R | null>,
  publicar: (resultado: R) => void,
): Promise<void> {
  if (items.length === 0) return;
  const limite = Math.max(1, Math.min(concurrencia, items.length));
  let siguiente = 0;
  const trabajador = async (): Promise<void> => {
    while (siguiente < items.length) {
      const item = items[siguiente++];
      const resultado = await tarea(item);
      if (resultado) publicar(resultado);
    }
  };
  await Promise.all(Array.from({ length: limite }, trabajador));
}

/** Meta de planos con la selección aplicada, lista para la cola de restauración. */
export function metaOrdenadaParaRestaurar(meta: PlanMeta[]): PlanMeta[] {
  return ordenarPorSeleccion(meta, leerPlanoSeleccionado());
}
