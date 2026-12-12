/**
 * Inyecta material y Ø de ramales rci (Red Contra Incendio) al motor vivo sin recargar el
 * piso: el motor jamás lee storage, así que el cambio de la pestaña se ve en el dibujo.
 * Ej: cambiar el material en Hidráulica RCI → EV_TRAZOS_SAVED → canvas actualizado.
 */
import { useEffect, type MutableRefObject } from 'react';
import PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import { loadFromStorage } from '../../services/storageService.ts';
import { TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { EV_STORAGE, EV_TRAZOS_SAVED, EV_PLAN_LOADED } from '../../utils/fixtureEvents.ts';
import type { DrawingData } from '../../utils/drawingSyncTypes.ts';

export function useMaterialRciInjection(
  engineRef: MutableRefObject<PlanoEngine | null>,
  currentId: number | string | null | undefined,
): void {
  useEffect(() => {
    const inyectar = (): void => {
      const eng = engineRef.current;
      if (!eng) return;
      const pid =
        currentId != null ? String(currentId) : (eng as { _loadedPlanId?: unknown })._loadedPlanId;
      if (pid == null || pid === '' || pid === 'work') return;
      const doc = loadFromStorage<DrawingData | null>(TRAZOS_PREFIX + pid, null);
      if (!doc?.ramales) return;
      // id→ramal de UNA pasada: antes cada trazo del doc hacía `eng.ramales.find` (O(D·R)).
      const porId = new Map<string, (typeof eng.ramales)[number]>();
      for (const r of eng.ramales) if (!porId.has(r.id)) porId.set(r.id, r);
      let cambio = false;
      for (const tr of doc.ramales || []) {
        if (tr.net !== 'rci' || tr.tipo !== 'ramal' || !tr.id) continue;
        const r = porId.get(tr.id);
        if (!r) continue;
        if (tr.material !== undefined && (r.material || '') !== tr.material) {
          r.material = tr.material;
          cambio = true;
        }
        if (tr.diametro !== undefined && (r.diametro || '') !== tr.diametro) {
          r.diametro = tr.diametro;
          cambio = true;
        }
      }
      if (cambio) {
        eng.render();
      }
    };
    inyectar();
    // También al cambiar de piso (EV_PLAN_LOADED) y entre pestañas (EV_STORAGE); solo pinta si difiere.
    window.addEventListener(EV_TRAZOS_SAVED, inyectar);
    window.addEventListener(EV_PLAN_LOADED, inyectar);
    window.addEventListener(EV_STORAGE, inyectar);
    return () => {
      window.removeEventListener(EV_TRAZOS_SAVED, inyectar);
      window.removeEventListener(EV_PLAN_LOADED, inyectar);
      window.removeEventListener(EV_STORAGE, inyectar);
    };
  }, [currentId, engineRef]);
}
