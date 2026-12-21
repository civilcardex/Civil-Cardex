import type { CrossFloorGhost } from '../lib/shared/crossFloorGhostTypes.ts';
import { loadFromStorage } from '../services/storage/localStorage.ts';
import { TRAZOS_PREFIX } from '../constants/storage-keys.ts';

interface LocalGhostDrawingData {
  ts?: number;
  crossFloorGhosts?: CrossFloorGhost[];
  [key: string]: unknown;
}

/** Completa dirección/diámetro del bajante padre en los fantasmas XFG (fantasma entrepisos) al cargar un piso: los copia del doc del piso origen para que la etiqueta siempre muestre información al día. */
export function enrichCrossFloorGhosts(ghosts: CrossFloorGhost[]): CrossFloorGhost[] {
  if (!ghosts.length) return ghosts;
  const cache: Record<string, LocalGhostDrawingData> = {};
  const loadPlan = (planId: string): LocalGhostDrawingData => {
    if (cache[planId]) return cache[planId];
    const raw = loadFromStorage<LocalGhostDrawingData>(
      TRAZOS_PREFIX + planId,
      {} as LocalGhostDrawingData,
    );
    cache[planId] = raw;
    return raw;
  };
  let changed = false;
  const out: CrossFloorGhost[] = [];
  for (const g of ghosts) {
    let next: CrossFloorGhost = g;
    const needsDir = !g.parentDireccion && (g.sourcePlanId || '').length > 0;
    const needsDiam = !g.dNominal && (g.sourcePlanId || '').length > 0;
    if (needsDir || needsDiam) {
      const data = loadPlan(g.sourcePlanId) as LocalGhostDrawingData & {
        bajantes?: { id?: string; direccion?: string; dNominal?: string }[];
      };
      const b = (data.bajantes || []).find((bb) => bb.id === g.sourceBajanteId);
      if (b) {
        const patch: Partial<CrossFloorGhost> = {};
        if (needsDir && (b.direccion === 'sube' || b.direccion === 'baja')) {
          patch.parentDireccion = b.direccion;
        }
        if (needsDiam && typeof b.dNominal === 'string') {
          patch.dNominal = b.dNominal;
        }
        if (Object.keys(patch).length) {
          next = { ...g, ...patch };
          changed = true;
        }
      }
    }
    out.push(next);
  }
  return changed ? out : ghosts;
}
