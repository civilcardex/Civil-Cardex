/** Formación de las filas T de los CONECTORES trazados a mano: arma la fila (de/a hacia la
 *  derivación, textos de extremo, accesorios y desglose de planta) con la conectividad ya
 *  resuelta. Ej: conector B→C con la derivación en B y sin nudo derivado → fila T C→B. */
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';
import type { Punto, TrazoDib } from './types.ts';
import {
  RE_CODO45,
  RE_CODO90,
  RE_TEE,
  UMBRAL_GIRO,
  anguloEntre,
  contarAcc,
  espDesdeAccMed,
  teesEnVertice,
} from './puras.ts';

export interface ConectorDib {
  t: {
    id: string;
    el: RawElement;
    mat: string;
    dn: string;
    L: number;
    acc: { tipo: string; idx: number }[];
  };
  de: string;
  a: string;
}

/**
 * Fila T de un conector a mano. `textoExtremo(el, esIni)` devuelve el texto definido por el
 * usuario (o el ROC-N) del extremo; `nombreDe(id)` la etiqueta de la fila (T#).
 * @param c - Conector con su conectividad ya resuelta y el trazo del dibujo.
 * @param letraDeriv - Clave de la derivación (para orientar el flujo hacia ella).
 * @param sinDeriv - Piso sin montante: no se orienta.
 * @param textoExtremo - Texto del extremo del trazo.
 * @param nombreDe - Etiqueta de la fila (T1, T2…).
 * @returns Fila de tramo lista para la tabla.
 */
export function filaDeConector(
  c: ConectorDib,
  letraDeriv: string,
  sinDeriv: boolean,
  textoExtremo: (el: RawElement, esIni: boolean) => string,
  nombreDe: () => string,
  codigosEsp?: ReadonlySet<string>,
): TuberiaRow {
  /* Orientación hidráulica: el conector sale en el orden dibujado (ini→fin), pero el tramo
   * debe descargar HACIA la derivación. Si un extremo es la derivación y el otro no, se
   * voltea (y con él los textos ini/fin de sus extremos). */
  const alReves = !sinDeriv && c.de === letraDeriv && c.a !== letraDeriv;
  return {
    nombre: nombreDe(),
    de: alReves ? c.a : c.de,
    a: alReves ? c.de : c.a,
    iniDibujo: textoExtremo(c.t.el, alReves ? false : true),
    finDibujo: textoExtremo(c.t.el, alReves ? true : false),
    mat: c.t.mat,
    dn: c.t.dn || 'auto',
    L: c.t.L,
    c45: contarAcc(c.t.acc, RE_CODO45),
    c90: contarAcc(c.t.acc, RE_CODO90),
    tee: contarAcc(c.t.acc, RE_TEE),
    mar: '',
    comp: '',
    ret: '',
    esp: espDesdeAccMed(c.t.acc, codigosEsp),
    leqOtros: '',
    id: c.t.id,
    desgPlanta: c.t.L,
  };
}

/**
 * Detección GEOMÉTRICA de accesorios del conector en el dibujo (ped. usuario: la columna
 * Tramos debe traer los accesorios del dibujo, no solo las marcas accMed). Complementa a
 * filaDeConector (que cuenta marcas) con la misma doctrina del tronco/resumen RCI:
 *  - Codo 90° interior: vértice con quiebre perpendicular (cos ≤ 0,35) SIN marca codo90 ahí.
 *  - Extremo hacia la derivación: si el flujo gira al entrar al siguiente trazo y no hay
 *    tee marcada en ese vértice — con UN solo trazo en el punto es esquina (codo 90°); con
 *    dos o más y al menos una continuación (tronco/conector) es tee. En nodo terminal de
 *    entrega (solo ramales) no suma: el ramal ya cuenta su tee de entrega. Con continuación
 *    recta no hay fitting en este tramo (el giro lo paga el que dobla).
 * Muta la fila ya armada. Ej: conector horizontal que dobla al norte en su extremo → c90+1.
 */
export function aplicarAccesoriosGeometricosConector(
  fila: TuberiaRow,
  c: ConectorDib,
  trazos: readonly TrazoDib[],
  idsContinuacion: ReadonlySet<string>,
  distDeriv: ReadonlyMap<string, number>,
  tol: number,
  letraDeriv: string,
  sinDeriv: boolean,
): Punto | undefined {
  const pts = c.t.el.pts || [];
  const acc = c.t.acc;
  /* Codo 90° geométrico interior (sin marca en el vértice: la marca ya la contó la fila). */
  let c90Geo = 0;
  for (let v = 1; v < pts.length - 1; v++) {
    if (acc.some((x) => x.idx === v && RE_CODO90.test(x.tipo))) continue;
    const ux = pts[v][0] - pts[v - 1][0],
      uy = pts[v][1] - pts[v - 1][1],
      vx = pts[v + 1][0] - pts[v][0],
      vy = pts[v + 1][1] - pts[v][1];
    const nu = Math.hypot(ux, uy),
      nv = Math.hypot(vx, vy);
    if (nu < 1e-9 || nv < 1e-9) continue;
    if (Math.abs((ux * vx + uy * vy) / (nu * nv)) <= 0.35) c90Geo++;
  }
  if (c90Geo > 0) fila.c90 = (Number(fila.c90) || 0) + c90Geo;
  /* Fitting del extremo de aguas abajo (hacia la derivación): es el de clave MÁS CERCANA a
   * la derivación en el grafo de contactos (la fila aún puede voltearse en la orientación
   * BFS posterior; c.de ↔ pts[0] y c.a ↔ pts[último] según connectorWalk). */
  if (sinDeriv || pts.length < 2) return;
  const dDe = distDeriv.get(c.de) ?? Infinity;
  const dA = distDeriv.get(c.a) ?? Infinity;
  if (!Number.isFinite(dDe) && !Number.isFinite(dA)) return;
  const idxFin = dA < dDe ? pts.length - 1 : 0;
  if ((dA < dDe ? c.a : c.de) === letraDeriv) return;
  const alReves = idxFin === 0;
  const pFin = pts[idxFin];
  const pPrev = alReves ? pts[1] : pts[pts.length - 2];
  const punto = { x: pFin[0], y: pFin[1] };
  if (teesEnVertice(acc, idxFin) > 0) return punto;
  if (!pPrev) return;
  const dirEnt = { x: pFin[0] - pPrev[0], y: pFin[1] - pPrev[1] };
  if (Math.hypot(dirEnt.x, dirEnt.y) < 1e-9) return;
  const salidas: { ang: number; cont: boolean }[] = [];
  for (const t2 of trazos) {
    if (String(t2.el.id) === String(c.t.el.id)) continue;
    const q = t2.el.pts || [];
    if (q.length < 2) continue;
    const cont = idsContinuacion.has(String(t2.el.id));
    if (Math.hypot(q[0][0] - pFin[0], q[0][1] - pFin[1]) <= tol)
      salidas.push({
        ang: anguloEntre(dirEnt.x, dirEnt.y, q[1][0] - q[0][0], q[1][1] - q[0][1]),
        cont,
      });
    if (Math.hypot(q[q.length - 1][0] - pFin[0], q[q.length - 1][1] - pFin[1]) <= tol)
      salidas.push({
        ang: anguloEntre(
          dirEnt.x,
          dirEnt.y,
          q[q.length - 2][0] - q[q.length - 1][0],
          q[q.length - 2][1] - q[q.length - 1][1],
        ),
        cont,
      });
  }
  if (!salidas.length) return;
  if (salidas.some((s) => s.ang <= UMBRAL_GIRO)) {
    if (salidas.length >= 2) fila.teePaso = true;
    return;
  }
  if (salidas.length === 1) {
    if (!acc.some((x) => x.idx === idxFin && RE_CODO90.test(x.tipo)))
      fila.c90 = (Number(fila.c90) || 0) + 1;
  } else if (salidas.some((s) => s.cont)) {
    fila.tee = (Number(fila.tee) || 0) + 1;
    return punto;
  }
}
