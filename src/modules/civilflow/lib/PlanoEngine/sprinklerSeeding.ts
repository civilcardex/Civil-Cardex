import type { IPlanoEngineCore } from './PlanoState.ts';
import { cmToPlanePx } from './planoCoords.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { puntoEnORectangulo } from '../shared/geometry.ts';
import { rociadorFluye, fijarFluyeRociador } from './sprinklerLabels.ts';

/** Recorre la polilínea desde pts[0] y devuelve el punto (y el índice de inserción) que está a
 *  `distPx` px acumulados. null si la distancia se pasa del final. */
function puntoADistancia(
  pts: number[][],
  distPx: number,
): { x: number; y: number; idx: number; dist: number } | null {
  let acum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const seg = Math.hypot(dx, dy);
    if (acum + seg >= distPx) {
      const t = seg > 0 ? (distPx - acum) / seg : 0;
      return { x: pts[i][0] + dx * t, y: pts[i][1] + dy * t, idx: i + 1, dist: distPx };
    }
    acum += seg;
  }
  return null;
}

/** Corre las claves accMed{n} del índice `desde` en `delta` (shift del splice de vértices,
 *  mismo criterio de midRamalAccessorySelector). */
function shiftAccMed(
  accMed: Record<string, string>,
  desde: number,
  delta: number,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(accMed)) {
    const m = k.match(/^accMed(\d+)$/);
    const n = m ? +m[1] : null;
    if (n !== null && n >= desde) out[`accMed${n + delta}`] = v;
    else out[k] = v;
  }
  return out;
}

/** Siembra rociadores colgantes cada sM metros desde pts[0] (el primero en el extremo como accesorioInicio, el resto como accMed de cuerpo), todos SIN FLUJO ("rociadorNF": se activan uno a uno con «Fluye en el cálculo»). No toca accesorios existentes (solo desplaza claves al insertar vértices) y es IDEMPOTENTE (posiciones ya sembradas no se duplican).
 * Devuelve n.º de rociadores NUEVOS. Ej: ramal de 10 m con S = 2.5 sin previos → 4.
 */
export function sembrarRociadores(engine: IPlanoEngineCore, ramalId: string, sM: number): number {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return 0;
  const pasoPx = cmToPlanePx(engine.scaleM, sM * 100);
  if (!(pasoPx > 0)) return 0;
  /** ¿Ya hay un rociador en ese punto (vértice accMed "rociador")? Evita duplicar superpuestos al repetir la acción.
   * Ej: 2.ª pasada con el mismo S → todas ocupadas → 0 inserciones. (La cabeza no aplica: las inserciones empiezan a pasoPx > 1 px del vértice 0.)
   */
  const yaSembrado = (x: number, y: number): boolean =>
    Object.entries(r.accMed || {}).some(([k, v]) => {
      if (!/rociador/i.test(v)) return false;
      const m = k.match(/^accMed(\d+)$/);
      const q = m ? r.pts[+m[1]] : null;
      return !!q && Math.hypot(q[0] - x, q[1] - y) < 1;
    });
  /* CÍRCULOS DE RADIO S SOBRE LOS CENTROS (ped. usuario): la siembra ya NO se encierra en la
   * corrida recta más larga. Se recorre TODA la polilínea y cada nuevo rociador queda a S del
   * anterior, aunque el punto caiga en el SIGUIENTE SEGMENTO (el círculo de radio S centrado
   * en el último rociador corta la polilínea ahí). Las curvas/ángulos ya no cortan la serie. */
  let totalPx = 0;
  for (let i = 0; i < r.pts.length - 1; i++) {
    totalPx += Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]);
  }
  const inserciones: Array<{ x: number; y: number; idx: number; dist: number }> = [];
  for (let d = pasoPx; d < totalPx - 1e-6; d += pasoPx) {
    const p = puntoADistancia(r.pts, d);
    if (p && !yaSembrado(p.x, p.y)) inserciones.push(p);
  }
  /* Sin puntos que insertar (ramal ≤ S): NO es no-op si el extremo inicial está libre —
   * la CABEZA siempre recibe su rociador (un ramal corto no debe quedarse sin ninguno). */
  const pusoInicio = !r.accesorioInicio;
  if (!inserciones.length && !pusoInicio) return 0;
  /* Insertar ASC por distancia con offset: varias distancias caen en el MISMO segmento (mismo
   * idx), así que cada inserción corré las previas +1 — el contador global lo lleva. */
  let pts = r.pts.slice();
  let accMed = { ...(r.accMed || {}) };
  let offset = 0;
  let omitidos = 0;
  for (const ins of inserciones.toSorted((a, b) => a.dist - b.dist)) {
    /* El círculo S puede aterrizar JUSTO en un vértice existente (esquina entre segmentos):
       no se duplica el vértice, solo se marca ese vértice con el rociador. */
    const idxExistente = ins.idx + offset;
    const existente = pts[idxExistente];
    const anterior = pts[idxExistente - 1];
    /* Tolerancia de 0,01 px de plano: la distancia acumulada por sumas sucesivas de S puede
       caer unos float por encima de la esquina y el punto ya no coincide exactamente. */
    const enVertice = (p: number[] | undefined): boolean =>
      !!p && Math.hypot(p[0] - ins.x, p[1] - ins.y) < 1e-2;
    const vertice = enVertice(existente)
      ? idxExistente
      : enVertice(anterior)
        ? idxExistente - 1
        : -1;
    if (vertice >= 0) {
      /* H-11 (remediación 2026-11-27): vértice con accesorio ya registrado (codo, tee u otro
       * rociador) NO se pisa — esa posición se omite y se informa al final. */
      const clave = `accMed${vertice}`;
      if (!accMed[clave]) {
        accMed[clave] = 'rociadorNF';
      } else {
        omitidos++;
        continue;
      }
      continue;
    }
    const idx = ins.idx + offset;
    pts = [...pts.slice(0, idx), [ins.x, ins.y], ...pts.slice(idx)];
    accMed = shiftAccMed(accMed, idx, 1);
    accMed[`accMed${idx}`] = 'rociadorNF';
    offset++;
  }
  /* El rociador del EXTREMO inicial solo entra si ese extremo está libre: si ya trae un
     accesorio (ej: codo en la cabeza) no se pisa — el conteo real lo refleja. */
  engine.updateElementById(ramalId, {
    ...(inserciones.length ? { pts, accMed } : {}),
    ...(pusoInicio ? { accesorioInicio: 'rociadorNF' } : {}),
    totalL: +calculateRamalLength(pts, engine).toFixed(3),
  });
  if (omitidos > 0)
    engine._emitStatus(
      `${omitidos} posición(es) con accesorio existente: no se sembró rociador ahí.`,
    );
  renumeraRociadores(engine);
  engine.render();
  engine._markDirty();
  return inserciones.length + (pusoInicio ? 1 : 0);
}

/** RENUMERA los rociadores del piso con numeración consecutiva y etiqueta ROC-N: recorre ramales rci (Red Contra Incendio) en orden de creación y estampa rociador#N en cada accesorio (cabeza → cuerpo).
 * El valor sigue matcheando /rociador/i (extractor intacto); el N del # es el que el glifo dibuja como ROC-N. Ej: base RRCI1 con 3 + paralelos con 3 → ROC-1…ROC-6.
 */
export function renumeraRociadores(engine: IPlanoEngineCore): void {
  let n = 0;
  // rci: 'rociador' base, 'rociadorNF' (NO fluye) y los 4 tipos (montante/seco/oculto/área).
  // El flag NF y el tipo SOBREVIVEN el renumerado — solo el # cambia.
  const estampa = (v: string | undefined): string | undefined => {
    if (!v) return undefined;
    // El flag NF puede ir en CUALQUIER rociador (colgante o montante/seco/oculto/área) —
    // siempre justo antes del '#' ('rociadorMontanteNF#5').
    const m = /^(rociador(?:NF)?|rociador(?:Montante|Seco|Oculto|Area)(?:NF)?)(?:#(\d+))?$/.exec(v);
    return m ? `${m[1]}#${++n}` : undefined;
  };
  for (const r of engine.ramales) {
    if (r.net !== 'rci') continue;
    const inicio = estampa(r.accesorioInicio);
    if (inicio) r.accesorioInicio = inicio;
    const fin = estampa(r.accesorioFin);
    if (fin) r.accesorioFin = fin;
    if (!r.accMed) continue;
    const claves = Object.keys(r.accMed)
      .filter((k) => /^accMed\d+$/.test(k))
      .sort((x, y) => Number(x.slice(6)) - Number(y.slice(6)));
    for (const k of claves) {
      const v = estampa(r.accMed[k]);
      if (v) r.accMed[k] = v;
    }
  }
}

/** Al definir el área de fuego, activa los rociadores interiores y de borde una sola vez.
 * Por ejemplo, el rociador seco número 7 mantiene su tipo y su número. */
export function activarRociadoresDeArea(engine: IPlanoEngineCore, poligono: number[][]): void {
  if (poligono.length < 3) return;
  const piso = String(engine.nivelActual?.n ?? '');
  const activar = (valor: string, punto: number[] | undefined) =>
    punto && /rociador/i.test(valor) && !rociadorFluye(valor) && puntoEnORectangulo(punto, poligono)
      ? fijarFluyeRociador(valor, true)
      : valor;
  for (const r of engine.ramales) {
    if (r.net !== 'rci' || !r.pts.length || (piso && r.piso && r.piso !== piso)) continue;
    if (r.accesorioInicio) r.accesorioInicio = activar(r.accesorioInicio, r.pts[0]);
    if (r.accesorioFin) r.accesorioFin = activar(r.accesorioFin, r.pts.at(-1));
    if (!r.accMed) continue;
    const cambios: Record<string, string> = {};
    for (const [clave, valor] of Object.entries(r.accMed)) {
      const m = /^accMed(\d+)$/.exec(clave);
      if (!m) continue;
      const nuevo = activar(valor, r.pts[Number(m[1])]);
      if (nuevo !== valor) cambios[clave] = nuevo;
    }
    if (Object.keys(cambios).length) r.accMed = { ...r.accMed, ...cambios };
  }
}
