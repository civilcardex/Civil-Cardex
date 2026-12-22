/** Geometría del dibujo del piso contra incendio (RCI) activo que el cálculo necesita: muros,
 *  ramales y rectángulo de fuego leídos del doc de trazos en metros. Ej: al dibujar un muro
 *  nuevo, la verificación de muros vs ramales lo ve en el siguiente render. */
import { useMemo } from 'react';
import { leerDocDePlan } from '../../utils/readPlanDrawing.ts';
import { escalaDeDoc } from '../../utils/planScale.ts';
import { factorMPorPx } from '../../lib/PlanoEngine/planoCoords.ts';
import { puntoEnORectangulo } from '../../lib/shared/geometry.ts';
import { rociadorFluye } from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import type { DibujoPiso } from '../../lib/rci/checks.ts';
import { dibujoDeDoc, mPorPxDePlan } from '../../utils/rci/dibujoPiso.ts';
import type { RciCtx } from './RCIUI.tsx';

/** Lee del doc de trazos, en metros, la geometría del piso activo para las verificaciones y el
 *  rectángulo de fuego. Ej: planIdActivo '5' y tick nuevo → dibujo/rectFuego del plano 5 frescos. */
export function useRciDrawingSync(planIdActivo: string | null, trazosTick: number) {
  /** Geometría del piso activo para las verificaciones de dibujo (misma construcción que la
   *  memoria: dibujoPiso.dibujoDeDoc). Sin piso activo no hay verificación de muros. */
  const dibujo = useMemo<DibujoPiso | null>(
    () =>
      planIdActivo
        ? dibujoDeDoc(planIdActivo, leerDocDePlan(planIdActivo), mPorPxDePlan(planIdActivo))
        : null,
    // ponytail: trazosTick es la dependencia viva — el doc se re-lee de localStorage por tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planIdActivo, trazosTick],
  );
  /** Rectángulo de fuego DEFINIDO (área esRectFuego del piso activo) para la sub Rociadores →
   *  Rectángulo de fuego: polígono/rociadores en m + conteo real de ramales y rociadores
   *  dentro (ray casting). Presente solo si el usuario lo marcó en el dibujo. */
  const rectFuego = useMemo<NonNullable<RciCtx['rectFuego']> | null>(() => {
    if (!planIdActivo) return null;
    const doc = leerDocDePlan(planIdActivo) as unknown as {
      ramales?: Array<{
        id?: string;
        net?: string;
        tipo?: string;
        pts?: number[][];
        accMed?: Record<string, string>;
        accesorioInicio?: string;
        accesorioFin?: string;
      }>;
      areas?: Array<{ esRectFuego?: boolean; net?: string; pts?: number[][]; areaM2?: number }>;
    } | null;
    if (!doc) return null;
    const area = (doc.areas || []).find((a) => a.esRectFuego);
    if (!area || !area.pts || area.pts.length < 3) return null;
    const mPorPx = factorMPorPx(escalaDeDoc(planIdActivo) ?? 0.5);
    const conv = (pts: number[][]): number[][] => pts.map(([x, y]) => [x * mPorPx, y * mPorPx]);
    const ptsM = conv(area.pts);
    const rocPts: number[][] = [];
    const ramalesDentro: string[] = [];
    const ramPtsM: number[][][] = [];
    for (const r of doc.ramales || []) {
      if (r.net !== 'rci' || r.tipo === 'tributario' || !r.pts) continue;
      ramPtsM.push(conv(r.pts));
      /* Solo los rociadores que FLUYEN cuentan como «en operación». El centro dentro O sobre el
       * borde del área se considera cubierto (ray casting + tolerancia en el borde). Se incluyen
       * inicio, fin e intermedios (incluidos los auto-dibujados). */
      let rociadoresDentro = 0;
      const posDe = (pt: number[] | undefined): number[] | null => (pt ? conv([pt])[0] : null);
      const suma = (pt: number[] | null): void => {
        if (!pt) return;
        rocPts.push(pt);
        if (puntoEnORectangulo(pt, ptsM)) rociadoresDentro++;
      };
      suma(rociadorFluye(r.accesorioInicio) ? posDe(r.pts[0]) : null);
      suma(rociadorFluye(r.accesorioFin) ? posDe(r.pts[r.pts.length - 1]) : null);
      const acc = r.accMed || {};
      for (const [k, v] of Object.entries(acc)) {
        if (!rociadorFluye(v)) continue;
        const m = k.match(/^accMed(\d+)$/);
        const idx = m ? +m[1] : -1;
        suma(posDe(r.pts[idx]));
      }
      if (rociadoresDentro > 0 && r.id) ramalesDentro.push(r.id);
    }
    return { ptsM, areaM2: area.areaM2 ?? 0, rocPts, ramalesDentro, ramPtsM };
    // ponytail: trazosTick vive — relectura de localStorage por tick (doc fresco).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planIdActivo, trazosTick]);
  return { dibujo, rectFuego };
}
