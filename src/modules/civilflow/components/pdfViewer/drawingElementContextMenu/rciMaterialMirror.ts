/** Espejo del estado vivo RCI (Red Contra Incendio): escribe el material del piso en la
 *  copia local y en la BD confirmando AMBAS escrituras. Ej: cambiar RAF1 a CPVC deja el
 *  desplegable de la pestaña RCI y la copia guardada con el mismo material. */
import {
  getActiveProyectoId,
  loadFromStorage,
  saveToStorage,
} from '../../../services/storageService.ts';
import { encolarSaveRci } from '../../../services/rciSaveQueue.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../../constants/storage-keys.ts';
import { emitRciVivoSaved } from '../../../utils/fixtureEvents.ts';
import { rciEstadoMatApplies } from './floorMaterialUpdate.ts';
import type { RciState } from '../../../lib/rci/types.ts';

/** Escribe `material` en la red del plano dentro del espejo vivo y la encola a la BD.
 *  Devuelve null si local y servidor quedaron confirmados; si algo falla, el aviso
 *  legible del motivo (H-01) y la copia local conserva la edición. Sin espejo para el
 *  plano no hay nada que escribir (null). Ej: servidor caído → aviso, sin dato perdido. */
export async function guardarMaterialPisoRci(
  planId: string,
  material: string,
): Promise<string | null> {
  const clave = String(planId);
  const est = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
  if (!est?.redes || !rciEstadoMatApplies(est.redes, clave)) return null;
  est.redes[clave].mat = material;
  if (!saveToStorage(RCI_ESTADO_VIVO_KEY, est)) {
    return 'No se pudo escribir la copia local del estado RCI (¿almacenamiento lleno?). La edición no quedó guardada.';
  }
  emitRciVivoSaved();
  const proyectoId = getActiveProyectoId();
  if (!proyectoId) return 'Sin proyecto activo: la edición RCI quedó solo en esta pestaña.';
  if (!(await encolarSaveRci(proyectoId, est))) {
    return 'El servidor no confirmó el guardado RCI. Reintente desde la pestaña RCI; la copia local se conserva.';
  }
  return null;
}
