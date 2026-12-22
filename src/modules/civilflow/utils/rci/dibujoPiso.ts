/** Geometría del dibujo RCI (Red Contra Incendio) de un piso, en metros, compartida por el
 *  diseño (piso activo del visor) y el informe (todos los pisos confirmados): una sola
 *  construcción de muros, ramales, rociadores, soportes y longitudes reales. Ej: el soporte
 *  dibujado en R1 entra al motor con su arco real, venga del visor o de la memoria. */
import { factorMPorPx } from '../../lib/PlanoEngine/planoCoords.ts';
import { rociadorFluye } from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import { claseSoporte } from '../../lib/rci/checks/supportSpacing.ts';
import { revisarApoyos } from '../../lib/rci/checks/drawingSupports.ts';
import type { CentroRociador, ColganteDibujo, DibujoPiso } from '../../lib/rci/checks.ts';
import { escalaDeDoc } from '../planScale.ts';
import type { PisoRciFuente } from './extract.ts';

/** Doc de trazos mínimo que la geometría lee (el resto del doc no importa aquí). */
interface DocTrazos {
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
}

/** Metros por píxel del plano (0,5 como escala si el doc local no trae ninguna).
 *  Ej: escala 0,05 → 0,0013 m por píxel. */
export function mPorPxDePlan(planId: string): number {
  return factorMPorPx(escalaDeDoc(planId) ?? 0.5);
}

/** Geometría en metros de un piso para las verificaciones del motor; null sin doc.
 *  `piso` = nombre legible que distingue las filas cuando el informe evalúa varios pisos.
 *  Ej: un colgante dibujado en R1 sale con su arco (m) y el Ø/material digitados. */
export function dibujoDeDoc(
  planId: string,
  doc: unknown,
  mPorPx: number,
  piso?: string,
): DibujoPiso | null {
  if (!doc) return null;
  const d = doc as DocTrazos;
  const conv = (pts: number[][]): number[][] => pts.map(([x, y]) => [x * mPorPx, y * mPorPx]);
  /* Centros REALES de los rociadores (inicio/fin/cuerpo, fluyan o no). Los círculos de radio
     S se trazan sobre estos centros; la verificación de muro mide la perpendicular desde
     cada centro, no desde el ramal. */
  const rocPts: CentroRociador[] = [];
  const colgantes: ColganteDibujo[] = [];
  const ramLen: Record<string, number> = {};
  /* Arco (px → m después) de un vértice a lo largo de la polilínea: la distancia real de
   * recorrido que exige el chequeo (nunca la recta entre dos soportes con un codo en medio). */
  const arcoPx = (pts: number[][], idx: number): number => {
    let s = 0;
    for (let j = 0; j < idx && j + 1 < pts.length; j++)
      s += Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]);
    return s;
  };
  const tipoDe = (v: string): CentroRociador['tipo'] => {
    const base = v.split('#')[0].replace(/NF$/, '');
    if (base === 'rociadorMontante') return 'montante';
    if (base === 'rociador') return 'colgante';
    return 'otro';
  };
  for (const r of d.ramales || []) {
    if (r.net !== 'rci' || r.tipo === 'tributario' || !r.pts) continue;
    const id = r.id || '';
    const añadir = (v: string | undefined, idx: number | undefined): void => {
      if (!v || !/rociador/i.test(v) || idx === undefined || !r.pts![idx]) return;
      const [x, y] = conv([r.pts![idx]])[0];
      rocPts.push({
        x,
        y,
        tipo: tipoDe(v),
        fluye: rociadorFluye(v),
        ramalId: id,
        arco: arcoPx(r.pts!, idx) * mPorPx,
      });
    };
    añadir(r.accesorioInicio, 0);
    añadir(r.accesorioFin, r.pts.length - 1);
    for (const [k, v] of Object.entries(r.accMed || {})) {
      const m = k.match(/^accMed(\d+)$/);
      if (m) añadir(v, +m[1]);
    }
    ramLen[id] = arcoPx(r.pts, r.pts.length - 1) * mPorPx;
    /* Soportes dibujados: posición de arco (m) a lo largo del ramal. Los ids legados se
     * leen como su función equivalente (nunca se pierden piezas existentes). */
    const accesorios = Object.entries(r.accMed || {});
    if (r.accesorioInicio) accesorios.push(['accMed0', r.accesorioInicio]);
    if (r.accesorioFin) accesorios.push(['accMed' + (r.pts.length - 1), r.accesorioFin]);
    for (const [k, v] of accesorios) {
      const tipo = claseSoporte(v);
      if (!tipo) continue;
      const m = k.match(/^accMed(\d+)$/);
      if (!m) continue;
      const idx = +m[1];
      const pt = r.pts[idx];
      if (!pt) continue;
      const [x, y] = conv([pt])[0];
      colgantes.push({
        x,
        y,
        ramalId: id,
        tipo,
        arco: arcoPx(r.pts, idx) * mPorPx,
        dn: r.diametro,
        mat: r.material,
      });
    }
  }
  return {
    piso,
    planId,
    muros: (d.guideLines || []).filter((g) => g.esMuro).map((g) => conv(g.pts || [])),
    ramPts: (d.ramales || [])
      .filter((r) => r.net === 'rci' && r.tipo === 'ramal')
      .map((r) => conv(r.pts || [])),
    rocPts,
    colgantes,
    ramLen,
  };
}

/** Contexto geométrico del informe: un dibujo por piso confirmado y los avisos de apoyos del
 *  PROYECTO entero (montante entre pisos, ramal sin soportes) adjuntos UNA sola vez.
 *  Ej: dos pisos con trazos → 2 dibujos y el aviso de montante colgado del primero. */
export function dibujosDeFuentes(
  fuentes: readonly PisoRciFuente[],
  sismo: boolean,
  losas: boolean,
): DibujoPiso[] {
  const dibujos: DibujoPiso[] = [];
  const escalaDe = new Map(fuentes.map((f) => [f.planId, mPorPxDePlan(f.planId)]));
  for (const f of fuentes) {
    const d = dibujoDeDoc(f.planId, f.doc, escalaDe.get(f.planId)!, f.label);
    if (d) dibujos.push(d);
  }
  const avisos = revisarApoyos(
    fuentes.map((f) => ({
      planId: f.planId,
      label: f.label,
      npt: f.cotaApoyos ?? null,
      mPorPx: escalaDe.get(f.planId)!,
      doc: f.doc,
    })),
    sismo,
    losas,
  );
  if (!avisos.length) return dibujos;
  if (dibujos.length) dibujos[0] = { ...dibujos[0], avisosApoyo: avisos };
  else dibujos.push({ piso: 'Proyecto', muros: [], ramPts: [], avisosApoyo: avisos });
  return dibujos;
}
