import { aplicarEnDocDePlan } from './writePlanDoc.ts';
import type { IPlanoEngineCore } from '../lib/PlanoEngine/PlanoState.ts';
import { bajanteLocalDe, bajanteLocalQueCumple } from './bajanteLocal.ts';
import { loadFromStorage, saveToStorage, saveTrazosToDB } from '../services/storageService.ts';
import { TRAZOS_PREFIX } from '../constants/storage-keys.ts';
import type { StoredBajanteDesp } from './bajanteAssoc/index.ts';

/** Retira el anillo (desplazamientos/ghostData) del enlace exacto en el bajante inferior:
 *  doc del piso y, si está cargado, su copia viva. Solo niveles cuyo Ldesvio es `exactLd`. */
export function retirarAnilloDelEnlace(
  eng: IPlanoEngineCore,
  roles: { lowerPlanId: string; lowerId: string },
  exactLd: string,
): void {
  // El ANILLO del fantasma (desplazamientos/ghostData del bajante destino — el montante
  // fantasma dibujado en el piso inferior) muere con el enlace: sin esto quedaba el
  // fantasma flotando aunque el Ldesvio y el marcador XFG ya no existieran
  // (orig. usuario: al desasociar "solo se borra el Ldesvio").
  const sinAnillo = (b: Record<string, unknown>): boolean => {
    const desp = b.desplazamientos as Record<string, { Ldesvio?: string }> | undefined;
    if (!desp) return false;
    let toco = false;
    for (const lvl of Object.keys(desp)) {
      if (desp[lvl]?.Ldesvio === exactLd) {
        delete desp[lvl];
        if (b.ghostData) delete (b.ghostData as Record<string, unknown>)[lvl];
        toco = true;
      }
    }
    return toco;
  };
  try {
    aplicarEnDocDePlan(eng, roles.lowerPlanId, (doc) => {
      const bAnillo = (doc.bajantes || []).find(
        (x) => (x as { id?: string }).id === roles.lowerId,
      ) as Record<string, unknown> | undefined;
      // El helper persiste (estado vivo si el piso está abierto, storage si está cerrado).
      if (bAnillo) sinAnillo(bAnillo);
    });
  } catch {
    /* best-effort */
  }
  const vivoAnillo = bajanteLocalDe(eng, roles.lowerId) as
    (Record<string, unknown> & { id: string }) | undefined;
  if (vivoAnillo && sinAnillo(vivoAnillo)) {
    eng.updateElementById(vivoAnillo.id, {
      desplazamientos: vivoAnillo.desplazamientos,
      ghostData: vivoAnillo.ghostData,
    });
  }
}

/** Limpia los desplazamientos/anillos que referencian los LD_ de ESTE enlace en los pisos
 *  del anillo decidido:exacto por id en storage, vivo o barrido legacy sin id exacto. */
export function limpiarDesplazamientosDelAnillo(
  eng: IPlanoEngineCore,
  loadedPlanId: string,
  exactLd: string | null,
  decision: {
    anillo: { planIds: string[]; ldIds: string[]; bajanteIdsVivos: string[] };
  },
): void {
  // Anillo (desplazamientos) que referencia el LD exacto — en el bajante inferior (nuevo) o
  // en el superior (legado): buscar por id exacto, nunca por familia de ids.
  const limpiarDespExacto = (planId: string) => {
    if (!exactLd) return;
    aplicarEnDocDePlan(eng, planId, (doc) => {
      for (const raw of doc.bajantes || []) {
        const b = raw as StoredBajanteDesp & { id?: string };
        if (!b.desplazamientos) continue;
        const desp = { ...b.desplazamientos };
        const gd = b.ghostData ? { ...b.ghostData } : undefined;
        for (const lvl of Object.keys(desp)) {
          if (desp[lvl]?.Ldesvio === exactLd) {
            delete desp[lvl];
            if (gd) delete gd[lvl];
          }
        }
        b.desplazamientos = desp;
        if (gd) b.ghostData = gd;
      }
    });
  };
  const ringPlans = decision.anillo.planIds;
  const ringIds = new Set(decision.anillo.ldIds);
  for (const pid of ringPlans) {
    if (loadedPlanId === pid) {
      const ids = decision.anillo.bajanteIdsVivos;
      const bajL = bajanteLocalQueCumple(eng, (b) => ids.includes(b.id));
      if (!bajL) continue;
      const desp = { ...(bajL.desplazamientos || {}) };
      for (const lvl of Object.keys(desp)) {
        const ldRef = desp[lvl]?.Ldesvio;
        if (ldRef && ringIds.has(ldRef)) {
          delete desp[lvl];
        }
      }
      const gd = bajL.ghostData ? { ...bajL.ghostData } : undefined;
      if (gd) {
        for (const lvl of Object.keys(gd)) {
          if (!desp[lvl]) delete gd[lvl];
        }
      }
      eng.updateElementById(bajL.id, {
        desplazamientos: desp,
        ...(gd ? { ghostData: gd } : {}),
      });
    } else {
      if (!exactLd) {
        // Legacy sin id exacto: barrido amplio solo como último recurso (comportamiento previo).
        const raw = loadFromStorage<{ bajantes?: StoredBajanteDesp[] } | null>(
          TRAZOS_PREFIX + pid,
          null,
        );
        if (raw?.bajantes) {
          let changed = false;
          for (const b of raw.bajantes) {
            if (!b.desplazamientos) continue;
            const desp = { ...b.desplazamientos };
            const gd = b.ghostData ? { ...b.ghostData } : undefined;
            for (const lvl of Object.keys(desp)) {
              if (desp[lvl]?.Ldesvio && ringIds.has(desp[lvl]!.Ldesvio!)) {
                delete desp[lvl];
                if (gd) delete gd[lvl];
                changed = true;
              }
            }
            b.desplazamientos = desp;
            if (gd) b.ghostData = gd;
          }
          if (changed) {
            (raw as { ts?: number }).ts = Date.now();
            saveToStorage(TRAZOS_PREFIX + pid, raw);
            saveTrazosToDB(pid, raw);
          }
        }
      } else {
        limpiarDespExacto(pid);
      }
    }
  }
}
