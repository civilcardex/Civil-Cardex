import { NETS, allocTributaryNumber, rootTributarioLabel } from './PlanoState.ts';
import type { PlanoRamal, PlanoArea, IPlanoEngineCore } from './PlanoState.ts';
import { _statusMsg } from './ramalMeasure.ts';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { distToPolyline } from '../shared/geometry';
import { esCaja, puedeConectarRamalABajante } from './bajanteRules.ts';
import { angleAtHalfLength } from './drawingAngles.ts';

/**
 * Ej: bajante de 2" + ramal entrante de 3" → 3" (nunca baja: quitar el ramal de 3" la deja
 * en 3"). Nombre del próximo pedazo de tubería: RAF1, RAF2...; si estás dibujando un ramal que cuelga de
 *  otro (tributario) se llama T1RS1 = primer ramal que cuelga de RS1. */
export function _nextLabel(engine: IPlanoEngineCore): string {
  const net = NETS.find((n) => n.id === engine.activeNet);
  const pfx = net ? net.lbl : 'R';
  if (engine.tipoTramo === 'tributario') {
    const padreLabel = rootTributarioLabel(engine.ramales, engine.padreTributario);
    return `T${allocTributaryNumber(engine, padreLabel)}${padreLabel}`;
  }
  const cnt =
    engine._netCounts[engine.activeNet]?.[
      engine.tipoTramo as keyof (typeof engine._netCounts)[string]
    ] || 0;
  return `${pfx}${cnt}`;
}

// Invierte la dirección de un ramal en el sitio: revierte el orden de sus puntos e intercambia
// todo campo simétrico por extremo para que cada uno siga refiriéndose al extremo físico
// correcto después. Las flechas de dirección de flujo (renderRamales.ts, derivadas en vivo de
// pts[0] vs pts[último]) se voltean solas como resultado — no hace falta un campo de dirección
// aparte.
/** Le da la vuelta a un ramal en su sitio: invierte el orden de sus puntos y cambia lo del inicio
 *  por lo del final (accesorios, diámetros). Las flechas de flujo se voltean solas. */
export function reverseRamalEndpoints(ramal: PlanoRamal): void {
  const tmpAcc = ramal.accesorioInicio;
  ramal.accesorioInicio = ramal.accesorioFin;
  ramal.accesorioFin = tmpAcc;
  const tmpDiam = ramal.diametroInicio;
  ramal.diametroInicio = ramal.diametroFin;
  ramal.diametroFin = tmpDiam;
  const tmpApp = ramal.aparatoInicio;
  ramal.aparatoInicio = ramal.aparatoFin;
  ramal.aparatoFin = tmpApp;
  const tmpIniFin = ramal.ini;
  ramal.ini = ramal.fin;
  ramal.fin = tmpIniFin;
  permutarEtiquetasExtremos(ramal);
  ramal.pts.reverse();
}

/** Permuta las posiciones arrastradas de las etiquetas Inicio/Fin (coordenadas de plano) para
 *  que sigan al extremo físico cuando el ramal se invierte.
 *  Ej: { fin: [10,20] } → { ini: [10,20] }. */
export function permutarEtiquetasExtremos(ramal: PlanoRamal): void {
  const ext = ramal.extremosEtiquetas;
  if (!ext) return;
  const tmp = ext.ini;
  ext.ini = ext.fin;
  ext.fin = tmp;
  // No dejar claves con undefined: el objeto se serializa tal cual al guardar el plano.
  if (ext.ini === undefined) delete ext.ini;
  if (ext.fin === undefined) delete ext.fin;
}

/** El punto que queda a la mitad del RECORRIDO de la tubería (no el vértice del medio de la
 *  lista: importa para poner etiquetas centradas en el tubo). */
export function _midpoint(pts: number[][]): [number, number] {
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLens.push(l);
    totalLen += l;
  }
  const half = totalLen / 2;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    if (acc + segLens[i] >= half) {
      const t = segLens[i] > 0 ? (half - acc) / segLens[i] : 0;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
      ];
    }
    acc += segLens[i];
  }
  return [pts[pts.length - 1][0], pts[pts.length - 1][1]];
}

/** Área del polígono en m² reales, según la escala del plano. */
export function _calcPolyArea(engine: IPlanoEngineCore, pts: number[][]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i][0] * pts[j][1];
    area -= pts[j][0] * pts[i][1];
  }
  area = Math.abs(area) / 2;
  const m2 = area * Math.pow((2.54 * engine.scaleM) / 96, 2);
  return +m2.toFixed(2);
}

// El diámetro se guarda como el valor completo del dropdown, p.ej. `1-1/2" — 42.7 mm` (ver el
// selector "Diámetro de ramal" en DrawingElementContextMenu.tsx, que a su vez tiene que
// hacer `.split(' — ')[0]` antes de mostrarlo). Pasar esa cadena completa a diamPulgFromLabel
// dispara su propio manejo de em-dash, que lee la cifra en *mm* después del guion como si
// fueran pulgadas (42.7 en vez de 1.5) — comparar dos números así de inflados y esencialmente
// aleatorios hacía que la elección del "diámetro padre mayor" se viera arbitraria/mal.
/** Parte en pulgadas de una etiqueta de diámetro completa: `1-1/2" — 42.7 mm` → `1-1/2"`. Comparar la etiqueta completa confundía los mm con pulgadas. */
export function inchPartOfDiametro(d: string): string {
  const q = d.indexOf('"');
  return q > 0 ? d.slice(0, q) : d;
}

/** El mayor de dos diámetros, comparados por sus pulgadas reales. */
export function maxDiametroLabel(a: string, b: string): string {
  const va = diamPulgFromLabel(inchPartOfDiametro(a || ''));
  const vb = diamPulgFromLabel(inchPartOfDiametro(b || ''));
  if (!va) return b || a;
  if (!vb) return a || b;
  return vb > va ? b : a;
}

/** Diámetro (dNominal) que debe quedar en un bajante/montante al conectársele ramales: se queda
 *  con el MÁS ANCHO y nunca baja (el agua necesita al menos el hueco del tubo más grueso que le
 *  llega). null = no hace falta cambiar nada.
 *  @param recibeDeIds ids de los ramales (los que le llegan) que le entran;
 *  @returns nuevo dNominal o null. */
export function bumpBajanteToMaxRamal(
  ramales: Array<{ id: string; diametro?: string }>,
  recibeDeIds: string[] | undefined,
  curDNominal: string,
): string | null {
  let maxRam = '';
  for (const rid of recibeDeIds || []) {
    const rr = ramales.find((x) => x.id === rid);
    if (rr?.diametro) maxRam = maxDiametroLabel(maxRam, rr.diametro);
  }
  if (maxRam && diamPulgFromLabel(maxRam) > diamPulgFromLabel(curDNominal || '')) return maxRam;
  return null;
}

/** Cuando cambias el diámetro de UN ramal, el bajante se acomoda al nuevo máximo de sus
 *  conectados: si ya venía siguiendo al máximo, adopta el nuevo; si lo habías puesto más ancho a
 *  mano (oversize), se conserva. null = no hace falta cambiar.
 *  @returns nuevo dNominal o null. */
export function followBajanteToMaxRamal(
  ramales: Array<{ id: string; diametro?: string }>,
  recibeDeIds: string[] | undefined,
  curDNominal: string,
  changedId: string,
  oldLabel: string,
  newLabel: string,
): string | null {
  let maxOthers = '';
  for (const rid of recibeDeIds || []) {
    if (rid === changedId) continue;
    const rr = ramales.find((x) => x.id === rid);
    if (rr?.diametro) maxOthers = maxDiametroLabel(maxOthers, rr.diametro);
  }
  const newMax = maxDiametroLabel(maxOthers, newLabel);
  const oldMax = maxDiametroLabel(maxOthers, oldLabel);
  const curIn = diamPulgFromLabel(curDNominal || '');
  const newIn = diamPulgFromLabel(newMax);
  const oldIn = diamPulgFromLabel(oldMax);
  if (!newIn) return null;
  if (curIn === oldIn) return newIn === curIn ? null : newMax;
  if (newIn > curIn) return newMax;
  return null;
}

/** Descarta el ramal en curso sin guardar nada. */
export function cancelRamal(engine: IPlanoEngineCore): void {
  engine._yeeFlashKey = null;
  engine.activeRamal = null;
  engine._emitStatus(_statusMsg(engine));
  engine.render();
  engine._markDirty();
}

/** Descarta el area en curso sin guardar nada. */
export function cancelArea(engine: IPlanoEngineCore): void {
  engine.activeArea = null;
  engine._emitStatus(_statusMsg(engine));
  engine.render();
}

/** Cierra el poligono del area y guarda su superficie en m2 (min 3 vertices). */
export function finishArea(engine: IPlanoEngineCore): void {
  if (!engine.activeArea || engine.activeArea.pts.length < 3) {
    engine.activeArea = null;
    return;
  }
  const pts = engine.activeArea.pts;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  // PUNTO 4: el borrar ya RENUMERA (compacta) — la creación es el consecutivo siguiente.
  // Numeración POR RED (orig. usuario): cada red lleva su propia serie AREA1..N.
  const netKey = engine.activeNet || '';
  const areaCnt = engine.areas.filter((a) => (a.net || '') === netKey).length + 1;
  const area: PlanoArea = {
    id: 'AR' + Date.now(),
    pts: pts.map((p) => [...p]),
    color: engine.activeArea.color || 'rgba(0,220,229,0.2)33',
    net: engine.activeNet,
    label: 'AREA' + areaCnt,
    labelX: cx,
    labelY: cy,
    labelAngle: 0,
    areaM2: _calcPolyArea(engine, pts),
  };
  engine.areas.push(area);
  engine.activeArea = null;
  engine.selId = area.id;
  engine._emitSelect(area);
  engine._emitStatus(_statusMsg(engine));
  engine.render();
  engine._markDirty();
}

/** Cambia la escala del plano (scaleM (escala metros por pixel): cuántos metros mide cada pixel)
 *  y vuelve a medir la longitud de cada tubería en metros. */
export function setScaleM(engine: IPlanoEngineCore, v: string | number): void {
  engine.scaleM = parseFloat(String(v)) || 0.5;
  engine.ramales.forEach((r) => {
    r.totalL = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x1, y1] = r.pts[i],
        [x2, y2] = r.pts[i + 1];
      r.totalL += engine.pxToM(Math.hypot(x2 - x1, y2 - y1));
    }
    r.totalL = +r.totalL.toFixed(3);
  });
  engine.render();
}

/** Fija la escala de referencia sin tocar las longitudes ya calculadas. */
export function setDefinedScaleM(engine: IPlanoEngineCore, v: string | number): void {
  engine.definedScaleM = parseFloat(String(v)) || 0;
  engine.render();
}

// Ítems 5+6: el ramal receptor toma el MAYOR diámetro de los ramales que llegan a él, y cada
// cambio de diámetro re-dispara el cálculo aguas abajo (suba o baje). Única fuente de la
// regla — la llaman updateElementById (menú, panel, aparatos), finishRamal (creación ya lo
// hace en su herencia) y el path tabla→dibujo. Mutación directa sin snapshots por nodo: el
// caller emite UN snapshot para toda la operación. @param ramales Red actual (motor o
// storage). @param _changedId Reservado (origen del cambio; el recálculo es global).
/** Extremo de descarga segun flujo (san (Sanitaria), ll (Lluvias) y vent (Ventilacion) drenan a la union). */
export function ramalDischargeEnd(r: {
  net?: string;
  pts?: number[][];
  _tribReversed?: boolean;
}): number[] | null {
  if (!r.pts || r.pts.length < 2) return null;
  if ((r.net === 'san' || r.net === 'll' || r.net === 'vent') && r._tribReversed) return r.pts[0];
  return r.pts[r.pts.length - 1];
}

/** Avisa si el ramal sigue aguas abajo del punto (tol 2.0 px, evita falsos receptores). */
export function ramalContinuesPast(
  r: {
    net?: string;
    pts?: number[][];
    _tribReversed?: boolean;
  },
  q: number[],
  tol = 2.0,
): boolean {
  if (!r.pts || r.pts.length < 2) return false;
  const reversed = (r.net === 'san' || r.net === 'll' || r.net === 'vent') && r._tribReversed;
  const seq = reversed ? r.pts.toReversed() : r.pts;
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < seq.length - 1; i++) {
    const l = Math.hypot(seq[i + 1][0] - seq[i][0], seq[i + 1][1] - seq[i][1]);
    segLens.push(l);
    total += l;
  }
  if (total < 1e-9) return false;
  let sMax = -Infinity;
  let acc = 0;
  for (let i = 0; i < seq.length - 1; i++) {
    const [ax, ay] = seq[i];
    const [bx, by] = seq[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq > 1e-12) {
      const t = Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / lenSq));
      const px = ax + t * dx;
      const py = ay + t * dy;
      if (Math.hypot(q[0] - px, q[1] - py) < tol) sMax = Math.max(sMax, acc + t * segLens[i]);
    }
    acc += segLens[i];
  }
  return sMax >= 0 && total - sMax > tol;
}
/** Recalcula receptores como el mayor de sus alimentadores actuales, hasta punto fijo.
 *  Ej: un colector que recibe ramales de 3" y 2" sube a 3"; si su receptor entra en cadena,
 *  el siguiente también se revisa (hasta 20 pasadas o estabilidad). */
export function recomputeDownstreamDiameters(
  ramales: Array<{
    id: string;
    net: string;
    pts?: number[][];
    diametro?: string;
    mergesFrom?: string[];
    _tribReversed?: boolean;
  }>,
  _changedId: string,
): void {
  const TOL = 2.0;
  const byId = new Map(ramales.map((r) => [r.id, r]));
  // Pares hermanos de un mismo split: no son alimentador/receptor entre sí.
  const mergeSiblingPairs = new Set<string>();
  for (const r of ramales) {
    if (r.mergesFrom) mergeSiblingPairs.add(r.mergesFrom.toSorted().join('|'));
  }
  const dischargeEnd = (r: (typeof ramales)[number]): number[] | null => ramalDischargeEnd(r);
  // ¿R continúa aguas abajo del punto Q (en su dirección de flujo)? Sin esto, un tributario
  // que descarga justo en el extremo FINAL de un tramo lo marcaría como receptor y el tramo
  // aguas arriba subiría de diámetro con un caudal que en realidad sigue por otro lado.
  const continuesPast = (r: (typeof ramales)[number], q: number[]): boolean =>
    ramalContinuesPast(r, q, TOL);
  // Alimentadores geométricos de R: ramales cuya descarga toca el cuerpo de R en un punto
  // desde el cual R TODAVÍA continúa aguas abajo (redes de recolección san/ll/vent — en
  // presión manda mergesFrom + guards de nodo).
  const geometricFeedersOf = (r: (typeof ramales)[number]): Array<(typeof ramales)[number]> => {
    if (r.net !== 'san' && r.net !== 'll' && r.net !== 'vent') return [];
    if (!r.pts || r.pts.length < 2) return [];
    const out: Array<(typeof ramales)[number]> = [];
    for (const f of ramales) {
      if (f.id === r.id || f.net !== r.net) continue;
      if (!f.diametro) continue;
      if (mergeSiblingPairs.has([f.id, r.id].sort().join('|'))) continue;
      const end = dischargeEnd(f);
      if (!end) continue;
      if (distToPolyline(end, r.pts) < TOL && continuesPast(r, end)) out.push(f);
    }
    return out;
  };
  for (let pass = 0; pass < 20; pass++) {
    let touched = false;
    for (const r of ramales) {
      if (!r.pts || r.pts.length < 2) continue;
      let want = '';
      if (r.mergesFrom) {
        for (const pid of r.mergesFrom) {
          const p = byId.get(pid);
          if (p?.diametro) want = maxDiametroLabel(want, p.diametro);
        }
      } else {
        for (const f of geometricFeedersOf(r)) want = maxDiametroLabel(want, f.diametro || '');
      }
      if (want && want !== (r.diametro || '')) {
        r.diametro = want;
        touched = true;
      }
    }
    if (!touched) break;
  }
}

/** Resultado de asociar los extremos de un ramal recién creado a bajantes. */
interface AssocBajanteResult {
  /** La guard central rechazó la conexión: el caller debe retirar el trazo y alertar. */
  rejected: boolean;
  /** Llegó al CENTRO de una caja: sin propagación de diámetros. */
  llegaACaja: boolean;
  /** Alerta a mostrar si `rejected` (una sola: la primera infracción). */
  alert?: { title: string; msg: string };
}

/** Asocia los extremos de un ramal NUEVO a bajantes (llegada → fin + recibeDeIds; inicio → ini + alimentaIds) con la guard central y la regla de diámetros por dirección (el que SALE adopta el dNominal; el que LLEGA conserva). Lo comparten finishRamal y las creaciones desde línea guía. */
export function asociarRamalABajantes(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  diametroBornDefault: boolean,
): AssocBajanteResult {
  let llegaACaja = false;
  let alert: AssocBajanteResult['alert'];
  let rejected = false;
  if (!r.pts || r.pts.length < 2) return { rejected, llegaACaja };
  const TOLLERANCE = 0.5;
  const lastIdx = r.pts.length - 1;
  const lvl = engine.nivelActual?.label ?? '';
  const displacedFantasmaIds = new Set(
    (engine.getBajantesFantasma?.() ?? [])
      .filter((b) => {
        const disp = b.desplazamientos?.[lvl];
        return !!disp && (Math.abs(disp.dx) > 0.5 || Math.abs(disp.dy) > 0.5);
      })
      .map((b) => b.id),
  );
  for (const epIdx of [0, lastIdx]) {
    const isArrival = epIdx === lastIdx;
    const ep = r.pts[epIdx];
    // Candidatos por distancia (la tolerancia cubre el radio del símbolo; en CAJAS el
    // _circ es la semidiagonal del cuadro — la asociación usa el SEMILADO para no alcanzar
    // elementos vecinos y acabar validando el trazo contra el bajante equivocado).
    const cands = engine.bajantes.filter((b) => {
      if (b.net !== r.net || engine._hiddenNets.has(b.net)) return false;
      // El canal NUNCA es candidato (orig. usuario): su _circ cubre media longitud — sin esta
      // exclusión, cualquier extremo dentro de su zona se "autoconectaba" al canal a distancia
      // y el canal (tratado como bajante) se llenaba hasta disparar "Bajante completo". La
      // relación ramal↔canal vive en esCanalId, no en recibeDeIds/alimentaIds del canal.
      if (b.tipo === 'canal') return false;
      const circ = b._circ?.r || 8 * engine.zoom;
      const rimTol = (esCaja(b) ? circ / Math.SQRT2 : circ) / (engine.zoom || 1) + TOLLERANCE;
      if (displacedFantasmaIds.has(b.id)) {
        const disp = b.desplazamientos?.[lvl];
        const bx = b.x + (disp?.dx || 0);
        const by = b.y + (disp?.dy || 0);
        return Math.hypot(bx - ep[0], by - ep[1]) < rimTol;
      }
      return Math.hypot(b.x - ep[0], b.y - ep[1]) < rimTol;
    });
    // Elegir el PRIMER candidato cuya guard central acepte el trazo — con cajas y vecinos
    // en el mismo punto, el primer candidato por orden de array puede rechazar (p.ej. un
    // montante que no admite tributarios) mientras el correcto (la caja) sí lo hace.
    let baj: (typeof engine.bajantes)[number] | undefined;
    let firstCheck: ReturnType<typeof puedeConectarRamalABajante> | null = null;
    for (const c of cands) {
      if (c.recibeDeIds.includes(r.id) || c.alimentaIds?.includes(r.id)) {
        baj = c;
        break;
      }
      const chk = puedeConectarRamalABajante(c, r, isArrival ? 'recibe' : 'alimenta');
      if (chk.ok) {
        baj = c;
        break;
      }
      if (!firstCheck) firstCheck = chk;
    }
    if (!baj) {
      // Regla central: misma red + tope de asociaciones (2 bajante / 1 caja) — antes de
      // escribir cualquier campo (ítems 1/9). Rechazo = NO se crea el trazo: la alerta
      // saliendo y el ramal quedando dibujado igualmente era el estado inválido.
      if (cands.length > 0) {
        if (firstCheck?.title && firstCheck.msg)
          alert = { title: firstCheck.title, msg: firstCheck.msg };
        rejected = true;
        break;
      }
      continue;
    }
    if (baj.recibeDeIds.includes(r.id) || baj.alimentaIds?.includes(r.id)) continue;
    // Diámetro según cómo se dibuja (orig. usuario): el ramal que SALE del bajante
    // (nace en pts[0]) adopta el dNominal del bajante; si el bajante aún no tiene, toma
    // el del ramal. El ramal que LLEGA conserva su diámetro y empuja al bajante al mayor
    // (nunca baja) — pero si nació sin diámetro explícito (default/empty), adopta el del
    // bajante, de modo que la Y doble converja sin alerta falsa.
    // CAJAS: sin adopción/empuje de diámetro — su dNominal se maneja por menú y no
    // participan en propagación (orig. usuario). Llegada a caja marca la bandera que
    // desactiva más abajo herencia y propagación de diámetros.
    const bornSinDiam = !r.diametro || diametroBornDefault;
    if (esCaja(baj)) {
      if (isArrival) llegaACaja = true;
    } else if (isArrival) {
      if (bornSinDiam && baj.dNominal) r.diametro = baj.dNominal;
    } else if (baj.dNominal) {
      r.diametro = baj.dNominal;
    } else if (r.diametro) {
      baj.dNominal = r.diametro;
    }
    // 14.2 Y doble: laterales must be same diam (solo llegadas — 2 ramales que descargan).
    // Las cajas admiten N entradas y no son una Y física: el chequeo no aplica.
    if (isArrival && !esCaja(baj) && baj.recibeDeIds.length === 1) {
      const existing = engine.ramales.find((x) => x.id === baj.recibeDeIds[0]);
      if (existing && existing.diametro && r.diametro) {
        const p1 = diamPulgFromLabel(existing.diametro);
        const p2 = diamPulgFromLabel(r.diametro);
        if (p1 > 0 && p2 > 0 && Math.abs(p1 - p2) > 0.01) {
          alert = {
            title: 'Diámetros no compatibles',
            msg: 'Los dos ramales que llegan a un mismo bajante (Y doble) deben tener el mismo diámetro en sus brazos laterales.',
          };
          rejected = true;
          break;
        }
      }
    }
    const bajCode = baj.code || baj.id;
    if (isArrival) {
      baj.recibeDeIds.push(r.id);
      r.fin = bajCode;
      if (!r.labelMoved) r.labelAngle = angleAtHalfLength(r.pts);
      // El bajante sigue al MAYOR de sus llegadores — nunca queda por debajo (misma regla
      // que bumpConnectedBajantes al editar).
      if (!esCaja(baj)) {
        const bumped = bumpBajanteToMaxRamal(engine.ramales, baj.recibeDeIds, baj.dNominal || '');
        if (bumped) baj.dNominal = bumped;
      }
    } else {
      if (!baj.alimentaIds) baj.alimentaIds = [];
      baj.alimentaIds.push(r.id);
      r.ini = bajCode;
      // PUNTO 6 (orig. usuario): etiqueta PARALELA al trazo al asociar — sin tocar las
      // etiquetas movidas a mano por el usuario.
      if (!r.labelMoved) r.labelAngle = angleAtHalfLength(r.pts);
      // PUNTO 1 (orig. usuario): ramal que SALE de una CAJA — recortar el tramo interno al
      // BORDE de la caja, siguiendo la dirección que dibujó el usuario (sin mover el inicio
      // al punto medio del lado). Caja exterior = cuadro de 100 cm: semilado en px de plano.
      if (esCaja(baj)) {
        const next = r.pts[epIdx + 1] || r.pts[epIdx - 1];
        if (next) {
          const dx = next[0] - baj.x;
          const dy = next[1] - baj.y;
          const len = Math.hypot(dx, dy);
          if (len > 0.001) {
            const half = engine.cmToPlanePx(100) / 2;
            const ux = dx / len;
            const uy = dy / len;
            const t = half / Math.max(Math.abs(ux), Math.abs(uy));
            if (t < len) r.pts[epIdx] = [baj.x + ux * t, baj.y + uy * t];
          }
        }
      }
    }
  }
  return { rejected, llegaACaja, alert };
}
