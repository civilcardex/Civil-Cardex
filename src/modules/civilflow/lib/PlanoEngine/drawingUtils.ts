import { NETS, allocTributaryNumber, rootTributarioLabel } from './PlanoState.ts';
import type { PlanoRamal, PlanoArea, IPlanoEngineCore } from './PlanoState.ts';
import { _statusMsg } from './ramalMeasure.ts';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { distToPolyline, proyectarEnSegmento } from '../shared/geometry';
import { esCaja } from './bajanteRules.ts';
import { resolverDestinoBajante } from './ramalBajanteLink.ts';
import { esGabinete } from './nodeTypes.ts';
import { angleAtHalfLength } from './drawingAngles.ts';

/** Nombre del próximo rótulo de la red activa: `<prefijo><n>` para ramales
 *  (RAF1, RAF2…) o `T<n><padre>` para un tributario, para que cada trazo nazca
 *  con su serie. Ej: padre RS1 con número 1 → 'T1RS1'. */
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
/** Le da la vuelta a un ramal en su sitio: invierte sus puntos y permuta
 *  inicio/fin (accesorios, diámetros, aparatos, ini/fin y rótulos arrastrados),
 *  para que cada dato siga en su extremo físico. Ej: [[0,0],[10,0]] queda [[10,0],[0,0]]. */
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

/** Punto a mitad del recorrido total de la tubería (no el vértice central de
 *  la lista), para centrar etiquetas sobre el tubo.
 *  Ej: [[0,0],[30,0],[30,40]] (70 de recorrido) → [30,5]. */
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

/** Área del polígono en m² reales según la escala del plano, para rotular
 *  superficies verdaderas y no en píxeles del dibujo.
 *  Ej: cuadrado 96×96 con scaleM (escala metros por pixel) 0.5 → 1.61 m². */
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

/** El mayor de dos diámetros comparados por sus pulgadas reales, para elegir
 *  el tubo más ancho sin que los mm de la etiqueta lo confundan.
 *  Ej: maxDiametroLabel('2"', '3"') → '3"'. */
export function maxDiametroLabel(a: string, b: string): string {
  const va = diamPulgFromLabel(inchPartOfDiametro(a || ''));
  const vb = diamPulgFromLabel(inchPartOfDiametro(b || ''));
  if (!va) return b || a;
  if (!vb) return a || b;
  return vb > va ? b : a;
}

/** Diámetro que debe quedar en un bajante/montante al conectársele ramales: el
 *  más ancho, nunca baja, porque el hueco debe igualar al tubo más grueso que llega.
 *  Ej: bajante 2" que recibe uno de 3" → '3"'.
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

/** Al cambiar el diámetro de UN ramal, acomoda el bajante al nuevo máximo de sus conectados: sigue al máximo anterior o sube si el nuevo lo supera, y conserva un ancho mayor puesto a mano.
 *  Ej: otros en 2", cambio 3"→4" y bajante en 3" → '4"'.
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

/** Descarta el ramal en curso sin guardarlo: deja activeRamal en null, repinta
 *  y marca el plano como cambiado, para que el trazo cancelado no quede a medias.
 *  Ej: cancelar un ramal recién empezado no lo agrega a la lista de ramales. */
export function cancelRamal(engine: IPlanoEngineCore): void {
  engine._yeeFlashKey = null;
  engine.activeRamal = null;
  engine._emitStatus(_statusMsg(engine));
  engine.render();
  engine._markDirty();
}

/** Descarta el área en curso sin guardarla: deja activeArea en null, repinta
 *  y avisa el estado, para que el polígono cancelado no quede a medias.
 *  Ej: cancelar antes de cerrar deja areas sin esa área. */
export function cancelArea(engine: IPlanoEngineCore): void {
  engine.activeArea = null;
  engine._emitStatus(_statusMsg(engine));
  engine.render();
}

/** Cierra el polígono del área en curso y lo guarda con su superficie en m²
 *  (mínimo 3 vértices; con menos lo descarta), rotulándola AREA<n> según su red.
 *  Ej: cerrar la primera área de una red la deja como AREA1 y seleccionada. */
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

/** Cambia la escala del plano (scaleM (escala metros por pixel)) y recalcula
 *  en metros la longitud de cada ramal, para que las medidas sigan a la escala.
 *  Ej: setScaleM(engine, 0.5) fija 0.5 y remide todos los ramales. */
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

/** Fija la escala de referencia sin recalcular las longitudes ya guardadas,
 *  para cambiar la referencia sin alterar medidas existentes.
 *  Ej: setDefinedScaleM(engine, 2) guarda 2 y repinta, sin tocar totalL. */
export function setDefinedScaleM(engine: IPlanoEngineCore, v: string | number): void {
  engine.definedScaleM = parseFloat(String(v)) || 0;
  engine.render();
}

// Ítems 5+6: el ramal receptor toma el MAYOR diámetro de los ramales que llegan a él, y cada
// cambio de diámetro re-dispara el cálculo aguas abajo (suba o baje). Única fuente de la
// regla — la llaman updateElementById (menú, panel, aparatos), finishRamal (creación ya lo
// hace en su herencia) y el path tabla→dibujo. Mutación directa sin snapshots por nodo: el
// caller emite UN snapshot para toda la operación.
/** Extremo de descarga según flujo, para calcular receptores desde el sitio correcto: en san (Sanitaria), ll (Lluvias) y vent (Ventilacion) con _tribReversed (flag de flujo invertido en tributario) manda el primer punto; si no, el último.
 *  Ej: tributario invertido [[0,0],[10,0]] → [0,0]. */
export function ramalDischargeEnd(r: {
  net?: string;
  pts?: number[][];
  _tribReversed?: boolean;
}): number[] | null {
  if (!r.pts || r.pts.length < 2) return null;
  if ((r.net === 'san' || r.net === 'll' || r.net === 'vent') && r._tribReversed) return r.pts[0];
  return r.pts[r.pts.length - 1];
}

/** Avisa si el ramal sigue aguas abajo del punto consultado (tolerancia 2.0
 *  por defecto), para no marcar como receptor un tramo que entrega justo ahí.
 *  Ej: punto sobre una línea de 20 a 5 del inicio → true. */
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
    const pr = proyectarEnSegmento(q, seq[i], seq[i + 1]);
    if (pr && pr.dist < tol) sMax = Math.max(sMax, acc + pr.t * segLens[i]);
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

/** Resultado de asociar los extremos de un ramal recién creado a bajantes:
 *  rechazo de la guard central, llegada a caja/gabinete y alerta a mostrar.
 *  Ej: `{ rejected: true, llegaACaja: false, alert: {...} }`. */
interface AssocBajanteResult {
  /** La guard central rechazó la conexión: el caller debe retirar el trazo y alertar. */
  rejected: boolean;
  /** Llegó al final del ramal a una caja o gabinete: sin propagación de diámetros. */
  llegaACaja: boolean;
  /** Alerta a mostrar si `rejected` (una sola: la primera infracción). */
  alert?: { title: string; msg: string };
}

/** Asocia un ramal NUEVO a bajantes con la guard central: llegada → fin + recibeDeIds (ramales que llegan al bajante); inicio → ini + alimentaIds (ramales que salen del bajante).
 *  El que sale adopta el dNominal del bajante si lo hay; el que llega conserva el suyo salvo que nazca sin diámetro explícito.
 *  Ej: ramal que nace en un bajante con dNominal '2"' → ini con su código y diámetro '2"'. */
export function asociarRamalABajantes(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  diametroBornDefault: boolean,
): AssocBajanteResult {
  let llegaACaja = false;
  let alert: AssocBajanteResult['alert'];
  let rejected = false;
  if (!r.pts || r.pts.length < 2) return { rejected, llegaACaja };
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
    const {
      bajante: baj,
      primerRechazo: firstCheck,
      hayCandidatos,
    } = resolverDestinoBajante(engine, r, ep, isArrival, displacedFantasmaIds, lvl);
    if (!baj) {
      // Regla central: misma red + tope de asociaciones (2 bajante / 1 caja) — antes de
      // escribir cualquier campo (ítems 1/9). Rechazo = NO se crea el trazo: la alerta
      // saliendo y el ramal quedando dibujado igualmente era el estado inválido.
      if (hayCandidatos) {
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
    /* Cajas y GABINETES no participan en herencia/empuje de diámetro (ped. usuario):
     * el ramal conserva el suyo y el nodo no se toca. */
    const sinDiam = esCaja(baj) || esGabinete(baj);
    if (sinDiam) {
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
    if (isArrival && !sinDiam && baj.recibeDeIds.length === 1) {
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
      if (!sinDiam) {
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
