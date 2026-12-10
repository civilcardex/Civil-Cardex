/** Dibujo automático de la red rci (Red Contra Incendio) con los S/L del proyecto: sembrar
 *  rociadores colgantes sobre un ramal cada S (m) desde el INICIO del trazo (pts[0]) y crear
 *  ramales paralelos al primero separados L (m). Los chequeos de muro y separación NO bloquean
 *  el dibujo: se hacen todos juntos al «Cerrar dibujo» (ped. usuario 2026-12-03).
 *  Ej: sembrarRociadores(eng, 'RRCI1', 3.2) deja un rociador en la cabeza y uno cada 3,2 m. */
import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { AVISO_S_DMR } from '../rci/tables.ts';
import { cmToPlanePx } from './planoCoords.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { nextFreeRamalId } from './planoNumbering.ts';
import { _firstSegmentAngle } from './drawingAngles.ts';
import { distSegSeg, MIN_MURO_M } from '../shared/geometry.ts';
import { autoSplitJunctionAndSumFlow } from './junctionAutoSplit.ts';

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

/** Distancia mínima (px) entre dos polilíneas (mín entre todos sus pares de segmentos). */
export function distPoli(a: number[][], b: number[][]): number {
  let mejor = Infinity;
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < b.length - 1; j++) {
      mejor = Math.min(mejor, distSegSeg(a[i], a[i + 1], b[j], b[j + 1]));
    }
  }
  return mejor;
}

/** Siembra rociadores colgantes sobre el ramal cada `sM` metros, COMENZANDO en el extremo
 *  donde se empezó a dibujar el trazo (pts[0]): el primero va en el propio extremo
 *  (accesorioInicio) y los demás como marcadores de cuerpo (accMed). Todos nacen SIN FLUJO
 *  ('rociadorNF', ped. usuario 2026-12-03): el usuario los activa uno a uno con «Fluye en el
 *  cálculo». No toca los accesorios existentes (solo desplaza sus claves al insertar vértices).
 *  IDEMPOTENTE: las posiciones que ya tienen rociador no se duplican (segunda llamada con el
 *  mismo S → no-op). Devuelve n.º de rociadores NUEVOS sembrados.
 *  Ej: ramal de 10 m con S = 2.5 sin rociadores previos → 4. */
export function sembrarRociadores(engine: IPlanoEngineCore, ramalId: string, sM: number): number {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return 0;
  const pasoPx = cmToPlanePx(engine.scaleM, sM * 100);
  if (!(pasoPx > 0)) return 0;
  /** ¿Ya hay un rociador en ese punto (vértice marcado accMed 'rociador')? Evita duplicar
   *  rociadores superpuestos al repetir la acción. Ej: 2.ª pasada con el mismo S → todas las
   *  posiciones ocupadas → 0 inserciones. (La cabeza no aplica: las inserciones empiezan en
   *  d = pasoPx > 1 px del vértice 0.) */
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

/** RENUMERA los rociadores de todo el piso con numeración CONSECUTIVA y su etiqueta ROC-N
 *  (ped. usuario): recorre los ramales rci en orden de creación y estampa `rociador#N` en cada
 *  accesorio rociador (cabeza → cuerpo en orden de vértice). El valor sigue matcheando
 *  /rociador/i (conteo del extractor y rectángulo de fuego intactos); el N del # es el que el
 *  glifo dibuja como «ROC-N». Ej: base RRCI1 con 3 + paralelos con 3 → ROC-1…ROC-6. */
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

/** ¿El valor del accesorio es un ROCIADOR que fluye? (NF = no fluye, se excluye del conteo).
 *  El marcador NF va justo antes del '#' en cualquier tipo ('rociadorNF#3',
 *  'rociadorMontanteNF#5'). */
export function rociadorFluye(v: string | undefined): boolean {
  return !!v && /rociador/i.test(v) && !/NF(?:#|$)/.test(v);
}

/** Fija el estado «Fluye» de UN rociador sin tocar su tipo ni su consecutivo ROC-N. El flag NF
 *  va justo antes del '#'. Ej: 'rociadorMontante#7' + false → 'rociadorMontanteNF#7'; el número
 *  7 no cambia, aunque el rociador deje de contarse para el cálculo. */
export function fijarFluyeRociador(v: string, fluye: boolean): string {
  const [base, num] = v.split('#');
  const tipo = base.replace(/NF$/, '');
  if (!/rociador/i.test(tipo)) return v;
  return `${tipo}${fluye ? '' : 'NF'}${num ? `#${num}` : ''}`;
}

/** ¿Se pintan los círculos guía de radio S de ESTE ramal? APAGADOS por defecto: solo se
 *  pintan con `circulosOcultos = false` explícito (el usuario los mostró); sin flag o en
 *  true quedan ocultos. Ej: ramal nuevo sin flag → sin círculos hasta mostrarlos. */
export function circulosVisiblesDe(r: PlanoRamal | null | undefined): boolean {
  return r?.circulosOcultos === false;
}

/** Etiqueta ROC-N de un rociador de extremo (inicio/fin), sacada de su consecutivo `#`.
 *  Ej: 'rociadorMontante#7' → 'ROC-7'. null si el accesorio no es un rociador numerado. */
export function numeroRociador(v: string | undefined): string | null {
  const m = /^(?:rociador(?:NF)?|rociador(?:Montante|Seco|Oculto|Area)(?:NF)?)#(\d+)$/.exec(
    String(v || ''),
  );
  return m ? `ROC-${m[1]}` : null;
}

/** ¿Este RAMAL tiene al menos un rociador sembrado? (base 'rociador'/'rociadorMontante' en
 *  extremos y accMed, con o sin NF ni # — la misma detección del renderer de círculos S).
 *  Ej: el botón «Ocultar círculos S» solo aparece con el ramal seleccionado con rociadores. */
export function ramalConRociadores(r: PlanoRamal | undefined | null): boolean {
  if (!r || r.net !== 'rci') return false;
  const esRoc = (v: unknown): boolean => {
    const base = String(v || '')
      .split('#')[0]
      .replace(/NF$/, '');
    return base === 'rociador' || base === 'rociadorMontante';
  };
  return (
    esRoc(r.accesorioInicio) ||
    esRoc(r.accesorioFin) ||
    Object.values(r.accMed || {}).some((v) => esRoc(String(v)))
  );
}

/** Centros (px del plano) de los rociadores de un ramal: extremos y accMed marcados rociador.
 *  Misma detección que el renderer de círculos S. Ej: accMed1='rociadorNF#13' → pts[1]. */
function centrosRociadorPx(r: PlanoRamal): number[][] {
  const pts = r.pts || [];
  const esRoc = (v: unknown): boolean => {
    const base = String(v || '')
      .split('#')[0]
      .replace(/NF$/, '');
    return base === 'rociador' || base === 'rociadorMontante';
  };
  const out: number[][] = [];
  if (esRoc(r.accesorioInicio) && pts[0]) out.push(pts[0]);
  if (esRoc(r.accesorioFin) && pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = /^accMed(\d+)$/.exec(k);
    if (m && esRoc(v) && pts[+m[1]]) out.push(pts[+m[1]]);
  }
  return out;
}

/** Ramales cuyos círculos S son el MISMO dibujo que los de `r`: él mismo, las copias con su id
 *  (el motor puede arrastrar duplicados legacy) y los ramales con un rociador en la MISMA
 *  posición (una conexión comparte el vértice). Alternar desde uno debe alcanzarlos a todos o
 *  el círculo compartido sigue visible. Ej: RRCI3 y RRCI4 con ROC-13 en común → ambos. */
export function ramalesDelMismoRociador(engine: IPlanoEngineCore, r: PlanoRamal): PlanoRamal[] {
  const centros = centrosRociadorPx(r);
  const comparte = (otros: number[][]): boolean =>
    centros.some((p) => otros.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5));
  return engine.ramales.filter((o) => {
    if (o.net !== 'rci') return false;
    if (o.id === r.id) return true;
    return comparte(centrosRociadorPx(o));
  });
}

/** Valor guardado al CREAR un rociador: entra como «No fluye» hasta que el usuario lo active.
 *  Ej: elegir «Rociador montante» guarda 'rociadorMontanteNF' (y luego el consecutivo '#N'). */
export function valorRociadorNuevo(accId: string): string {
  return /rociador/i.test(accId) && !/NF(?:#|$)/.test(accId) ? `${accId}NF` : accId;
}

/** ¿El texto de Inicio/Fin de un ramal rci es solo una ETIQUETA DE ROCIADOR («Rociador #1»,
 *  «rociadorNF#3», «ROC-7»)? Esos no se pintan ni como rótulo grande en el dibujo ni en las
 *  columnas de recorrido: el identificador del rociador es su glifo con ROC-N. Ej:
 *  esEtiquetaRociador('ROCIADOR#1') → true · esEtiquetaRociador('Eje F') → false. */
export function esEtiquetaRociador(texto: string | undefined): boolean {
  return /^\s*(?:rociador(?:\s*(?:montante|seco|oculto|area))?\s*(?:nf)?|roc)\s*#?\s*-?\s*\d*\s*$/i.test(
    String(texto || ''),
  );
}

/** Distancia en px entre rociadores VECINOS a lo largo de un ramal (orden vértice): devuelve
 *  el hueco MÁS GRANDE y la pareja de etiquetas que lo causa — null si hay < 2 rociadores. */
export function huecoMaxS(
  r: {
    pts?: number[][];
    accesorioInicio?: string;
    accesorioFin?: string;
    accMed?: Record<string, string>;
  },
  esRoc: (v: string | undefined) => boolean,
): { hueco: number; de: string; a: string } | null {
  const pts = r.pts || [];
  const posiciones: Array<{ d: number; lbl: string }> = [];
  if (esRoc(r.accesorioInicio)) posiciones.push({ d: 0, lbl: 'cabeza' });
  const dists: number[] = [0];
  for (let i = 1; i < pts.length; i++)
    dists.push(dists[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = k.match(/^accMed(\d+)$/);
    if (!m || !esRoc(v)) continue;
    posiciones.push({ d: dists[+m[1]] ?? 0, lbl: `ROC-${v.split('#')[1] || '?'}` });
  }
  if (esRoc(r.accesorioFin)) posiciones.push({ d: dists[dists.length - 1] ?? 0, lbl: 'cola' });
  if (posiciones.length < 2) return null;
  posiciones.sort((a, b) => a.d - b.d);
  let peor: { hueco: number; de: string; a: string } | null = null;
  for (let i = 1; i < posiciones.length; i++) {
    const hueco = posiciones[i].d - posiciones[i - 1].d;
    if (!peor || hueco > peor.hueco)
      peor = { hueco, de: posiciones[i - 1].lbl, a: posiciones[i].lbl };
  }
  return peor;
}

/** Dirección ABSOLUTA de pantalla hacia donde salen los paralelos (ped. usuario): con trazo
 *  horizontal el modal ofrece Arriba/Abajo (−y/+y) y con vertical Izquierda/Derecha (−x/+x).
 *  El motor elige el signo de la normal para que el desplazamiento perpendicular (distancia L
 *  real) apunte a esa dirección. Ej: 'arriba' en un trazo →+x sale hacia −y. */
export type LadoParalelo = 'arriba' | 'abajo' | 'izq' | 'der';

/** Ramal rci nuevo (copia paralela o conector) a partir del molde del ramal base. */
function ramalDe(
  engine: IPlanoEngineCore,
  base: PlanoRamal,
  id: string,
  pts: [number, number][],
): PlanoRamal {
  return {
    id,
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: +calculateRamalLength(pts, engine).toFixed(3),
    label: id,
    ini: '',
    fin: '',
    piso: String(engine.nivelActual?.n ?? ''),
    dz: '',
    uc: 0,
    labelX: pts[0][0] + (pts[pts.length - 1][0] - pts[0][0]) / 2,
    labelY: pts[0][1] + (pts[pts.length - 1][1] - pts[0][1]) / 2,
    labelAngle: _firstSegmentAngle(pts),
    material: base.material || engine._ramalDefaults?.material || '',
    // Mismo diámetro que el original (ped. usuario 2026-12-04): el paralelo nace con la
    // tubería del ramal que lo genera; antes quedaba vacío y el cálculo lo tomaba por otro.
    diametro: base.diametro || '',
    pendiente: base.pendiente ?? 2,
    // Nace BLOQUEADO como un ramal dibujado a mano (prepararRamalNuevo): el check
    // «Bloquear Movimiento-Longitud» viene marcado; el usuario lo desbloquea en el menú
    // si quiere arrastrarlo (ped. usuario 2026-12-09).
    bloqueado: true,
    _sinAccMedInterior: true,
  };
}

/** El SEGMENTO más largo de una polilínea, tras FUNDIR tramos colineales consecutivos (los
 *  rociadores insertan vértices en una recta y no deben partirla en trozos). En empate, el
 *  primero. El autodibujo de paralelos copia solo este: un ramal en L no replica sus dos
 *  brazos a cada lado. Ej: pts [[0,0],[300,0],[300,80]] → [[0,0],[300,0]]. */
function segmentoMasLargo(pts: number[][]): [number[], number[]] {
  const dist = (p: number[], q: number[]) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  /** ¿b continúa la recta a→b sin girar? (producto cruz nulo con el largo como escala). */
  const sigueRecto = (a: number[], b: number[], c: number[]) => {
    const dx1 = b[0] - a[0];
    const dy1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dy2 = c[1] - b[1];
    const cruz = Math.abs(dx1 * dy2 - dy1 * dx2);
    return cruz <= 1e-6 * Math.max(1, Math.hypot(dx1, dy1) * Math.hypot(dx2, dy2));
  };
  let mejor: [number[], number[]] = [pts[0], pts[1]];
  let mayor = -1;
  let inicio = 0;
  for (let i = 1; i < pts.length; i++) {
    const ultimo = i === pts.length - 1;
    if (!ultimo && sigueRecto(pts[inicio], pts[i], pts[i + 1])) continue;
    const l = dist(pts[inicio], pts[i]);
    if (l > mayor) {
      mayor = l;
      mejor = [pts[inicio], pts[i]];
    }
    inicio = i;
  }
  return mejor;
}

/** ¿El eje dominante del ramal (el de su SEGMENTO MÁS LARGO) es horizontal? El modal de
 *  paralelos ofrece Arriba/Abajo o Izquierda/Derecha con este MISMO criterio; el motor desplaza
 *  con la normal de ese segmento, así que ambos deben decidir igual.
 *  Ej: pts [[0,0],[50,0],[50,400]] → false (manda el tramo vertical). */
export function ejeDominanteHorizontal(pts: number[][] | undefined): boolean {
  if (!pts || pts.length < 2) return true;
  const [a, b] = segmentoMasLargo(pts);
  return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
}

/** Crea `n` ramales rci paralelos al ramal dado, separados `lM` metros entre sí (el k-ésimo a
 *  k·L), desplazados en perpendicular al SEGMENTO MÁS LARGO del trazo (las copias son solo ese
 *  segmento: ped. usuario 2026-12-04), hacia la dirección ABSOLUTA elegida. Ids/labels
 *  consecutivos (RRCIn), mismo material/diámetro/pendiente que el base. Cada copia que se une o
 *  cruza otro ramal rci pasa por autoSplitJunctionAndSumFlow: la unión queda como vértice
 *  compartido y el símbolo de tee se dibuja.
 *  La distancia a muro y la separación se verifican todas juntas al «Cerrar dibujo»
 *  (ped. usuario 2026-12-03).
 *  Ej: base + 3 copias a L = 3.2 m → ids [RRCI2..4]. */
export function crearRamalesParalelos(
  engine: IPlanoEngineCore,
  ramalId: string,
  lM: number,
  n: number,
  lado: LadoParalelo,
): { ids: string[]; error: string | null } {
  const base = engine.ramales.find((x) => x.id === ramalId);
  if (!base || !base.pts || base.pts.length < 2 || n <= 0) return { ids: [], error: null };
  const lPx = cmToPlanePx(engine.scaleM, lM * 100);
  if (!(lPx > 0)) return { ids: [], error: null };
  const [a, b] = segmentoMasLargo(base.pts);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { ids: [], error: null };
  /* Dirección ABSOLUTA de pantalla (ped. usuario): el desplazamiento perpendicular (distancia
   * L real) toma el signo de la normal que apunta a la dirección pedida. N=(−dy,dx)/len;
   * componentes: N.x=−dy/len, N.y=dx/len. 'arriba'→N.y<0, 'abajo'→N.y>0, 'izq'→N.x<0,
   * 'der'→N.x>0 — en trazos 90° el resultado ES el eje pedido. */
  const Nx = -dy / len;
  const Ny = dx / len;
  const s =
    lado === 'arriba'
      ? Ny < 0
        ? 1
        : -1
      : lado === 'abajo'
        ? Ny > 0
          ? 1
          : -1
        : lado === 'izq'
          ? Nx < 0
            ? 1
            : -1
          : Nx > 0
            ? 1
            : -1;
  const nx = Nx * lPx * s;
  const ny = Ny * lPx * s;
  const candidatos: Array<{ pts: [number, number][] }> = [];
  for (let k = 1; k <= n; k++) {
    candidatos.push({
      pts: [
        [a[0] + nx * k, a[1] + ny * k],
        [b[0] + nx * k, b[1] + ny * k],
      ],
    });
  }
  /* SIN bloqueo por muros (ped. usuario 2026-12-03): la distancia a muro y la separación se
     verifican todas juntas al pulsar «Cerrar dibujo» (closeValidation). Aquí el trazo
     automático se crea siempre; lo que no cumpla sale en el resumen de cierre. */
  /* COPIA PURA (ped. usuario, ya resuelto antes): SIN conector entre paralelos — la conexión
   * la resuelve el extractor por proximidad perpendicular (tolPar en ExtractNetwork). */
  const ids: string[] = [];
  for (const c of candidatos) {
    const id = nextFreeRamalId(engine.ramales, 'RRCI');
    engine.ramales.push(ramalDe(engine, base, id, c.pts));
    const copia = engine.ramales[engine.ramales.length - 1];
    // Si la copia se une o cruza otro ramal rci, se parte el ramal golpeado en ese punto:
    // la unión queda como VÉRTICE compartido y renderJunctions dibuja el símbolo de tee
    // (antes la copia se creaba sin unión y no aparecía ningún símbolo).
    autoSplitJunctionAndSumFlow(engine, copia);
    ids.push(id);
  }
  renumeraRociadores(engine); // las copias heredaron los # del base: renumerar TODO el piso
  engine.render();
  engine._markDirty();
  return { ids, error: null };
}

/** Resultado ESTRUCTURADO del chequeo de muros de un trazo: qué regla falló y DÓNDE.
 *  tipo: 'ok' cumple · 'sin-dm' hay muros pero falta la DMR · 'minima' pegado/cruzando un muro ·
 *  'dmr' alejado del muro más cercano. dPx = distancia culpable en px del plano; arista = tramo
 *  de muro culpable ([a, b]) para ubicarlo en el resumen («a la derecha de ROC-2»).
 *  Ej: { tipo: 'dmr', dPx: 2100, arista: [[100, 0], [100, 4000]] }. */
export type AnalisisMurosTrazo = {
  tipo: 'ok' | 'sin-dm' | 'minima' | 'dmr';
  dPx: number;
  arista?: number[][];
  /** Extremo del tramo que produjo la medida en un muro PERPENDICULAR (para citarlo en el
   *  detalle). Ausente en muros paralelos, donde la medida es del cuerpo del ramal. */
  punto?: number[];
};

/** Chequeo EN VIVO al terminar/mover un trazo rci (ped. usuario), en forma ESTRUCTURADA (la
 *  variante de texto es {@link chequeoMurosTrazo}). Dos reglas:
 *  MÍNIMO — el trazo no puede quedar pegado ni cruzar un muro: a < MIN_MURO_M (0,10 m,
 *  NFPA 13) de CUALQUIER muro → 'minima' (la violación clara, independiente del Dmuro).
 *  MÁXIMO — DIRECCIONAL (ped. usuario 2026-11-27): trazo HORIZONTAL vs muro VERTICAL se mide
 *  con los ROCIADORES del trazo (el más cercano al muro; sin rociadores, con los EXTREMOS): el
 *  ramal debe LLEGAR a ≤ Dmuro del muro vertical más cercano a cada lado. Trazo VERTICAL vs
 *  muro HORIZONTAL, ídem; trazo PARALELO al muro se mide con la distancia perpendicular del
 *  cuerpo. Multisegmento: la regla aplica POR SEGMENTO según su propia dirección. La excusa
 *  («otro ramal ya cubre ese muro») se mide igual, con la misma regla direccional. El chequeo
 *  de DMR vive SOLO en el dibujo.
 *  Ej: muro en banda a 2,65 m del trazo con Dmuro 1,70 → { tipo: 'dmr', dPx: 200 }. */
export function analizarMurosTrazo(
  engine: IPlanoEngineCore,
  ptsNuevos: number[][],
  dm: number | null | undefined,
): AnalisisMurosTrazo {
  const muros = engine.guideLines.filter((g) => g.esMuro && g.pts && g.pts.length >= 2);
  if (!muros.length) return { tipo: 'ok', dPx: 0 };
  if (dm == null) return { tipo: 'sin-dm', dPx: 0 };
  /* MÍNIMO contra TODOS los muros (pegarse/cruzar es violación independientemente del Dmuro). */
  const minPx = cmToPlanePx(engine.scaleM, MIN_MURO_M * 100);
  /** Segmento del muro más cercano al trazo (para ubicar el muro culpable en el resumen). */
  const segmentoCercano = (muroPts: number[][], trazo: number[][]): number[][] => {
    let mejor: number[][] = [muroPts[0], muroPts[1]];
    let mejorD = Infinity;
    for (let i = 0; i < muroPts.length - 1; i++) {
      const d = distPoli([muroPts[i], muroPts[i + 1]], trazo);
      if (d < mejorD) {
        mejorD = d;
        mejor = [muroPts[i], muroPts[i + 1]];
      }
    }
    return mejor;
  };
  for (const muro of muros) {
    const d = distPoli(muro.pts, ptsNuevos);
    if (d < minPx - 1e-9)
      return { tipo: 'minima', dPx: d, arista: segmentoCercano(muro.pts, ptsNuevos) };
  }
  if (!(dm && dm > 0)) return { tipo: 'ok', dPx: 0 };
  /* Distancia máxima: cada tramo elige la arista físicamente más cercana. Otro ramal solo
   * lo exime si está a ≤ Dmuro de esa arista real, no de su prolongación. */
  const dmPx = cmToPlanePx(engine.scaleM, dm * 100);
  let peor = 0;
  /** Tramo de muro que produjo `peor` (se guarda para el detalle del resumen de cierre). */
  let peorArista: number[][] | undefined;
  /** Extremo del tramo que produjo `peor` en un muro perpendicular. */
  let peorPunto: number[] | undefined;
  const aristas = muros.flatMap(({ pts }) => pts.slice(1).map((b, i) => [pts[i], b]));
  /* El trazado evaluado SE EXCLUYE de la red existente: al mover (dragUp) el ramal ya vive en
   * engine.ramales y sin esto se cubriría a sí mismo a distancia 0. */
  const redPx = engine.ramales
    .filter((r) => r.net === 'rci' && r.pts && r.pts.length >= 2 && r.pts !== ptsNuevos)
    .map((r) => r.pts);
  const tramos = ptsNuevos.slice(1).map((b, i) => [ptsNuevos[i], b]);
  const otros = redPx.flatMap((pts) => pts.slice(1).map((b, i) => [pts[i], b]));
  /* Distancia arista↔tramo SEGÚN LA DIRECCIÓN relativa (ped. usuario 2026-11-27):
   *  - paralelos: distancia perpendicular entre segmentos (cuerpo del ramal);
   *  - perpendiculares: SOLO los EXTREMOS del tramo y distancia PERPENDICULAR a la recta del
   *    muro (nunca diagonal hacia la punta del muro): en un tramo recto el punto más cercano
   *    al muro es uno de sus extremos, no un rociador interior;
   *  - diagonal: distancia real entre segmentos. Ej: trazo horizontal a 2 m de un muro
   *    vertical se juzga con dónde TERMINA el trazo, no con su cuerpo. */
  /* Coseno director entre dos segmentos (0 = perpendiculares, 1 = paralelos). */
  const cosCon = (s1: number[][], s2: number[][]): number => {
    const l1 = Math.hypot(s1[1][0] - s1[0][0], s1[1][1] - s1[0][1]) || 1;
    const l2 = Math.hypot(s2[1][0] - s2[0][0], s2[1][1] - s2[0][1]) || 1;
    return Math.abs(
      ((s1[1][0] - s1[0][0]) * (s2[1][0] - s2[0][0]) +
        (s1[1][1] - s1[0][1]) * (s2[1][1] - s2[0][1])) /
        (l1 * l2),
    );
  };
  /** Distancia PERPENDICULAR de p a la RECTA del muro (sin desviar hacia sus extremos). */
  const dPerpArista = (p: number[], edge: number[][]): number => {
    const [a, b] = edge;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    return Math.abs(dx * (a[1] - p[1]) - dy * (a[0] - p[0])) / l;
  };
  const distanciaReal = (edge: number[][], t: number[][]): number =>
    distSegSeg(edge[0], edge[1], t[0], t[1]);
  /* La proyección perpendicular se usa solo para medir el muro ELEGIDO; no para elegirlo
   * ni para decidir si otro ramal lo atiende. Una guía remota no puede competir con su recta. */
  for (const t of tramos) {
    let arista: number[][] | undefined;
    let cerca = Infinity;
    for (const candidata of aristas) {
      const d = distanciaReal(candidata, t);
      if (d < cerca) {
        cerca = d;
        arista = candidata;
      }
    }
    if (!arista) continue;
    const muro = arista;
    const perpendicular = cosCon(muro, t) <= 0.15;
    const punto = perpendicular
      ? dPerpArista(t[0], muro) <= dPerpArista(t[1], muro)
        ? t[0]
        : t[1]
      : undefined;
    const medida = punto ? dPerpArista(punto, muro) : cerca;
    if (medida <= dmPx + 1e-9 || medida <= peor) continue;
    if (otros.some((tramo) => distanciaReal(muro, tramo) <= dmPx + 1e-9)) continue;
    peor = medida;
    peorArista = muro;
    peorPunto = punto;
  }
  if (peor === 0) return { tipo: 'ok', dPx: 0 };
  return { tipo: 'dmr', dPx: peor, arista: peorArista, punto: peorPunto };
}

/** Mensaje de alerta del chequeo de muros (MISMO texto de siempre) o null si el trazo cumple.
 *  Envoltorio de {@link analizarMurosTrazo}: el resumen de cierre usa la forma estructurada
 *  para citar el muro culpable. Sin llamadores de producción (solo la suite de tests cubre el
 *  texto) — se conserva porque es la única cobertura del contrato de mensajes.
 *  Ej: muro en banda a 2,65 m con Dmuro 1,70 → «El trazo no se puede crear: queda a …». */
export function chequeoMurosTrazo(
  engine: IPlanoEngineCore,
  ptsNuevos: number[][],
  dm: number | null | undefined,
): string | null {
  const a = analizarMurosTrazo(engine, ptsNuevos, dm);
  if (a.tipo === 'sin-dm') return AVISO_S_DMR;
  if (a.tipo === 'minima') {
    const dM = engine.pxToM(a.dPx);
    return `El trazo no se puede crear: queda a ${dM.toFixed(2).replace('.', ',')} m de un muro y la distancia mínima a muro es de 0,10 m (NFPA 13). Aleje el ramal del muro.`;
  }
  if (a.tipo === 'dmr') {
    const peorM = engine.pxToM(a.dPx);
    return `El trazo no se puede crear: queda a ${peorM.toFixed(2).replace('.', ',')} m del muro más cercano y la distancia máxima a muro (DMR) es de ${String(dm).replace('.', ',')} m. Traza el ramal a ≤ ${String(dm).replace('.', ',')} m de los muros.`;
  }
  return null;
}
