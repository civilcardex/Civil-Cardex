// Helpers puros del extractor RCI: tolerancias y regexes de contacto, lectura del contrato con
// el motor de dibujo, geometría (distancias, proyecciones sobre polilíneas, ángulos), accesorios
// dibujados, álgebra de posiciones del tronco y la decisión de conexión de un ramal. Todo sin
// estado: entra dibujo, sale decisión. Ej: mejorConexion dice dónde cuelga R1 del tronco.
import { num, parseEsp } from '../../../lib/rci/hydraulics.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';
import type { AccDib, Punto, TrazoDib, TramoTronco } from './types.ts';
import { distToSegment, proyectarEnSegmento } from '../../../lib/shared/geometry.ts';

/** Techo por defecto en Fase 1 (m sobre el NPT (Nivel de Piso Terminado)); la tipología lo mandará después. */
export const TECHO_DEF = 5.3;
/** Altura de la derivación del montante por defecto (m sobre el NPT), si el dibujo no trae altDeriv. */
export const ALT_DERIV_DEF = 2.5;

/** Tolerancia de contacto extremo-extremo entre trazos, en px (la de junctionAutoSplit). */
export const TOL_PUNTO = 0.5;
/** Tolerancia de contacto con un bajante/montante, en px (la de canalSeal). */
export const TOL_BAJANTE = 2;
/** Giro (grados) a partir del cual el flujo entrante a un nudo "gira" y lleva la tee. */
export const UMBRAL_GIRO = 30;
/** Dos apeaduros a menos de esta distancia (m a lo largo del tronco) son el MISMO nudo. */
export const GAP_NUDO = 0.05;

export const RE_ROCIADOR = /rociador/i;
export const RE_TEE = /tee/i;
export const RE_CODO90 = /codo90|codos_90/i;
export const RE_CODO45 = /codo45|codos_45/i;

/* =================== Contrato con la Fase 2 (PlanoEngine) ===================
 * ÚNICO punto donde se lee cada cosa del dibujo: si la Fase 2 cambia algo,
 * el ajuste se hace AQUÍ y no en el resto del extractor.
 * - Rociador dibujado = accesorio del ramal con tipo 'rociador' (AÚN no existe en el
 *   catálogo del motor: si Fase 2 usa otro nombre/tipo, se cambia solo contarRociadores).
 * - Montante RCI = elemento bajante con net 'rci' y tipo 'montante' (YA ATERRIZÓ en
 *   PlanoBajante): su `altDeriv?: number` (m sobre el NPT, default 2.5 — leerAltDeriv).
 *   Material/diámetro: `material` / `dNominal || diametro` (hoy vacíos en el montante).
 * - Gabinete (YA ATERRIZÓ como bajante con tipo 'gabinete' y campo `montante` con el
 *   código del montante que lo alimenta): el estado gris NO lo consume todavía — no hay
 *   sección de gabinetes en RciState; la fase de diseño de gabinetes lo leerá de aquí.
 * ========================================================================== */

/** Conteo de rociadores por VÉRTICE, sin duplicar el mismo punto físico: por vértice manda
 *  «fluye» si CUALQUIER fuente lo marca fluyendo. Ej: accesorioInicio y accMed del mismo
 *  vértice cuentan 1 rociador, no 2. */
export function conteoRociadores(el: RawElement): { dib: number; fluyen: number } {
  const porVertice = new Map<string, boolean>();
  const registra = (clave: string, v: unknown): void => {
    if (!v || !RE_ROCIADOR.test(String(v))) return;
    const fluye = !/NF(?:#|$)/.test(String(v));
    porVertice.set(clave, (porVertice.get(clave) ?? false) || fluye);
  };
  const ultimoIdx = (el.pts?.length ?? 0) - 1;
  registra('v0', el.accesorioInicio);
  registra(ultimoIdx > 0 ? `v${ultimoIdx}` : 'fin', el.accesorioFin);
  for (const [k, v] of Object.entries(el.accMed || {})) {
    const m = /^accMed(\d+)$/.exec(k);
    registra(m ? `v${m[1]}` : k, v);
  }
  let fluyen = 0;
  for (const f of porVertice.values()) if (f) fluyen++;
  return { dib: porVertice.size, fluyen };
}

/** Rociadores dibujados en el ramal: accesorios cuyo tipo dice "rociador" — los
 *  marcados NO FLUYE (flag NF justo antes del '#': 'rociadorNF#3', 'rociadorMontanteNF#5')
 *  se EXCLUYEN del conteo (ped. usuario: fluye/no fluye decide el cálculo). */
export function contarRociadores(el: RawElement): number {
  return conteoRociadores(el).fluyen;
}

/** TODOS los rociadores dibujados en el trazo, INCLUYENDO los NF (ped. usuario 2026-11-19:
 *  la columna DIBUJADOS cuenta todo lo dibujado — quitar el flujo a uno no lo borra). */
export function contarRociadoresTotal(el: RawElement): number {
  return conteoRociadores(el).dib;
}

/** altDeriv del montante dibujado (m sobre el NPT); null si el elemento no la trae. */
export function leerAltDeriv(el: RawElement): number | null {
  return num((el as { altDeriv?: unknown }).altDeriv);
}

/** Material dibujado en el elemento (vacío = el dibujo no lo trae). */
export function leerMaterial(el: RawElement): string {
  return String(el.material || '');
}

/** Diámetro dibujado (vacío = el dibujo no lo trae). */
export function leerDn(el: RawElement): string {
  return String(el.dNominal || el.diametro || '');
}

/* ============================ Geometría ============================ */

/** Endpoints de un trazo: inicio (pts[0]) y fin (último punto); null si el trazo es degenerado. */
export function extremos(el: RawElement): [Punto, Punto] | null {
  const pts = el.pts;
  if (!pts || pts.length < 2) return null;
  return [
    { x: pts[0][0], y: pts[0][1] },
    { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] },
  ];
}

/** Distancia de un punto a un segmento (px). */
export function distASegmento(p: Punto, a: Punto, b: Punto): number {
  return distToSegment([p.x, p.y], [a.x, a.y], [b.x, b.y]);
}

/** Longitud del segmento i de una polilínea (px). */
export function lonSeg(pts: number[][], i: number): number {
  return Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
}

/** Longitud total de una polilínea (px); nunca 0, para poder dividir por ella sin guardas. */
export function totalPxDe(pts: number[][]): number {
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += lonSeg(pts, i);
  return total || 1;
}

/** Tolerancia de contacto extremo↔red EN UNIDADES DEL DOC (px de plano en dibujos reales):
 *  0,10 m convertidos con la escala del trazo (totalPx / L), con piso TOL_PUNTO. Ej: trazo de
 *  400 px = 4 m → tol 10 px. */
export function tolContactoDe(t: TrazoDib): number {
  const totalPx = totalPxDe(t.el.pts || []);
  const pxPorM = t.L > 0 ? totalPx / t.L : 0;
  return Math.max(TOL_PUNTO, 0.1 * pxPorM);
}

/** Punto más cercano de una polilínea: fracción de arco (0..1 desde pts[0]) y distancia (px). */
export function masCercanoEnPolilinea(p: Punto, pts: number[][]): { frac: number; dist: number } {
  let mejor = { frac: 0, dist: Infinity };
  let acum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = { x: pts[i][0], y: pts[i][1] },
      b = { x: pts[i + 1][0], y: pts[i + 1][1] };
    const d = distASegmento(p, a, b);
    if (d < mejor.dist) {
      const pr = proyectarEnSegmento([p.x, p.y], [a.x, a.y], [b.x, b.y]);
      mejor = { frac: (acum + (pr?.t ?? 0) * lonSeg(pts, i)) / totalPxDe(pts), dist: d };
    }
    acum += lonSeg(pts, i);
  }
  return mejor;
}

/** Ángulo entre dos direcciones, en grados (0 = misma dirección). */
export function anguloEntre(ux: number, uy: number, vx: number, vy: number): number {
  const nu = Math.hypot(ux, uy),
    nv = Math.hypot(vx, vy);
  if (nu === 0 || nv === 0) return 0;
  const c = (ux * vx + uy * vy) / (nu * nv);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

/* ============================ Accesorios ============================ */

/** ¿El trazo está marcado como RAMAL FINAL DE DERIVACIÓN? (flag del menú/panel: un extremo
 *  toca la derivación de un montante rci y el otro llega a la red). Su fila sale SIEMPRE,
 *  fluya o no, y nunca se lo traga el tronco ni un conector. */
export function esDerivFinal(el: RawElement): boolean {
  return el.ramalFinalDerivacion === true;
}

/** Punta de arranque del tronco cuando el piso NO tiene montante conectado: el extremo LIBRE
 *  (grado 1) más al noroeste (x, y menores), para no depender del orden del dibujo. Ej: tronco
 *  t1+t2 (0,0 → 5.79,0) arranca en (0,0) y la derivación queda en (5.79,0). */
export function arranqueTroncoSinDeriv(trazos: readonly TrazoDib[]): Punto {
  const sinRoci = trazos.filter((t) => t.rociTot === 0 && !esDerivFinal(t.el));
  const toca = (p: Punto, t: TrazoDib): boolean =>
    Math.hypot(t.a.x - p.x, t.a.y - p.y) < tolContactoDe(t) ||
    Math.hypot(t.b.x - p.x, t.b.y - p.y) < tolContactoDe(t);
  const puntas: Punto[] = [];
  for (const t of sinRoci) {
    for (const p of [t.a, t.b]) {
      const grado = sinRoci.filter((o) => toca(p, o)).length;
      const yaEsta = puntas.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < TOL_PUNTO);
      if (grado === 1 && !yaEsta) puntas.push(p);
    }
  }
  if (puntas.length === 0) return sinRoci.length ? sinRoci[0].a : trazos[0].a;
  return puntas.reduce((m, p) =>
    p.x < m.x - 1e-9 || (Math.abs(p.x - m.x) <= 1e-9 && p.y < m.y) ? p : m,
  );
}

/** Accesorios del trazo: accMed<i> (vértice i) + accesorioInicio/Fin (extremos). */
export function accesoriosDe(el: RawElement): AccDib[] {
  const out: AccDib[] = [];
  const med = el.accMed || {};
  for (const k of Object.keys(med)) {
    const m = /^accMed(\d+)$/.exec(k);
    if (m && med[k]) out.push({ tipo: med[k], idx: +m[1] });
  }
  const last = (el.pts || []).length - 1;
  if (el.accesorioInicio) out.push({ tipo: el.accesorioInicio, idx: 0 });
  if (el.accesorioFin) out.push({ tipo: el.accesorioFin, idx: Math.max(0, last) });
  return out;
}

/** Cuántos accesorios de la lista casan con un patrón (codo90, tee…). */
export function contarAcc(acc: readonly { tipo: string }[], re: RegExp): number {
  let n = 0;
  for (const a of acc) if (re.test(a.tipo)) n++;
  return n;
}

/** Códigos de especiales del catálogo por defecto (ESP_DEF) colocados como MARCA accMed en el
 *  trazo (desplegable Fase 4) → texto esp de la fila («VA+2DF»). Los códigos personales del
 *  catálogo del proyecto (H-02) también cuentan si vienen en `codigos` (los hilvana
 *  extraerGris desde el catálogo activo); el motor resuelve su pérdida por ese mismo
 *  catálogo (espLoss en hydraulics.ts), así que contarlos aquí es seguro. */
const RE_ESP_MED = /^(VA|DF|CW|VG|VAN|FY|VM)$/i;

/** Normaliza un catálogo de especiales a conjunto de códigos en MAYÚSCULAS para comparar
 *  contra las marcas accMed. Ej: [{cod:' avm '}] -> Set {'AVM'}.
 *  @param esp - Catálogo del proyecto (RciState.esp) o undefined.
 *  @returns Códigos normalizados, sin vacíos. */
export function conjuntoCodigosEsp(esp: readonly { cod?: unknown }[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const e of esp || []) {
    const cod = String(e?.cod ?? '')
      .trim()
      .toUpperCase();
    if (cod) out.add(cod);
  }
  return out;
}

export function espDesdeAccMed(
  acc: readonly { tipo: string }[],
  codigos?: ReadonlySet<string>,
): string {
  const conteo = new Map<string, number>();
  for (const a of acc) {
    const cod = String(a.tipo || '')
      .trim()
      .toUpperCase();
    if (RE_ESP_MED.test(cod) || codigos?.has(cod)) conteo.set(cod, (conteo.get(cod) ?? 0) + 1);
  }
  return [...conteo.entries()].map(([cod, n]) => `${n > 1 ? n : ''}${cod}`).join('+');
}

/** El ramal final de derivación siempre lleva 1 válvula mariposa (VM) y 1 detector de flujo
 *  (DF) en su esp (ped. usuario 2026-12-17): se suman si faltan, sin duplicar los dibujados.
 *  El texto esp sigue el formato de parseEsp («VA+2DF»); aquí solo se garantiza VM y DF ≥ 1. */
export function espConDerivacion(esp: string): string {
  const conteo = new Map<string, number>();
  for (const { cod, n } of parseEsp(esp)) {
    conteo.set(cod, (conteo.get(cod) ?? 0) + n);
  }
  for (const cod of ['VM', 'DF']) if (!conteo.has(cod)) conteo.set(cod, 1);
  return [...conteo.entries()].map(([cod, n]) => `${n > 1 ? n : ''}${cod}`).join('+');
}

/** Tees dibujadas en un vértice concreto (para no auto-asignar donde el dibujo ya puso una). */
export function teesEnVertice(acc: readonly AccDib[], idx: number): number {
  let n = 0;
  for (const a of acc) if (a.idx === idx && RE_TEE.test(a.tipo)) n++;
  return n;
}

/** ¿Hay un codo dibujado en el vértice idx? (el "quiebre de planta" que ya existe). */
export function codoEnVertice(acc: readonly AccDib[], idx: number): boolean {
  for (const a of acc) {
    if (a.idx === idx && (RE_CODO90.test(a.tipo) || RE_CODO45.test(a.tipo))) return true;
  }
  return false;
}

/* ==================== Álgebra de posiciones del tronco ==================== */

/** Letra del nudo i: A, B, …, Z y después N27, N28… (una planta no llega a 26, pero por si acaso). */
export function letraNudo(i: number): string {
  return i < 26 ? String.fromCharCode(65 + i) : 'N' + (i + 1);
}

/** El trazo del tronco que aloja una posición: `esFin` busca el trazo donde la posición es su
 *  extremo de derivación (para llegar); si no, donde es su extremo remoto (para salir). */
export function troncoQueAloja(
  troncoPos: readonly TramoTronco[],
  pos: number,
  esFin: boolean,
): TramoTronco | null {
  for (const x of troncoPos) {
    if (esFin ? pos > x.o - 1e-9 && pos <= x.fin + 1e-9 : pos >= x.o - 1e-9 && pos < x.fin - 1e-9)
      return x;
  }
  return null;
}

/** Índice del vértice del trazo alojado más cercano a una posición del tronco. */
export function idxDePos(x: TramoTronco, pos: number): number {
  const pts = x.t.el.pts || [];
  const fracTronco = Math.max(0, Math.min(1, (pos - x.o) / (x.t.L || 1)));
  const f = x.remotoEsA ? fracTronco : 1 - fracTronco;
  return Math.max(0, Math.min(pts.length - 1, Math.round(f * (pts.length - 1))));
}

/** Dirección del flujo (remoto → derivación) con la que el tronco SALE de una posición: el
 *  segmento que sigue. Ej: en el nudo B decide si T1 llega colineal a T2 o si su flujo gira. */
export function dirSalidaTronco(troncoPos: readonly TramoTronco[], pos: number): Punto | null {
  const aloj = troncoQueAloja(troncoPos, pos, false);
  if (!aloj) return null;
  const pts = aloj.t.el.pts || [];
  const n = pts.length;
  const fracTronco = Math.max(0, Math.min(1, (pos - aloj.o) / (aloj.t.L || 1)));
  const f = aloj.remotoEsA ? fracTronco : 1 - fracTronco;
  const k = Math.max(0, Math.min(n - 2, Math.floor(f * (n - 1))));
  const sgn = aloj.remotoEsA ? 1 : -1;
  return { x: sgn * (pts[k + 1][0] - pts[k][0]), y: sgn * (pts[k + 1][1] - pts[k][1]) };
}

/* ==================== Decisión de conexión ==================== */

/** Intersección de dos segmentos (a1→a2 propio, b1→b2 ajeno); null si no se cortan o son paralelos. */
export function interseccionSegmentos(a1: Punto, a2: Punto, b1: Punto, b2: Punto): Punto | null {
  const rx = a2.x - a1.x,
    ry = a2.y - a1.y,
    sx = b2.x - b1.x,
    sy = b2.y - b1.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((b1.x - a1.x) * sy - (b1.y - a1.y) * sx) / den;
  const u = ((b1.x - a1.x) * ry - (b1.y - a1.y) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a1.x + t * rx, y: a1.y + t * ry };
}

/* PARALELOS copia pura (ped. usuario): con el conector eliminado, la copia cuelga de la base por
 * PROXIMIDAD — tolerancia = longitud del ramal conectado en px (mPorPx del doc). */
/** Mejor conexión de un ramal: su punta más cercana al tronco, al montante o a un ramal ya
 *  conectado (hereda su nudo); null si nada queda a TOL_PUNTO. Ej: copia a 1,5 m de la base
 *  (113 px a escala 0,5) conecta si la base mide ≥ 1,5 m. */
export function mejorConexion(
  t: TrazoDib,
  troncoPos: readonly TramoTronco[],
  posMont: Punto,
  posDer: number,
  trazos: readonly TrazoDib[],
  conectados: ReadonlyMap<number, { pos: number; punto: Punto }>,
  mPorPx: number,
): { pos: number; punto: Punto } | null {
  /* RUTA CRÍTICA por flechas (ped. usuario): la COLA del trazo (t.a = pts[0]) es el lado de
   * aguas ARRIBA — donde entra el flujo. Jerarquía de contacto: (1) EXACTO en la cola
   * (montante o tronco), (2) exacto en la cabeza, (3) proximidad difusa (tolPar): entre
   * ambas puntas manda la MÁS CERCANA (empate → la cola) — un contacto EXACTO de la cabeza
   * gana a una proximidad de la cola, y una difusa a 0 en la cabeza (dibujado del extremo
   * remoto hacia la intersección) gana a una difusa lejana de la cola junto a un paralelo.
   * CRUCE con muñón (ped. usuario 2026-12-09, caso RRCI4×RRCI9): si el último segmento
   * CRUZA el cuerpo del tronco y la punta queda a ≤0,50 m del cruce (se pasó de largo),
   * conecta EN el cruce — la misma doctrina del recorte al dibujar, aquí en extracción.
   * Sin nada: null (trazo suelto). */
  const evalTip = (
    p: Punto,
    vecino: Punto | null,
  ): {
    exact: { pos: number; punto: Punto } | null;
    fuzzy: { pos: number; punto: Punto } | null;
    fuzzyD: number;
  } => {
    const tolExacto = Math.max(TOL_BAJANTE, tolContactoDe(t));
    /* Contacto con TRONCO/MONTANTE más ancho (0,30 m del propio trazo): un extremo que
     * llega a la tee del tronco quedando a ~0,2 m sin tocar (el dibujo se ve conectado
     * pero el hueco supera los 0,10 m de contacto general) no entraba en conexiones y
     * toda su cadena quedaba como secciones sueltas sin cálculo (orig. usuario RRCI8→D).
     * Solo aplica a tronco/montante; la difusa entre ramales conserva su tolerancia. */
    const pxPorM = t.L > 0 ? totalPxDe(t.el.pts || []) / t.L : 0;
    const tolTronco = Math.max(tolExacto, 0.3 * pxPorM);
    /* Muñón máximo tras cruzar el tronco (0,50 m del propio trazo): la punta se pasó del
     * cuerpo un trecho corto — el cruce ES la conexión (RRCI4 cruzaba a la derecha de RRCI9
     * y no unificaba porque el muñón superaba los 0,30 m de tolTronco). */
    const tolCruce = 0.5 * pxPorM;
    let exact: { pos: number; punto: Punto } | null = null;
    let exactD = Infinity;
    let fuzzy: { pos: number; punto: Punto } | null = null;
    let fuzzyD = Infinity;
    const dDer = Math.hypot(p.x - posMont.x, p.y - posMont.y);
    if (dDer < tolTronco && dDer < exactD) {
      exactD = dDer;
      exact = { pos: posDer, punto: p };
    }
    for (const x of troncoPos) {
      const ptsHost = x.t.el.pts || [];
      const mc = masCercanoEnPolilinea(p, ptsHost);
      if (mc.dist < tolTronco && mc.dist < exactD) {
        exactD = mc.dist;
        exact = { pos: x.o + (x.remotoEsA ? mc.frac : 1 - mc.frac) * x.t.L, punto: p };
      }
      /* Cruce con muñón: el segmento propio (vecino→punta) corta el cuerpo del tronco y
       * la punta queda a ≤ tolCruce del corte: conecta en el corte (pos desde su fracción
       * sobre el anfitrión), compitiendo por distancia con el contacto directo. */
      if (vecino && tolCruce > 0) {
        for (let i = 0; i < ptsHost.length - 1; i++) {
          const hit = interseccionSegmentos(
            vecino,
            p,
            { x: ptsHost[i][0], y: ptsHost[i][1] },
            { x: ptsHost[i + 1][0], y: ptsHost[i + 1][1] },
          );
          if (!hit) continue;
          const munon = Math.hypot(p.x - hit.x, p.y - hit.y);
          if (munon > tolCruce || munon >= exactD) continue;
          const mcHit = masCercanoEnPolilinea(hit, ptsHost);
          exactD = munon;
          exact = {
            pos: x.o + (x.remotoEsA ? mcHit.frac : 1 - mcHit.frac) * x.t.L,
            punto: hit,
          };
        }
      }
    }
    for (const o of trazos) {
      const c = conectados.get(o.orden);
      if (!c) continue;
      const mc = masCercanoEnPolilinea(p, o.el.pts || []);
      const tolPar = Math.max(TOL_PUNTO, (o.L || 0) / mPorPx);
      if (mc.dist < tolPar && mc.dist < fuzzyD) {
        fuzzyD = mc.dist;
        fuzzy = { pos: c.pos, punto: p };
      }
    }
    return { exact, fuzzy, fuzzyD };
  };
  const ptsPropios = t.el.pts || [];
  const a = evalTip(
    t.a,
    ptsPropios.length > 1 ? { x: ptsPropios[1][0], y: ptsPropios[1][1] } : null,
  ); // cola: aguas arriba — manda en su nivel
  const b = evalTip(
    t.b,
    ptsPropios.length > 1
      ? { x: ptsPropios[ptsPropios.length - 2][0], y: ptsPropios[ptsPropios.length - 2][1] }
      : null,
  );
  /* Entre difusas de AMBAS puntas manda la MÁS CERCANA (no la cola a ciegas): un ramal
   * dibujado del extremo remoto hacia la intersección tiene su cola en el aire junto a un
   * paralelo (difusa lejana) y su cabeza apoyada en el anfitrión (difusa a 0) — elegir la
   * cola invertía el sentido y el brazo se medía desde el extremo libre (orig. usuario).
   * Empate → la cola, como siempre. Los exactos conservan su jerarquía (flechas). */
  const fuzzyGanadora =
    a.fuzzy && b.fuzzy ? (b.fuzzyD < a.fuzzyD ? b.fuzzy : a.fuzzy) : a.fuzzy || b.fuzzy;
  return a.exact || b.exact || fuzzyGanadora;
}
