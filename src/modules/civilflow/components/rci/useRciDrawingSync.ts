/** Geometría del dibujo del piso contra incendio (RCI) activo que el cálculo necesita: muros,
 *  ramales y rectángulo de fuego leídos del doc de trazos en metros. Ej: al dibujar un muro
 *  nuevo, la verificación de muros vs ramales lo ve en el siguiente render. */
import { useMemo } from 'react';
import { leerDocDePlan } from '../../utils/readPlanDrawing.ts';
import { escalaDeDoc } from '../../utils/planScale.ts';
import { factorMPorPx } from '../../lib/PlanoEngine/planoCoords.ts';
import { puntoEnORectangulo } from '../../lib/shared/geometry.ts';
import { rociadorFluye } from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import type { CentroRociador, ColganteDibujo, DibujoPiso } from '../../lib/rci/checks.ts';
import type { RciCtx } from './RCIUI.tsx';

/** Lee del doc de trazos, en metros, la geometría del piso activo para las verificaciones y el
 *  rectángulo de fuego. Ej: planIdActivo '5' y tick nuevo → dibujo/rectFuego del plano 5 frescos. */
export function useRciDrawingSync(planIdActivo: string | null, trazosTick: number) {
  /** Geometría del piso activo para las verificaciones de dibujo (muros vs ramales, ped.
   *  usuario): guías marcadas esMuro + ramales rci (Red Contra Incendio) del doc de trazos, convertidos px→m con la
   *  escala del doc. Sin piso activo no hay verificación de muros. */
  const dibujo = useMemo<DibujoPiso | null>(() => {
    if (!planIdActivo) return null;
    const doc = leerDocDePlan(planIdActivo) as unknown as {
      ramales?: Array<{
        id?: string;
        net?: string;
        tipo?: string;
        pts?: number[][];
        diametro?: string;
        material?: string;
        accesorioInicio?: string;
        accesorioFin?: string;
        accMed?: Record<string, string>;
      }>;
      guideLines?: Array<{ esMuro?: boolean; pts?: number[][] }>;
    } | null;
    if (!doc) return null;
    const mPorPx = factorMPorPx(escalaDeDoc(planIdActivo) ?? 0.5);
    const conv = (pts: number[][]): number[][] => pts.map(([x, y]) => [x * mPorPx, y * mPorPx]);
    /* Centros REALES de los rociadores (inicio/fin/cuerpo, fluyan o no). Los círculos de radio
       S se trazan sobre estos centros; la verificación de muro mide la perpendicular desde
       cada centro, no desde el ramal. */
    const rocPts: CentroRociador[] = [];
    const colgantes: ColganteDibujo[] = [];
    const tipoDe = (v: string): CentroRociador['tipo'] => {
      const base = v.split('#')[0].replace(/NF$/, '');
      if (base === 'rociadorMontante') return 'montante';
      if (base === 'rociador') return 'colgante';
      return 'otro';
    };
    for (const r of doc.ramales || []) {
      if (r.net !== 'rci' || r.tipo === 'tributario' || !r.pts) continue;
      const id = r.id || '';
      const añadir = (v: string | undefined, pt: number[] | undefined): void => {
        if (!v || !/rociador/i.test(v) || !pt) return;
        const [x, y] = conv([pt])[0];
        rocPts.push({ x, y, tipo: tipoDe(v), fluye: rociadorFluye(v), ramalId: id });
      };
      añadir(r.accesorioInicio, r.pts[0]);
      añadir(r.accesorioFin, r.pts[r.pts.length - 1]);
      for (const [k, v] of Object.entries(r.accMed || {})) {
        const m = k.match(/^accMed(\d+)$/);
        if (m) añadir(v, r.pts[+m[1]]);
      }
      /* Colgantes soporte dibujados (transversal/longitudinal): posición de arco (m) del
       * vértice a lo largo del ramal para medir la separación entre ellos. */
      for (const [k, v] of Object.entries(r.accMed || {})) {
        const tipo =
          v === 'colganteTransversal'
            ? 'transversal'
            : v === 'colganteLongitudinal'
              ? 'longitudinal'
              : null;
        if (!tipo) continue;
        const m = k.match(/^accMed(\d+)$/);
        if (!m) continue;
        const idx = +m[1];
        const pt = r.pts[idx];
        if (!pt) continue;
        let arco = 0;
        for (let j = 0; j < idx; j++)
          arco += Math.hypot(r.pts[j + 1][0] - r.pts[j][0], r.pts[j + 1][1] - r.pts[j][1]);
        const [x, y] = conv([pt])[0];
        colgantes.push({
          x,
          y,
          ramalId: id,
          tipo,
          arco: arco * mPorPx,
          dn: r.diametro,
          mat: r.material,
        });
      }
    }
    return {
      planId: planIdActivo,
      muros: (doc.guideLines || []).filter((g) => g.esMuro).map((g) => conv(g.pts || [])),
      ramPts: (doc.ramales || [])
        .filter((r) => r.net === 'rci' && r.tipo === 'ramal')
        .map((r) => conv(r.pts || [])),
      rocPts,
      colgantes,
    };
    // ponytail: trazosTick es la dependencia viva — el doc se re-lee de localStorage por tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planIdActivo, trazosTick]);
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
