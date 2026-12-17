import { saveRciDatos } from './projectDataService.ts';
import type { RciState } from '../lib/rci/types.ts';

/** Cola serial de guardados RCI (Red Contra Incendio) por proyecto: cada guardado espera
 *  a que termine el anterior del MISMO proyecto, así una respuesta tardía jamás pisa un
 *  estado más nuevo que ya llegó (H-5, último en llegar no gana si es viejo). La
 *  última escritura entre usuarios sigue ganando en el servidor (LWW). Ej: dos ediciones
 *  rápidas de RCI se mandan en orden a la BD (Base de Datos) aunque la red responda
 *  desordenado. @returns `true` solo si ese guardado confirmó en el servidor. */
const colasPorProyecto = new Map<string, Promise<boolean>>();

/** Encola el guardado RCI del proyecto y resuelve con su confirmación (`true`/`false`).
 *  Ej: `encolarSaveRci('uuid-p1', est)` → `true` cuando el servidor lo persistió. */
export function encolarSaveRci(proyectoId: string, estado: RciState): Promise<boolean> {
  const anterior = colasPorProyecto.get(proyectoId) ?? Promise.resolve(true);
  const job = anterior
    .catch(() => false)
    .then(async (): Promise<boolean> => {
      try {
        return await saveRciDatos(proyectoId, estado);
      } catch {
        return false;
      }
    });
  colasPorProyecto.set(proyectoId, job);
  void job.finally(() => {
    if (colasPorProyecto.get(proyectoId) === job) colasPorProyecto.delete(proyectoId);
  });
  return job;
}
