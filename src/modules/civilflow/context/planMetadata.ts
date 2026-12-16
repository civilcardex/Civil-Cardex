import { useCallback, useState } from 'react';
import { saveToStorage, removeFromStorage } from '../services/storageService.ts';
import { unionMetas, upsertMetas, type PlanFallido } from '../services/planMetaUnion.ts';
import { metasDesdePlanes } from '../services/planSelection.ts';
import { PLANS_META_KEY } from '../constants/storage-keys.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
import type { PlanItem } from './PlansContext.tsx';

/** Conciliación de metadatos de planos del proveedor (extraído de PlansContext): la lista
 *  canónica reúne TODO meta conocido (exitosos, fallidos y aún sin PDF) y el guardado —local
 *  y nube— escribe siempre su UNIÓN con los planos vivos, nunca `plans` solo.
 *  Ej: canónicos [1,2,3] + vivos [1,2] + fallido [3] → guarda las 3 metas: el 3 nunca se borra. */

/** Persiste solo las metas (sin el File del PDF) en storage local; lista vacía borra la clave para no resucitar planos viejos al reabrir.
 *  Ej: `persistMeta([])` → la clave de metas desaparece. */
export function persistMeta(plans: (PlanItem | PlanMeta)[]) {
  const meta: PlanMeta[] = metasDesdePlanes(plans);
  if (meta.length === 0) {
    removeFromStorage(PLANS_META_KEY);
  } else {
    saveToStorage(PLANS_META_KEY, meta);
  }
}

/** Unión que se guarda (local + nube): canónicas primero (orden estable), vivos ganan por id
 *  y los fallidos cierran el hueco. Ej: ver arriba → [1,2,3] aunque `plans` solo tenga [1,2]. */
export function metaParaGuardar(
  metaCanonica: PlanMeta[],
  planes: PlanItem[],
  fallidos: PlanFallido[],
): PlanMeta[] {
  return unionMetas(metaCanonica, metasDesdePlanes(planes), fallidos);
}

/** Estado de la lista canónica de metas del proyecto (H-05): TODO meta que se conoce se
 *  registra aquí —exitosos, fallidos y aún sin PDF— y el guardado escribe la unión de esta
 *  lista con los vivos, nunca la lista parcial de `plans` sola. */
export function usePlanMetadata() {
  const [metaCanonica, setMetaCanonica] = useState<PlanMeta[]>([]);
  const registrarMetas = useCallback((ms: PlanMeta[]) => {
    if (ms.length === 0) return;
    setMetaCanonica((prev) => upsertMetas(prev, ms));
  }, []);
  /** Quita UNA meta de la canónica: solo lo hace el borrado explícito (removePlan). */
  const quitarMeta = useCallback((id: number) => {
    setMetaCanonica((prev) => prev.filter((m) => m.id !== id));
  }, []);
  /** Vacía la canónica al cambiar de workspace (resetPlans). */
  const limpiarMetas = useCallback(() => {
    setMetaCanonica([]);
  }, []);
  return { metaCanonica, registrarMetas, quitarMeta, limpiarMetas };
}
