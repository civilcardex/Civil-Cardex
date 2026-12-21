// Rasterized images of the confirmed plans used by the isometric view: loads each
// plan once, keeps the previous canvas when it already exists and never leaves the
// overlay spinning (a plan that throws releases the screen too). Extracted from
// IsometryGeneral (stage A09) with no behavior change.
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { devError } from '../../../../../utils/devError.ts';
import { loadPlanImage } from './geometry';
import type { PlanItem } from '../../../context/PlansContext.tsx';

export type PlanImages = Map<number, { img: HTMLCanvasElement; w: number; h: number }>;

/** Carga en segundo plano las imágenes de los planos confirmados; al terminar (o fallar)
 *  avisa con setRenderTick y apaga setIsoLoading. Los setters de useState son estables,
 *  así que el efecto sigue corriendo solo cuando cambia confirmedPlanos.
 *  Ej: dos planos confirmados -> se rasterizan una vez y se reusan entre renders. */
export function usePlanImages(
  confirmedPlanos: PlanItem[],
  planImagesRef: MutableRefObject<PlanImages>,
  setRenderTick: Dispatch<SetStateAction<number>>,
  setIsoLoading: Dispatch<SetStateAction<boolean>>,
): void {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const newImages: PlanImages = new Map();
      try {
        for (const plan of confirmedPlanos) {
          if (cancelled) break;
          const existing = planImagesRef.current.get(plan.id);
          if (existing) {
            newImages.set(plan.id, existing);
            continue;
          }
          const result = await loadPlanImage(plan);
          if (result && !cancelled) {
            newImages.set(plan.id, result);
          }
        }
      } catch (e) {
        devError('[ISO] rasterización de planos:', e);
      } finally {
        // El overlay NUNCA debe quedar en spinner: un plan que lanza al rasterizar libera
        // la pantalla igual (con los planos que sí llegaron).
        if (!cancelled) {
          planImagesRef.current = newImages;
          setRenderTick((n) => n + 1);
          setIsoLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [confirmedPlanos, planImagesRef, setRenderTick, setIsoLoading]);
}
