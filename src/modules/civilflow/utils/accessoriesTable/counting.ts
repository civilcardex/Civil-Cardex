import {
  ACC_MED_CODOS,
  CODO_90_IDS,
  HYDRO_TEE_IDS,
  type HidroEntry,
} from '../sanFittingsCatalog.ts';
import { fmtPulg } from '../formatUtils.ts';
import { distToSegment, proyectarEnSegmento } from '../../lib/shared/geometry.ts';
import type { RamalDibujo, TribDibujo } from './collection';
import type { Tramo } from '../../context/tramosReducer';
import { contarTramo, pulgDeTramo } from './tramoAccessoryCounts.ts';
import { rciAutoPulgById, type RciAutoContexto } from './rciAutoDiameters.ts';

/** Añade un accesorio al total de un diámetro. */
export type AddAcc = (diam: string, accId: string, count: number) => void;

/**
 * Conteo de accesorios por diámetro: codons de mitad de ramal, uniones sanÑvent, yees y
 * accesorios de extremo. Devuelve el total y las dos funciones que usa el bloque de bushing.
 */
export function contarAccesorios(
  net: 'san' | 'll' | 'af' | 'ac' | 'gas' | 'rci',
  catalog: { id: string; nombre: string }[],
  summaryCatalog: { id: string; nombre: string }[],
  drawingRamales: RamalDibujo[],
  tribDrawing: TribDibujo[],
  yeeDiams: Record<string, { simple: string[]; doble: string[] }>,
  ventCodoCombos: Record<string, string[]>,
  hidroData: Record<string, HidroEntry>,
  tramos: Tramo[],
  rciCtx?: RciAutoContexto,
): {
  totals: Record<string, Record<string, number>>;
  pulgById: Record<string, number>;
  accMedCodoCounts: Record<string, Record<string, number>>;
  accMed45Counts: Record<string, Record<string, number>>;
  addAcc: AddAcc;
  countAccMedCodos: (r: { id: string; planId: string; accMed?: Record<string, string> }) => void;
} {
  const totals: Record<string, Record<string, number>> = {};
  // El codo sube/baja es el MISMO codo 90° — la distinción solo dice cómo se instala (apunta
  // hacia arriba o hacia abajo), no cambia la pieza. En AF/AC/LL todo codo de 90° (rc/rm/rl y
  // sube/baja, a mitad de ramal o en un extremo) se resume en la columna "Codo medio 90°"; en
  // san se generaliza a "Codo 90°".
  const codoTarget = (id: string): string => {
    if (net !== 'san' && CODO_90_IDS.has(id)) return 'codoMedio90';
    if (id === 'codo90rmSube' || id === 'codo90rmBaja') return 'codo90rm';
    // Gas: sube/baja suman en su tipo base (estándar o radio largo) — misma pieza, otra
    // orientación de instalación.
    if (id === 'codos_90_std_sube' || id === 'codos_90_std_baja') return 'codos_90_std';
    if (id === 'codos_90_rl_sube' || id === 'codos_90_rl_baja') return 'codos_90_rl';
    return id;
  };
  const addAcc = (diam: string, accId: string, count: number) => {
    const targetId = codoTarget(accId);
    // ponytail: skip ids not in the summary catalog (e.g. sifón) — avoid NaN on undefined column
    if (!summaryCatalog.some((a) => a.id === targetId)) return;
    if (!totals[diam]) {
      totals[diam] = {};
      for (const a of summaryCatalog) totals[diam][a.id] = 0;
    }
    totals[diam][targetId] += count;
  };

  // Codons de mitad de ramal (accMed) por tramo — se cuentan desde los marcadores del dibujo en
  // la columna "Codo medio 90°" (abajo) y esa misma porción se resta de lo que calcHydroAccessories
  // arrastró a hidroData con el id de catálogo del codo elegido, para no contarla dos veces. El
  // codo de 45° (codo45rc) va en su propia fila de catálogo, con el mismo patrón de dedupe.
  /* Ramales del dibujo por `id-planId`: para la regla «Ø del punto» (vértices accMed de un
     ramal que cambia de diámetro). Ej: 'RAF2-7' → su RamalDibujo con accMed y pts. */
  const ramalPorClave = new Map(
    [...drawingRamales, ...tribDrawing].map((r) => [`${r.id}-${r.planId}`, r]),
  );
  const accMedCodoCounts: Record<string, Record<string, number>> = {};
  const accMed45Counts: Record<string, Record<string, number>> = {};
  const countAccMedCodos = (r: { id: string; planId: string; accMed?: Record<string, string> }) => {
    if (!r.accMed) return;
    const key = String(r.id) + '-' + String(r.planId);
    const m = (accMedCodoCounts[key] = accMedCodoCounts[key] || {});
    const m45 = (accMed45Counts[key] = accMed45Counts[key] || {});
    for (const accId of Object.values(r.accMed)) {
      if (ACC_MED_CODOS.has(accId)) m[accId] = (m[accId] || 0) + 1;
      else if (accId === 'codo45rc') m45['codo45rc'] = (m45['codo45rc'] || 0) + 1;
    }
  };
  for (const r of drawingRamales) countAccMedCodos(r);
  for (const r of tribDrawing) countAccMedCodos(r);

  // Mapa id→pulgadas de los tramos, para respaldar el diámetro de ramales del dibujo cuyo
  // string `diametro` venga vacío (AF/AC guardan el número en diamDisPulg/diamPulg).
  const pulgById: Record<string, number> = {};
  for (const t of tramos) {
    if (t.esBajante) continue;
    const p = pulgDeTramo(t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg);
    pulgById[t.id] = p;
    pulgById[`${t.id}-${t.planId}`] = p;
  }
  if (net === 'rci') {
    for (const [k, p] of Object.entries(rciAutoPulgById(rciCtx))) {
      if (!pulgById[k]) pulgById[k] = p;
    }
  }

  // Extremos con aparato por tramo (del dibujo): el símbolo de aparato (inodoro, lavamanos...)
  // representa la conexión física — cada uno lleva un codo 90 del diámetro del extremo. Los
  // accesorios del extremo viajan junto al aparato para el dedupe (sifón ya produce un 90).
  const extremoSan = new Map<
    string,
    { apIni?: string; apFin?: string; accIni?: string; accFin?: string }
  >();
  for (const r of [...drawingRamales, ...tribDrawing]) {
    extremoSan.set(`${r.id}-${r.planId}`, {
      apIni: r.aparatoInicio || undefined,
      apFin: r.aparatoFin || undefined,
      accIni: r.accesorioInicio || undefined,
      accFin: r.accesorioFin || undefined,
    });
  }

  tramos.forEach((t) =>
    contarTramo(t, {
      net,
      catalog,
      hidroData,
      yeeDiams,
      ventCodoCombos,
      ramalPorClave,
      accMedCodoCounts,
      accMed45Counts,
      extremoSan,
      addAcc,
    }),
  );

  /* Tees geométricas RCI (ped. usuario 2026-12-13): el resumen por diámetro solo contaba las
   * tees con MARCADOR dibujado (accMed/extremo vía hidroData); las intersecciones entre ramales
   * sin glifo de tee no aparecían. Aquí se cuentan por geometría — 1 por intersección física,
   * al diámetro del ramal entrante — excluyendo los puntos que ya tienen marcador (esos ya
   * entraron por la ruta de marcadores de contarTramo y no se duplican). */
  if (net === 'rci') {
    type Pt = { x: number; y: number };
    const TOL_TEE = 4;
    const ptsDe = (r: RamalDibujo | TribDibujo): Pt[] => (r.pts || []).map(([x, y]) => ({ x, y }));
    const diamDe = (r: RamalDibujo | TribDibujo): string =>
      fmtPulg(pulgDeTramo(r.diametro, pulgById[`${r.id}-${r.planId}`] || pulgById[r.id]));
    const masCercano = (p: Pt, pts: Pt[]): { frac: number; dist: number } => {
      let mejor = { frac: 0, dist: Infinity };
      let acum = 0;
      let total = 0;
      for (let i = 0; i < pts.length - 1; i++)
        total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i],
          b = pts[i + 1];
        const d = distToSegment([p.x, p.y], [a.x, a.y], [b.x, b.y]);
        if (d < mejor.dist) {
          const pr = proyectarEnSegmento([p.x, p.y], [a.x, a.y], [b.x, b.y]);
          const seg = Math.hypot(b.x - a.x, b.y - a.y);
          mejor = { frac: total > 0 ? (acum + (pr?.t ?? 0) * seg) / total : 0, dist: d };
        }
        acum += Math.hypot(b.x - a.x, b.y - a.y);
      }
      return mejor;
    };
    const piezas = [...drawingRamales, ...tribDrawing].filter((r) => ptsDe(r).length > 1);
    const esMarkerTee = (v?: string): boolean => !!v && HYDRO_TEE_IDS.has(v);
    type PuntoPlan = { planId: string; p: Pt };
    const puntosMarcador: PuntoPlan[] = [];
    for (const r of piezas) {
      const pts = ptsDe(r);
      if (esMarkerTee(r.accesorioInicio)) puntosMarcador.push({ planId: r.planId, p: pts[0] });
      if (esMarkerTee(r.accesorioFin))
        puntosMarcador.push({ planId: r.planId, p: pts[pts.length - 1] });
      if (r.accMed)
        for (const [k, val] of Object.entries(r.accMed)) {
          if (!esMarkerTee(val)) continue;
          const m = /^accMed(\d+)$/.exec(k);
          const idx = m ? Number(m[1]) : -1;
          if (idx >= 0 && idx < pts.length) puntosMarcador.push({ planId: r.planId, p: pts[idx] });
        }
    }
    const cubiertosGeom: PuntoPlan[] = [];
    const cerca = (lista: PuntoPlan[], planId: string, p: Pt): boolean =>
      lista.some((m) => m.planId === planId && Math.hypot(m.p.x - p.x, m.p.y - p.y) <= TOL_TEE);
    const salientesEn = (p: Pt, delPlan: (RamalDibujo | TribDibujo)[]): number => {
      let n = 0;
      for (const r of delPlan) {
        const pts = ptsDe(r);
        for (const e of [pts[0], pts[pts.length - 1]])
          if (Math.hypot(p.x - e.x, p.y - e.y) <= TOL_TEE) n++;
        for (let v = 1; v < pts.length - 1; v++)
          if (Math.hypot(p.x - pts[v].x, p.y - pts[v].y) <= TOL_TEE) n += 2;
      }
      return n;
    };
    const registrar = (planId: string, p: Pt, origen: RamalDibujo | TribDibujo): void => {
      if (cerca(puntosMarcador, planId, p) || cerca(cubiertosGeom, planId, p)) return;
      addAcc(diamDe(origen), 'teeDirecto', 1);
      cubiertosGeom.push({ planId, p });
    };
    const porPlan = new Map<string, (RamalDibujo | TribDibujo)[]>();
    for (const r of piezas) {
      const arr = porPlan.get(r.planId) || [];
      arr.push(r);
      porPlan.set(r.planId, arr);
    }
    for (const [planId, delPlan] of porPlan) {
      for (let i = 0; i < delPlan.length; i++) {
        for (let j = i + 1; j < delPlan.length; j++) {
          const A = delPlan[i],
            B = delPlan[j];
          const ptsA = ptsDe(A),
            ptsB = ptsDe(B);
          for (const [entrante, _host, ptsHost] of [
            [A, B, ptsB],
            [B, A, ptsA],
          ] as const) {
            const ptsEnt = ptsDe(entrante);
            for (const p of [ptsEnt[0], ptsEnt[ptsEnt.length - 1]]) {
              const mc = masCercano(p, ptsHost);
              if (mc.dist > TOL_TEE) continue;
              const enExtremo = mc.frac <= 0.001 || mc.frac >= 0.999;
              if (enExtremo && salientesEn(p, delPlan) < 3) continue;
              registrar(planId, p, entrante);
            }
          }
          /* Cruces interiores SIN punta apoyada no cuentan: según el dibujo no son unión
           * (el trazo que solo cruza en planta no lleva tee; la unión dibujada es la T). */
        }
      }
    }
    /* Codos 90° geométricos (ped. usuario): quiebres en vértice interior del trazado y esquinas
     * punta↔punta perpendiculares entre ramales. En rci esta es la ÚNICA vía que los cuenta
     * (las rutas de marcadores/hidroData se omiten arriba): el conteo sigue el dibujo actual,
     * sin estampados viejos de uniones que hoy son tee. Los puntos ya contados como tee
     * geométrica, o ocupados por una tee marcada, son derivación, no esquina, y se excluyen. */
    const cubiertosCodo: PuntoPlan[] = [];
    const registrarCodo = (planId: string, p: Pt, origen: RamalDibujo | TribDibujo): void => {
      if (
        cerca(puntosMarcador, planId, p) ||
        cerca(cubiertosGeom, planId, p) ||
        cerca(cubiertosCodo, planId, p)
      )
        return;
      addAcc(diamDe(origen), 'codo90rm', 1);
      cubiertosCodo.push({ planId, p });
    };
    const esAngulo90 = (ux: number, uy: number, vx: number, vy: number): boolean => {
      const nu = Math.hypot(ux, uy),
        nv = Math.hypot(vx, vy);
      if (nu <= TOL_TEE || nv <= TOL_TEE) return false;
      return Math.abs((ux * vx + uy * vy) / (nu * nv)) <= 0.35;
    };
    for (const r of piezas) {
      const pts = ptsDe(r);
      for (let v = 1; v < pts.length - 1; v++) {
        const ux = pts[v].x - pts[v - 1].x,
          uy = pts[v].y - pts[v - 1].y,
          vx = pts[v + 1].x - pts[v].x,
          vy = pts[v + 1].y - pts[v].y;
        if (esAngulo90(ux, uy, vx, vy)) registrarCodo(r.planId, pts[v], r);
      }
    }
    for (const [planId, delPlan] of porPlan) {
      for (let i = 0; i < delPlan.length; i++) {
        for (let j = i + 1; j < delPlan.length; j++) {
          const A = delPlan[i],
            B = delPlan[j];
          const ptsA = ptsDe(A),
            ptsB = ptsDe(B);
          const extremosA = [
            { e: ptsA[0], dir: { x: ptsA[1].x - ptsA[0].x, y: ptsA[1].y - ptsA[0].y } },
            {
              e: ptsA[ptsA.length - 1],
              dir: {
                x: ptsA[ptsA.length - 2].x - ptsA[ptsA.length - 1].x,
                y: ptsA[ptsA.length - 2].y - ptsA[ptsA.length - 1].y,
              },
            },
          ];
          const extremosB = [
            { e: ptsB[0], dir: { x: ptsB[1].x - ptsB[0].x, y: ptsB[1].y - ptsB[0].y } },
            {
              e: ptsB[ptsB.length - 1],
              dir: {
                x: ptsB[ptsB.length - 2].x - ptsB[ptsB.length - 1].x,
                y: ptsB[ptsB.length - 2].y - ptsB[ptsB.length - 1].y,
              },
            },
          ];
          for (const ea of extremosA)
            for (const eb of extremosB) {
              if (Math.hypot(ea.e.x - eb.e.x, ea.e.y - eb.e.y) > TOL_TEE) continue;
              if (esAngulo90(ea.dir.x, ea.dir.y, eb.dir.x, eb.dir.y))
                registrarCodo(planId, ea.e, A);
            }
        }
      }
    }
  }

  // 14. Bajante — ramal accessories (any net, not only sanitary)
  // simple (codo 90° del bajante + Y simple) / double (2×codo45 + Y doble) + bushing per spec
  return { totals, pulgById, accMedCodoCounts, accMed45Counts, addAcc, countAccMedCodos };
}
