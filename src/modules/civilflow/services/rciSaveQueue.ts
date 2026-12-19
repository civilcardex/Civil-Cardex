import { saveRciDatos } from './projectDataService.ts';
import type { RciState } from '../lib/rci/types.ts';

// La copia del visor se deserializa. Solo adelantar su versión dentro de la misma edición.
const ultima = new Map<string, NonNullable<RciState['revisionLocal']>>();
const colasPorProyecto = new Map<string, Promise<boolean>>();

/** Encola el guardado RCI del proyecto y resuelve con su confirmación (`true`/`false`).
 *  Ej: `encolarSaveRci('uuid-p1', est)` → `true` cuando el servidor lo persistió. */
export function encolarSaveRci(proyectoId: string, estado: RciState): Promise<boolean> {
  const anterior = colasPorProyecto.get(proyectoId) ?? Promise.resolve(true);
  const job = anterior
    .catch(() => false)
    .then(async (): Promise<boolean> => {
      try {
        const rev = estado.revisionLocal;
        const anterior = ultima.get(proyectoId);
        if (rev && anterior?.sesion === rev.sesion) rev.ts = anterior.ts;
        const ok = await saveRciDatos(proyectoId, estado);
        if (ok && rev) ultima.set(proyectoId, { ...rev });
        return ok;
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
