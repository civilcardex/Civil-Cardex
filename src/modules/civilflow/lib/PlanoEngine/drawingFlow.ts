import type { PlanoRamal } from './PlanoState.ts';
import { pointToSegmentDist } from './HitTester.ts';
import { distToPolyline } from '../shared/geometry';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { permutarEtiquetasExtremos, ramalContinuesPast } from './drawingUtils.ts';
import { sanFeederMinMsg } from '../../utils/sanitaryDiamCompat.ts';
import { FUENTE_TIPOS, REDES_PRESION } from './nodos';

/** Propaga el diámetro editado a toda la araña aguas abajo en af (Agua Fria), ac (Agua Caliente), gas (Gas) y rci (Red Contra Incendio): los vecinos con diámetro menor o vacío lo reciben; jamás baja ni toca aguas arriba.
 *  Ej: subir RAF1 a 1/2" sube solo a los vecinos que llevaban menos o nada, y devuelve true. */
export function convergirDiametroNodoPresion(
  ramales: Array<{
    id: string;
    net?: string;
    pts?: number[][];
    diametro?: string;
    _tribReversed?: boolean;
    mergesFrom?: string[];
  }>,
  ramalId: string,
): boolean {
  const r = ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return false;
  if (!REDES_PRESION.has(r.net || '')) return false;
  const newIn = r.diametro ? diamPulgFromLabel(r.diametro) : 0;
  if (newIn <= 0) return false;
  const TOL = 2.0;
  const ptEnCuerpo = (pts: number[][], pt: number[]): boolean => {
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0],
        ay = pts[i][1],
        bx = pts[i + 1][0],
        by = pts[i + 1][1];
      const dx = bx - ax,
        dy = by - ay,
        len2 = dx * dx + dy * dy;
      if (len2 < 1e-9) continue;
      const t = ((pt[0] - ax) * dx + (pt[1] - ay) * dy) / len2;
      if (t <= 0 || t >= 1) continue;
      if (Math.hypot(pt[0] - (ax + t * dx), pt[1] - (ay + t * dy)) < TOL) return true;
    }
    return false;
  };
  // Candidatos con origen en MI destino: con UNO solo es la salida inequívoca del flujo y
  // converge (continuación extremo-extremo, aunque doble en ángulo); con VARIOS la unión
  // reparte — solo la continuación de mi LÍNEA sube (colinealidad llegada/salida ≥0.9,
  // umbral ~25° de esContinuacion en aparatosPresion, o mergesFrom me lista como anfitrión).
  // Las hermanas laterales nacidas en la misma unión (T perpendicular, imagen usuario
  // 2026-10-14: RAF2 baja de la T) NO son continuación y conservan su diámetro — la
  // convergencia va solo en el sentido en que se propagan los aparatos.
  // Conteo TOPOOLÓGICO (vecinos con origen en mi destino cuyo diámetro podría subir):
  // un vecino SIN diámetro (oIn=0) también cuenta — si se excluye, la unión "continuación
  // sin diámetro + lateral diametrada" ve un único candidato y la lateral sube sin el
  // chequeo de continuación (dependería del estado transitorio del tercer tramo).

  let changed = false;
  // Doctrina ARAÑA COMPLETA (2026-10-22, ped. usuario tras varias iteraciones): el diámetro
  // seleccionado se propaga a TODA la araña conectada aguas abajo — continuaciones, brazos
  // laterales y tramos partidos; cada pieza con diámetro distinto lo recibe, sin filtros
  // colineales ni de tamaño: la araña queda uniforme. Aguas arriba queda fuera por la
  // dirección (solo conectan piezas que NACEN en mi destino o sobre mi cuerpo).
  const pendientes: string[] = [ramalId];
  const procesados = new Set<string>();
  const diámetroSemilla = r.diametro || '';
  const seleccionadoIn = diamPulgFromLabel(diámetroSemilla);
  while (pendientes.length > 0) {
    const id = pendientes.shift() as string;
    if (procesados.has(id)) continue;
    procesados.add(id);
    const s = ramales.find((x) => x.id === id);
    if (!s || !s.pts || s.pts.length < 2) continue;
    const destino = s._tribReversed ? s.pts[0] : s.pts[s.pts.length - 1];
    for (const o of ramales) {
      if (o.id === id || o.net !== s.net || !o.pts || o.pts.length < 2) continue;
      if (procesados.has(o.id)) continue;
      const origen = o._tribReversed ? o.pts[o.pts.length - 1] : o.pts[0];
      const enDestino = Math.hypot(origen[0] - destino[0], origen[1] - destino[1]) < TOL;
      const enCuerpo = ptEnCuerpo(s.pts, origen);
      if (!enDestino && !enCuerpo) continue;
      // Asigna SOLO cuando el actual es menor que el seleccionado (o no tiene): «jamás baja».
      // RECORRE siempre la araña conectada — el corte aquí era lo que dejaba media araña sin
      // propagar (orig. usuario: arañas grandes «llegan a un punto y no se propagan»).
      const oIn = o.diametro ? diamPulgFromLabel(o.diametro) : 0;
      if ((o.diametro || '') !== diámetroSemilla && (!(oIn > 0) || oIn < seleccionadoIn)) {
        o.diametro = diámetroSemilla;
        changed = true;
      }
      pendientes.push(o.id);
    }
  }
  return changed;
}

/** En san (Sanitaria), un receptor no puede quedar menor que el mayor alimentador directo (ramal o tributario; un tributario receptor solo recibe de tributarios), para que aguas abajo nunca baje frente a quien le descarga.
 *  Ej: receptor en 2" alimentado por uno de 3" sobre su cuerpo, y él continúa → { ok: false, msg }. */
export function sanReceptorDiametroPermitido(
  ramales: Array<{
    id: string;
    net?: string;
    tipo?: string;
    pts?: number[][];
    _tribReversed?: boolean;
    diametro?: string;
    label?: string;
    fin?: string;
    mergesFrom?: string[];
  }>,
  ramalId: string,
  newLabel: string,
): { ok: boolean; msg?: string } {
  const r = ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return { ok: true };
  const newIn = newLabel ? diamPulgFromLabel(newLabel) : 0;
  if (newIn <= 0) return { ok: true };
  const TOL = 2.0;
  const mergeSiblingPairs = new Set<string>();
  for (const q of ramales) {
    if (q.mergesFrom) mergeSiblingPairs.add(q.mergesFrom.toSorted().join('|'));
  }
  let maxFeeder = 0;
  let feederLbl = '';
  for (const o of ramales) {
    // Alimentadores: ramales Y tributarios, con la regla de dirección — un receptor
    // TRIBUTARIO solo recibe de otros tributarios (un ramal nunca alimenta a un tributario).
    if (o.id === ramalId || o.net !== r.net || (o.tipo !== 'ramal' && o.tipo !== 'tributario'))
      continue;
    if (r.tipo === 'tributario' && o.tipo === 'ramal') continue;
    if (!o.pts || o.pts.length < 2) continue;
    if (mergeSiblingPairs.has([o.id, ramalId].sort().join('|'))) continue;
    const oIn = o.diametro ? diamPulgFromLabel(o.diametro) : 0;
    if (oIn <= 0) continue;
    // Destino de flujo del candidato sobre mi cuerpo: me descarga — pero solo si YO
    // continúo aguas abajo de ese punto. Si la unión cae en mi extremo FINAL (yo entrego
    // ahí, no recibo), el candidato no me alimenta y no restringe: el trazo que llega a
    // otro queda vacío y después sí puede fijar un diámetro menor (orig. usuario).
    const oDest = o._tribReversed ? o.pts[0] : o.pts[o.pts.length - 1];
    if (distToPolyline(oDest, r.pts) >= TOL) continue;
    if (!ramalContinuesPast(r, oDest, TOL)) continue;
    // Si el candidato declara `fin` hacia OTRO elemento (bajante u otro ramal), su flujo va
    // allá, no a mí (co-sumideros al mismo bajante, continuación tipeada) — no me alimenta.
    const oFin = o.fin || '';
    if (oFin && oFin !== r.id && oFin !== r.label) continue;
    if (oIn > maxFeeder) {
      maxFeeder = oIn;
      feederLbl = o.label || o.id;
    }
  }
  if (maxFeeder > 0 && newIn < maxFeeder) {
    return { ok: false, msg: sanFeederMinMsg(feederLbl, maxFeeder) };
  }
  return { ok: true };
}

/** En san (Sanitaria), una tubería que recibe nunca queda más angosta que la
 *  más ancha que le entrega: si subiste una alimentadora, el receptor sube con
 *  ella o se avisa. Ej: receptor a 2" con alimentador directo de 3" → no permitido. */
export function sanDiametroPermitido(
  ramales: Parameters<typeof sanReceptorDiametroPermitido>[0],
  ramalId: string,
  newLabel: string,
): { ok: boolean; msg?: string } {
  return sanReceptorDiametroPermitido(ramales, ramalId, newLabel);
}

/** Invierte el sentido de la tubería: voltea pts y permuta inicio/fin de accesorios,
 *  diámetros, aparatos, ini/fin y reindexa accMed (los vértices interiores cambian de orden).
 *  Ej: un ramal dibujado bajante→aparato queda aparato→bajante con SU accesorio de inicio. */
export function flipRamalFlow(ram: PlanoRamal): void {
  ram.pts = ram.pts.toReversed();
  const tmpAcc = ram.accesorioInicio;
  ram.accesorioInicio = ram.accesorioFin;
  ram.accesorioFin = tmpAcc;
  const tmpDiam = ram.diametroInicio;
  ram.diametroInicio = ram.diametroFin;
  ram.diametroFin = tmpDiam;
  const tmpApp = ram.aparatoInicio;
  ram.aparatoInicio = ram.aparatoFin;
  ram.aparatoFin = tmpApp;
  const tmpIniFin = ram.ini;
  ram.ini = ram.fin;
  ram.fin = tmpIniFin;
  // Las posiciones arrastradas de las etiquetas son simétricas: sin permutarlas el texto cambia
  // de extremo pero se sigue pintando en el sitio viejo.
  permutarEtiquetasExtremos(ram);
  // Las claves accMed se desplazan porque los vértices interiores se reindexan con el nuevo
  // orden.
  if (ram.accMed) {
    const oldMed = ram.accMed;
    const len = ram.pts.length;
    const newMed: Record<string, string> = {};
    for (const [k, v] of Object.entries(oldMed)) {
      const m = k.match(/^accMed(\d+)$/);
      if (!m) continue;
      const oldIdx = parseInt(m[1], 10);
      const newIdx = len - 1 - oldIdx;
      newMed[`accMed${newIdx}`] = v;
    }
    ram.accMed = newMed;
  }
}

// ————— Helpers compartidos de dirección de flujo (ítems 2, 5, 12, 13) —————

/** ¿Este extremo ya lo ocupa otra tubería de la misma red, de punta a punta o
 *  apoyado sobre su cuerpo a menos de 0.5? Sirve para no enganchar dos trazos
 *  al mismo hueco. Ej: punta a 0.3 del cuerpo de otro ramal → true. */
function ramalExtremoOcupado(
  ramales: Array<{ id: string; net?: string; pts?: number[][] }>,
  ramal: { id: string; net?: string },
  epPt: number[],
): boolean {
  const TOL = 0.5;
  for (const other of ramales) {
    if (other.id === ramal.id || other.net !== ramal.net) continue;
    const pts = other.pts;
    if (!pts || pts.length < 2) continue;
    if (Math.hypot(pts[0][0] - epPt[0], pts[0][1] - epPt[1]) < TOL) return true;
    if (Math.hypot(pts[pts.length - 1][0] - epPt[0], pts[pts.length - 1][1] - epPt[1]) < TOL)
      return true;
    for (let i = 0; i < pts.length - 1; i++) {
      if (
        pointToSegmentDist(epPt[0], epPt[1], pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <
        TOL
      )
        return true;
    }
  }
  return false;
}

/** ¿La punta quedó enganchada a otra tubería o a un bajante de la misma red
 *  (incluidos sus desplazamientos de piso)? Sirve para detectar extremos que
 *  ya pertenecen a algo. Ej: punta a 0.3 de un bajante de la misma red → true. */
export function extremoEntrelazado(
  ramales: Array<{ id: string; net?: string; pts?: number[][] }>,
  bajantes: Array<{
    net?: string;
    x: number;
    y: number;
    desplazamientos?: Record<string, { dx?: number; dy?: number }>;
  }>,
  ramal: { id: string; net?: string },
  epPt: number[],
): boolean {
  const TOL = 0.5;
  if (ramalExtremoOcupado(ramales, ramal, epPt)) return true;
  for (const b of bajantes) {
    if (b.net !== ramal.net) continue;
    if (Math.hypot(b.x - epPt[0], b.y - epPt[1]) < TOL) return true;
    for (const d of Object.values(b.desplazamientos || {})) {
      if (Math.hypot(b.x + (d.dx || 0) - epPt[0], b.y + (d.dy || 0) - epPt[1]) < TOL) return true;
    }
  }
  return false;
}

/** ¿El aparato quedó en un extremo donde no puede estar? En af (Agua Fria),
 *  ac (Agua Caliente) y gas (Gas) va donde termina el flujo (o tocando una
 *  fuente de su red), no a mitad del cuerpo ni del lado de entrada. Ej: lavamanos al inicio de un ramal af sin fuente tocando ahí → true. */
export function aparatoEnExtremoInvalido(
  ramales: Array<{ id: string; net?: string; pts?: number[][] }>,
  bajantes: Array<{
    net?: string;
    tipo?: string;
    x: number;
    y: number;
    desplazamientos?: Record<string, { dx?: number; dy?: number }>;
  }>,
  r: {
    id: string;
    net?: string;
    pts?: number[][];
    _tribReversed?: boolean;
    aparatoInicio?: string;
    aparatoFin?: string;
  },
  lvl?: string,
): boolean {
  if (r.net !== 'af' && r.net !== 'ac' && r.net !== 'gas') return false;
  const pts = r.pts;
  if (!pts || pts.length < 2) return false;
  const sinFuentes = (bajantes || []).filter((b) => !FUENTE_TIPOS.has(b.tipo || ''));
  const tocaFuente = (pt: number[]): boolean =>
    (bajantes || []).some((b) => {
      if (!FUENTE_TIPOS.has(b.tipo || '') || b.net !== r.net) return false;
      const d = (lvl && b.desplazamientos?.[lvl]) || {};
      return Math.hypot((b.x ?? 0) + (d.dx || 0) - pt[0], (b.y ?? 0) + (d.dy || 0) - pt[1]) < 0.5;
    });
  const bad = (pt: number[], app: string | undefined) =>
    Boolean(app) &&
    !tocaFuente(pt) &&
    (extremoEntrelazado(ramales, sinFuentes, r, pt) ||
      !flowEndsAt({ pts, _tribReversed: r._tribReversed }, pt, 0.5));
  return bad(pts[0], r.aparatoInicio) || bad(pts[pts.length - 1], r.aparatoFin);
}

import { flowEndsAt } from './flowChecks.ts';
export {
  flowVecAt,
  flowEndsAt,
  flowStartsAt,
  sameNetGroupNet,
  ventSanAngleOk,
  ramalFlowDirectionCheck,
} from './flowChecks.ts';
export { codoPolarityOk, ventFlowsIntoJunction, flowDirectionOkAt } from './flowChecks.ts';
export { pointOnRamalSegment } from './flowChecks.ts';
export { propagarSanDiametroAguasAbajo } from './sanDiameterFlow.ts';
