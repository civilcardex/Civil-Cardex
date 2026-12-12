import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { loadFromStorage, saveToStorage } from '../../services/storageService.ts';
import { HYDRO_DATA_STORAGE_KEY } from '../../constants/storage-keys.ts';
import { _midpoint, maxDiametroLabel } from './PlanoEngineDrawing.ts';
import { _firstSegmentAngle } from './drawingAngles.ts';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { type HidroDataEntry } from './deleteCascade.ts';
import { devError } from '../../../../utils/devError.ts';
import { distToSegment, proyectarEnSegmento } from '../shared/geometry.ts';
import { clasificaBrazoBorrado } from './yeeBranchRole.ts';

/** Borrado de yee doble y de grupos de split (tubería partida al llegarle otra): qué pedazos se
 * borran juntos según mergesFrom (genealogía del split: anfitrión + entrantes) y cuándo el hueco
 * de una yee doble se tapa. Ej: borrar una mitad de un ramal partido borra las dos mitades y la
 * rama que lo partió. */

// Ítem 9/v2: borrar una MITAD de un ramal dividido (no la rama entrante) debe borrar TODA la
// división — las dos mitades colineales + la rama que la partió. Si solo se borra una mitad,
// quedan restos de la línea dividida y el usuario tiene que borrar dos veces. La rama entrante
// (mergesFrom[1]) NO se expande: borrarla re-une las mitades (comportamiento actual).
// Excepción yee doble: los ramales del brazo principal de una yee doble se borran individualmente
// (el símbolo persiste), no como cluster — ver isYeeDobleInvolved.
// ponytail: transitive closure — chain A-D1-D2 shares same logical ramal, deleting any half deletes whole cluster
/** Ramales que se borran junto al indicado cuando es una mitad de una tubería partida al llegarle
 * otra: las dos mitades colineales + la rama que la partió, unidas por mergesFrom (genealogía
 * del split: anfitrión + entrantes); las yees dobles se borran de a un brazo. Ej: ramal partido
 * en A+B por la rama C → borrar A devuelve B y C. */
export function splitMembersFor(engine: IPlanoEngineCore, ramalId: string): string[] {
  if (isYeeDobleInvolved(engine, ramalId)) return [];
  // divisor deletion must not expand (merge path)
  if (engine.ramales.some((r) => r.mergesFrom && r.mergesFrom[1] === ramalId)) return [];
  const d = engine.ramales.find((r) => r.id === ramalId);
  const isHalf =
    !!d?.mergesFrom || engine.ramales.some((r) => r.mergesFrom && r.mergesFrom[0] === ramalId);
  if (!isHalf) return [];
  // BFS over merges edges: collect whole connected component — but skip yeeDoble hosts (deben borrarse solo segmento).
  // Índices precalculados UNA vez (antes: 3-4 ramales.some/find por ramal y por pasada del
  // while — O(pasadas × n²) por Supr en mallas de splits encadenados).
  const porId = new Map(engine.ramales.map((r) => [r.id, r] as const));
  const esHost = (id: string | undefined): boolean => {
    if (!id) return false;
    const x = porId.get(id);
    return !!x && !!x.yeeDobleAt && x.yeeDobleAt.length === 2;
  };
  // Solo las aristas sin NINGÚN host yeeDoble participan (misma guarda que el bucle viejo:
  // se saltaba el ramal entero si él o u/i/did eran host).
  const aristas = engine.ramales
    .filter((r) => r.mergesFrom && !esHost(r.id))
    .map((r) => ({ u: r.mergesFrom![0], i: r.mergesFrom![1], did: r.id }))
    .filter((e) => !esHost(e.u) && !esHost(e.i) && !esHost(e.did));
  const S = new Set<string>([ramalId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const e of aristas) {
      if (!(S.has(e.u) || S.has(e.i) || S.has(e.did))) continue;
      for (const nid of [e.u, e.i, e.did]) {
        if (nid && !S.has(nid) && porId.has(nid)) {
          S.add(nid);
          expanded = true;
        }
      }
    }
  }
  S.delete(ramalId);
  return [...S];
}

// Yee doble: eximir del borrado en bloque — los ramales del brazo principal de una yee doble
// deben poder borrarse individualmente (el símbolo persiste), no como cluster colineal.
// Diferencia CON isDeletedYeeDoblePart (deliberada): un ramal degenerado de 1 punto NO
// exime del borrado en bloque aunque su único punto caiga cerca de un brazo — sin este
// guard, un residuo de 1 punto bloqueaba el borrado del cluster entero.
function isYeeDobleInvolved(engine: IPlanoEngineCore, ramalId: string): boolean {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r) return false;
  // La MARCA propia decide antes que el guard de pts: un ramal de 1 punto con yeeDobleAt
  // sí está involucrado; sin marca, pts<2 no exime del cluster.
  if (r.yeeDobleAt && r.yeeDobleAt.length === 2) return true;
  if ((r.pts || []).length < 2) return false;
  return isDeletedYeeDoblePart(engine, r);
}

/** Tapa los extremos que quedan abiertos al borrar un tributario o parte del tronco de una yee doble.
 * Por ejemplo, borrar el tributario T1RS1 deja un tapón y borrar el ramal lateral RS4 deja
 * la unión sin tapón, aunque ambos lleguen a 45°. */
export function preserveYeeDobleAt(
  engine: IPlanoEngineCore,
  deleted: PlanoRamal,
  excludeId?: string,
): void {
  if (!deleted.yeeDobleAt || deleted.yeeDobleAt.length !== 2) return;
  const survivors = engine.ramales.filter((x) => x.net === 'san' && x.pts && x.pts.length >= 2);
  if (survivors.length === 0) return;
  // Blob HIDRO cargado UNA vez (se persiste al final del pase) — cada load/save de este
  // mapa re-parsea el hidro de TODOS los pisos (1-5 MB).
  let hidroMap: Record<string, HidroDataEntry> | null = null;
  if (engine._loadedPlanId != null) {
    try {
      hidroMap = loadFromStorage<Record<string, HidroDataEntry>>(HYDRO_DATA_STORAGE_KEY, {});
    } catch (e) {
      devError('PlanoEngine:', e);
    }
  }

  const { esLateral: isLateral, delPt } = clasificaBrazoBorrado(deleted, survivors);
  // Retira tapones anclados (extremos o accMed) a <0.5 de `p` en cualquier ramal san. Lo usa el
  // borrado de un LATERAL: si quedó un tapón persistido de un estado anterior anclado en esa
  // unión, muere con el lateral — el recuento (dueño del dibujo) lo saca de hidroData.
  const removeTaponAtPt = (p: number[]): void => {
    for (const rr of engine.ramales) {
      if (rr.net !== 'san' || !rr.pts || rr.pts.length < 2) continue;
      const at = (q: number[]) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5;
      if (rr.accesorioInicio === 'tapon' && at(rr.pts[0])) rr.accesorioInicio = '';
      if (rr.accesorioFin === 'tapon' && at(rr.pts[rr.pts.length - 1])) rr.accesorioFin = '';
      if (rr.accMed) {
        for (const [k, v] of Object.entries(rr.accMed)) {
          if (v !== 'tapon') continue;
          const m = k.match(/^accMed(\d+)$/);
          const idx = m ? parseInt(m[1], 10) : -1;
          if (idx >= 0 && rr.pts[idx] && at(rr.pts[idx])) delete rr.accMed[k];
        }
      }
    }
  };
  if (isLateral) {
    removeTaponAtPt(delPt);
    return;
  }

  // Aquí llegan el tronco, los tributarios y los casos sin eje o dirección reconocibles.
  // La pieza borrada YA terminaba en tapón (es la que el caso anterior tapó): el tapón muere
  // con ella — no se re-ubica al vecino ni se re-cuenta (orig. usuario: borrar RS1 "movía"
  // el tapón al ramal de al lado).
  if (
    (deleted.accesorioInicio || '') === 'tapon' ||
    (deleted.accesorioFin || '') === 'tapon' ||
    Object.values(deleted.accMed || {}).includes('tapon')
  ) {
    return;
  }

  // Puertos abiertos que deja el brazo TRONCO borrado: los puntos de la doble que tocaba.
  // El segmento MEDIO entre las dos uniones abre DOS puertos (P1 y P2) — antes solo se tapaba
  // el más cercano y el otro quedaba abierto sin símbolo (orig. usuario: borraba el segmento
  // y no aparecía el tapón).
  const touchesPt = (p: number[]): boolean => {
    for (const q of deleted.pts || []) {
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5) return true;
    }
    for (let i = 0; i + 1 < (deleted.pts?.length || 0); i++) {
      const A = deleted.pts![i];
      const B = deleted.pts![i + 1];
      const dx = B[0] - A[0];
      const dy = B[1] - A[1];
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-9) continue;
      const t = ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / lenSq;
      if (t <= 0.001 || t >= 0.999) continue;
      if (Math.hypot(p[0] - (A[0] + t * dx), p[1] - (A[1] + t * dy)) < 0.5) return true;
    }
    return false;
  };
  const placedHosts: { host: PlanoRamal; port: number[] }[] = [];
  /** Sube el diámetro del host y de la cadena aguas abajo de un puerto abierto hasta el mayor diámetro de los laterales que tocan ese puerto (nunca baja; para tras una unión de 3+ piezas, donde el flujo se redistribuye). Ej: lateral de 3\" tocando el puerto → host y siguientes quedan ≥3\". */
  const bumpChainFrom = (host: PlanoRamal, port: number[]): void => {
    if (!host.pts || host.pts.length < 2) return;
    // mayor diámetro de los brazos laterales que tocan el puerto (excluyendo al host)
    let lateralLbl = '';
    let lateralPulg = 0;
    for (const o of engine.ramales) {
      if (o.id === host.id || o.net !== 'san' || !o.pts?.length || !o.diametro) continue;
      if (!o.pts.some((p) => Math.hypot(p[0] - port[0], p[1] - port[1]) < 0.5)) continue;
      const p_ = diamPulgFromLabel(o.diametro);
      if (p_ > lateralPulg) {
        lateralPulg = p_;
        lateralLbl = o.diametro;
      }
    }
    if (lateralPulg <= 0) return;
    let cur = host;
    let running = lateralLbl;
    let runningPulg = lateralPulg;
    let fromPt = port;
    let guard = 0;
    while (guard++ < 50) {
      cur.diametro = maxDiametroLabel(cur.diametro || '', running);
      const curPulg = diamPulgFromLabel(cur.diametro || '');
      if (curPulg > runningPulg) {
        runningPulg = curPulg;
        running = cur.diametro || running;
      }
      const farIdx =
        cur.pts.findIndex((p) => Math.hypot(p[0] - fromPt[0], p[1] - fromPt[1]) < 0.5) === 0
          ? cur.pts.length - 1
          : 0;
      const far = cur.pts[farIdx];
      const next = engine.ramales.find(
        (o) =>
          o.id !== cur.id &&
          o.net === 'san' &&
          !!o.pts?.length &&
          o.pts.some((p) => Math.hypot(p[0] - far[0], p[1] - far[1]) < 0.5),
      );
      if (!next) break;
      // en una unión (3+ piezas en el punto) el flujo se redistribuye: parar tras el siguiente
      const armsAt = engine.ramales.filter(
        (o) =>
          o.net === 'san' &&
          !!o.pts?.length &&
          o.pts.some((p) => Math.hypot(p[0] - far[0], p[1] - far[1]) < 0.5),
      ).length;
      next.diametro = maxDiametroLabel(next.diametro || '', running);
      const nextPulg = diamPulgFromLabel(next.diametro || '');
      if (nextPulg > runningPulg) {
        runningPulg = nextPulg;
        running = next.diametro || running;
      }
      cur = next;
      fromPt = far;
      if (armsAt > 2) break;
    }
  };

  const f1 = deleted.yeeDobleAt[0];
  const f2 = deleted.yeeDobleAt[1];
  const ports: number[][] = [];
  for (const p of [f1, f2]) {
    if (!ports.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5) && touchesPt(p)) {
      ports.push(p);
    }
  }
  if (ports.length === 0) ports.push(delPt);

  for (const port of ports) {
    // Dirección del brazo borrado ENTRANDO a este puerto: el continuo colineal es el BRAZO
    // PRINCIPAL restante — el tapón va ahí, no en un lateral a distancia 0 (orig. usuario).
    let dirInPort: { x: number; y: number } | null = null;
    for (const q of deleted.pts || []) {
      const d = Math.hypot(q[0] - port[0], q[1] - port[1]);
      if (d > 1) {
        dirInPort = { x: (port[0] - q[0]) / d, y: (port[1] - q[1]) / d };
        break;
      }
    }
    let best: PlanoRamal | null = null;
    let bestD = Infinity;
    let bestScore = -Infinity;
    for (const cand of survivors) {
      if (excludeId && cand.id === excludeId) continue;
      let minD = Infinity;
      for (const p of cand.pts) {
        const d = Math.hypot(p[0] - port[0], p[1] - port[1]);
        if (d < minD) minD = d;
      }
      // también distancia a segmento para troncos que pasan por el punto sin vértice exacto
      for (let i = 0; i < cand.pts.length - 1; i++) {
        minD = Math.min(minD, distToSegment(port, cand.pts[i], cand.pts[i + 1]));
      }
      if (minD >= 20) continue;
      // Colinealidad del brazo del sobreviviente con el entrante: el punto del cand más lejano
      // al puerto define su dirección de salida del punto.
      let score = 0;
      if (dirInPort) {
        let far: number[] | null = null;
        let farD = -1;
        for (const p of cand.pts) {
          const d = Math.hypot(p[0] - port[0], p[1] - port[1]);
          if (d > farD) {
            farD = d;
            far = p;
          }
        }
        if (far && farD > 1) {
          const outX = (far[0] - port[0]) / farD;
          const outY = (far[1] - port[1]) / farD;
          score = dirInPort.x * outX + dirInPort.y * outY;
        }
      }
      // Preferir colineal (score alto — continuo del brazo principal); desempate por distancia.
      // Margen 0.1: colineal (1.0) debe ganar a un lateral a 45° (0.707).
      if (score > bestScore + 0.1 || (Math.abs(score - bestScore) <= 0.1 && minD < bestD)) {
        bestD = minD;
        best = cand;
        bestScore = score;
      }
    }
    if (!best) continue;
    placedHosts.push({ host: best, port });
    if (!best.yeeDobleAt) {
      best.yeeDobleAt = deleted.yeeDobleAt;
      const planId = engine._loadedPlanId;
      if (planId != null && hidroMap) {
        const kDel = `san_${deleted.id}_${planId}`;
        const kBest = `san_${best.id}_${planId}`;
        const delEntry = hidroMap[kDel];
        const yeeVal = delEntry?.accesorios?.['yeeDoble'] ?? 1;
        if (!hidroMap[kBest]) hidroMap[kBest] = { accesorios: {}, Lh: 0 };
        if (!hidroMap[kBest].accesorios) hidroMap[kBest].accesorios = {};
        hidroMap[kBest].accesorios['yeeDoble'] = yeeVal;
      }
    }
    placeTaponOnHost(engine, best, port, hidroMap);
  }
  // El blob HIDRO se persiste UNA vez al final (antes: parse+stringify del mapa completo
  // por host/puerto — el borrado de una yee con 2 puertos hacía 2-4 ciclos de 1-5 MB).
  if (hidroMap) {
    try {
      saveToStorage(HYDRO_DATA_STORAGE_KEY, hidroMap);
    } catch (e) {
      devError('PlanoEngine:', e);
    }
  }
  for (const { host, port } of placedHosts) bumpChainFrom(host, port);
  // El flujo de los laterales pasa ahora entero por los sobrevivientes: el tramo tapado y la
  // cadena conectada en dirección del flujo toman el MAYOR diámetro de los brazos laterales
  // del puerto — antes el segmento restante quedaba con su diámetro (o vacío) y el faltante se
  // propagaba al trazo conectado (orig. usuario).

  // Memoria de un pase para calcSanitaryAccessories: estos tapones son del caso doble VIVO
  // (puertos recién tapados) — su limpieza de banderas muertas no debe retirarlos en la
  // misma pasada (la geometría L resultante es idéntica al desarme viejo).
  if (ports.length > 0) {
    (engine as unknown as { _taponKeepPts?: number[][] })._taponKeepPts = ports.map((p) => [
      p[0],
      p[1],
    ]);
  }
}

/** Tapa el hueco del brazo borrado poniendo accesorio tapon en el extremo/vértice más cercano de la
 * tubería que sigue (en un extremo, diámetro del anfitrión o 2" si estaba vacío) y sumando 1 al
 * contador hidro. Ej: puerto en extremo libre sin accesorio → queda tapon en ese extremo; con
 * mapa hidro provisto solo lo muta (el llamador persiste una vez) y sin él carga y guarda por sí
 * misma. */
function placeTaponOnHost(
  engine: IPlanoEngineCore,
  host: PlanoRamal,
  pt: number[],
  hidro?: Record<string, HidroDataEntry> | null,
): void {
  if (!host.pts || host.pts.length < 2) return;
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < host.pts.length; i++) {
    const d = Math.hypot(host.pts[i][0] - pt[0], host.pts[i][1] - pt[1]);
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  if (bestD > 1) {
    // Proyección sobre el segmento más cercano: si `pt` cae sobre el cuerpo (no en un
    // vértice), se inserta como vértice nuevo del host.
    let segIdx = -1;
    let segD = Infinity;
    for (let i = 0; i + 1 < host.pts.length; i++) {
      const pr = proyectarEnSegmento(pt, host.pts[i], host.pts[i + 1]);
      if (!pr) continue;
      if (pr.dist < segD) {
        segD = pr.dist;
        segIdx = i;
      }
    }
    if (segIdx === -1 || segD > 1) return;
    host.pts.splice(segIdx + 1, 0, [pt[0], pt[1]]);
    // Reindexar accMed posteriores al punto insertado (accMed{v} = accesorio en vértice v).
    if (host.accMed) {
      const shifted: Record<string, string> = {};
      for (const [k, v] of Object.entries(host.accMed)) {
        const m = k.match(/^accMed(\d+)$/);
        const idx = m ? parseInt(m[1], 10) : -1;
        shifted[idx >= segIdx + 1 ? `accMed${idx + 1}` : k] = v;
      }
      host.accMed = shifted;
    }
    bestIdx = segIdx + 1;
  }
  const h = host as unknown as Record<string, unknown>;
  const accField =
    bestIdx === 0 ? 'accesorioInicio' : bestIdx === host.pts.length - 1 ? 'accesorioFin' : null;
  if (accField) {
    if (h[accField]) return;
    h[accField] = 'tapon';
    const diamField = accField === 'accesorioInicio' ? 'diametroInicio' : 'diametroFin';
    if (!h[diamField]) h[diamField] = host.diametro || '2"';
  } else if (host.accMed?.[`accMed${bestIdx}`]) {
    return;
  } else {
    if (!host.accMed) host.accMed = {};
    host.accMed[`accMed${bestIdx}`] = 'tapon';
  }
  const planId = engine._loadedPlanId;
  if (hidro) {
    // Mapa compartido del pase: solo mutar — preserveYeeDobleAt persiste al final.
    const kBest = `san_${host.id}_${planId}`;
    if (!hidro[kBest]) hidro[kBest] = { accesorios: {}, Lh: 0 };
    if (!hidro[kBest].accesorios) hidro[kBest].accesorios = {};
    hidro[kBest].accesorios['tapon'] = (hidro[kBest].accesorios['tapon'] || 0) + 1;
  } else if (planId != null) {
    try {
      const map = loadFromStorage<Record<string, HidroDataEntry>>(HYDRO_DATA_STORAGE_KEY, {});
      const kBest = `san_${host.id}_${planId}`;
      if (!map[kBest]) map[kBest] = { accesorios: {}, Lh: 0 };
      if (!map[kBest].accesorios) map[kBest].accesorios = {};
      map[kBest].accesorios['tapon'] = (map[kBest].accesorios['tapon'] || 0) + 1;
      saveToStorage(HYDRO_DATA_STORAGE_KEY, map);
    } catch (e) {
      devError('PlanoEngine:', e);
    }
  }
}

/** ¿El ramal borrado era parte de una yee doble? Verdadero si trae su marca yeeDobleAt (2 puntos),
 * si su trazo pasa a <0,5 unidades de plano de un punto de otra yee doble viva, o si un vértice
 * suyo quedó a <20 unidades de ese punto. Ej: ramal sin marca cuyo segmento cruza a 0,3 unidades
 * del punto de una doble ajena → true. */
export function isDeletedYeeDoblePart(engine: IPlanoEngineCore, deleted: PlanoRamal): boolean {
  if (deleted.yeeDobleAt && deleted.yeeDobleAt.length === 2) return true;
  const pts = deleted.pts || [];
  for (const other of engine.ramales) {
    if (!other.yeeDobleAt || other.yeeDobleAt.length !== 2) continue;
    for (const yp of other.yeeDobleAt) {
      for (const rp of pts) {
        if (Math.hypot(yp[0] - rp[0], yp[1] - rp[1]) < 20) return true;
      }
      for (let i = 0; i < pts.length - 1; i++) {
        if (distToSegment(yp, pts[i], pts[i + 1]) < 0.5) return true;
      }
    }
  }
  return false;
}
