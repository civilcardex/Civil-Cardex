import { NETS } from '../PlanoState.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { pointKey, proyectarEnSegmento, uniqDirs } from '../../shared/geometry.ts';
import { crearIndicePuntos, indiceFrame } from './frameIndex.ts';
import type { IndicePuntos } from './frameIndex.ts';

/** Uniones geométricas del plano: los quiebres simples (tee recta = 3 segmentos en un vértice) se detectan y dibujan solos, sin depender de datos de accesorios que pueden quedar viejos. */

/** Índice de bajantes por grupo de redes y revisión: `nearBajante` se consultaba por VÉRTICE
 *  (O(V·B)); el mapa de celdas se arma una vez y se reutiliza mientras la geometría no cambie. */
interface CacheBajantes {
  rev: number;
  porGrupo: Map<string, IndicePuntos>;
}
const cacheBajantes = new WeakMap<object, CacheBajantes>();

/** Puntos de bajante visibles del grupo en el nivel actual, ya indexados por celdas. */
function indiceBajantes(
  engine: IPlanoEngineCore,
  grupo: string[],
  lvl: string,
  fantasmaIds: Set<string>,
): IndicePuntos {
  const rev = (engine as IPlanoEngineCore & { _revFrame?: number })._revFrame ?? -1;
  let cache = cacheBajantes.get(engine as object);
  if (!cache || cache.rev !== rev) {
    cache = { rev, porGrupo: new Map() };
    cacheBajantes.set(engine as object, cache);
  }
  const clave = grupo.join('|') + '|' + lvl + '|' + fantasmaIds.size;
  let idx = cache.porGrupo.get(clave);
  if (idx) return idx;
  const pts: [number, number][] = [];
  const enGrupo = new Set(grupo);
  engine.bajantes.forEach((b) => {
    if (!enGrupo.has(b.net) || engine._hiddenNets.has(b.net)) return;
    if (fantasmaIds.has(b.id)) {
      const disp = b.desplazamientos?.[lvl];
      pts.push([b.x + (disp?.dx || 0), b.y + (disp?.dy || 0)]);
    } else if (b.pisoBase === lvl) {
      pts.push([b.x, b.y]);
    }
  });
  idx = crearIndicePuntos(pts);
  cache.porGrupo.set(clave, idx);
  return idx;
}

/** Dibuja las uniones tee/yee que la GEOMETRÍA delata en cada vértice: contacto a <0.5 unidades de plano, 3–4 vectores con un par de tronco opuesto (producto punto < −0.9). Tee si la rama sale ~90° (|cos| < 0.15); yee si sale ~45° (0.25 ≤ |cos| ≤ 0.85, nunca en af (Agua Fría)/ac (Agua Caliente)).
 *  Geométrico y no por accesorios guardados: un accesorio viejo dibujaría un símbolo donde ya no hay unión. san (Sanitaria)+vent (Ventilación) comparten vértices y van juntas; el círculo naranja discontinuo marca la tee rci (Red Contra Incendio) ambigua aún sin resolver.
 *  Ej: un ramal que cruza el cuerpo de otro SIN unión (2 vectores) no dibuja nada; un extremo coincidente con 3 vectores sí dibuja su tee.
 */
function renderJunctions(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  // san (Sanitaria) y vent (Ventilación) comparten vértices: un tubo vent que toca una línea san
  // dibuja la tee/yee normal de la unión, no un codo especial — van juntas; cada otra red sola.
  const processed = new Set<string>();
  // Los fantasmas entre pisos NO dependen de la red: getBajantesFantasma una sola vez por
  // frame (antes corría dentro de NETS.forEach — hasta 11 filter+sort de nptLevels por frame).
  const fantasmaIdsGlobal = new Set(engine.getBajantesFantasma().map((b) => b.id));
  NETS.forEach((net) => {
    if (processed.has(net.id)) return;
    const group = net.id === 'san' || net.id === 'vent' ? ['san', 'vent'] : [net.id];
    group.forEach((g) => processed.add(g));
    // Pertenencia al grupo por Set (`.has`): un `includes` por ramal volvería a ser una
    // búsqueda lineal dentro del bucle de uniones.
    const enGrupo = new Set(group);
    const netRamales = engine.ramales.filter(
      (r) => enGrupo.has(r.net) && !engine._hiddenNets.has(r.net),
    );
    if (netRamales.length === 0) return;

    const vertexMap = new Map<string, number[]>();

    // Índice del frame (se comparte con el resto de renderers): antes CADA vértice de CADA red
    // barría la lista completa de ramales y todos sus puntos — O(V·n·p) por frame, el segundo
    // foco del "trabado" del visor (orig. usuario).
    const idx = indiceFrame(engine);
    const visible = (r: PlanoRamal) => enGrupo.has(r.net) && !engine._hiddenNets.has(r.net);
    /** Ramales del grupo con un VÉRTICE a <0.5 del punto. */
    const ramalesEnPunto = (P: number[]): PlanoRamal[] => {
      const out: PlanoRamal[] = [];
      const vistos = new Set<PlanoRamal>();
      for (const ref of idx.tocan(P[0], P[1])) {
        const r = ref.r;
        if (vistos.has(r) || !visible(r)) continue;
        vistos.add(r);
        out.push(r);
      }
      return out;
    };
    /** Vectores que salen del punto: los del ramal que lo tiene como vértice y los del que
     *  pasa por encima con el cuerpo (misma doctrina que el render de codos). */
    const vecsEnPunto = (P: number[]): { x: number; y: number }[] => {
      const out: { x: number; y: number }[] = [];
      const enVertice = new Set<PlanoRamal>();
      for (const ref of idx.tocan(P[0], P[1])) {
        const r = ref.r;
        if (!visible(r)) continue;
        enVertice.add(r);
        const i = ref.i;
        if (i > 0) {
          const prev = r.pts[i - 1];
          const dx = prev[0] - P[0],
            dy = prev[1] - P[1];
          const len = Math.hypot(dx, dy);
          if (len > 0.1) out.push({ x: dx / len, y: dy / len });
        }
        if (i < r.pts.length - 1) {
          const next = r.pts[i + 1];
          const dx = next[0] - P[0],
            dy = next[1] - P[1];
          const len = Math.hypot(dx, dy);
          if (len > 0.1) out.push({ x: dx / len, y: dy / len });
        }
      }
      for (const r of idx.cruzan(P[0], P[1])) {
        if (enVertice.has(r) || !visible(r)) continue;
        for (let i = 0; i < r.pts.length - 1; i++) {
          const A = r.pts[i];
          const B = r.pts[i + 1];
          const pr = proyectarEnSegmento(P, A, B);
          if (!pr || pr.dist >= 0.5) continue;
          const lenA = Math.hypot(A[0] - P[0], A[1] - P[1]);
          const lenB = Math.hypot(B[0] - P[0], B[1] - P[1]);
          if (lenA > 0.5 && lenB > 0.5) {
            out.push({ x: (A[0] - P[0]) / lenA, y: (A[1] - P[1]) / lenA });
            out.push({ x: (B[0] - P[0]) / lenB, y: (B[1] - P[1]) / lenB });
          }
        }
      }
      return out;
    };

    // Tipos de tee ya dibujados con su propio glifo en renderRamales.ts: aquí no se repite el tick
    // geométrico genérico encima (duplicaría el símbolo). La tee plana sin accesorio sí pasa.
    const TEE_MARKER_IDS = new Set([
      'teeReduccion',
      'teeLado',
      'teeSube',
      'teeBaja',
      'teeTapon',
      'teeLlaveTerminal',
    ]);
    /** ¿El punto ya tiene una tee específica asignada a <0.5 (inicio/fin/`accMed`)? Si sí, el tick genérico se salta: ese símbolo ya lo dibuja renderRamales.ts. Ej: teeSube elegida a mano — un solo glifo, no dos encima. */
    const hasTeeMarkerAt = (P: number[]): boolean => {
      const TOL = 0.5;
      for (const r of ramalesEnPunto(P)) {
        if (!r.pts || r.pts.length < 2) continue;
        if (
          r.accesorioInicio &&
          TEE_MARKER_IDS.has(r.accesorioInicio) &&
          Math.hypot(r.pts[0][0] - P[0], r.pts[0][1] - P[1]) < TOL
        )
          return true;
        const last = r.pts[r.pts.length - 1];
        if (
          r.accesorioFin &&
          TEE_MARKER_IDS.has(r.accesorioFin) &&
          Math.hypot(last[0] - P[0], last[1] - P[1]) < TOL
        )
          return true;
        if (r.accMed) {
          for (const [key, val] of Object.entries(r.accMed)) {
            if (!val || !TEE_MARKER_IDS.has(val)) continue;
            const m = key.match(/^accMed(\d+)$/);
            if (!m) continue;
            const p = r.pts[parseInt(m[1], 10)];
            if (p && Math.hypot(p[0] - P[0], p[1] - P[1]) < TOL) return true;
          }
        }
      }
      return false;
    };

    // Cuando 2+ ramales se juntan ENCIMA de un bajante, es el bajante el que recoge todo — no es
    // una unión entre tubos y no debe dibujarse ningún símbolo de tee/yee ahí (saldría encima del
    // círculo del bajante, confundiendo la lectura del plano).
    const lvl = engine.nivelActual?.label ?? '';
    const fantasmaIds = fantasmaIdsGlobal;
    const bajantesCerca = indiceBajantes(engine, group, lvl, fantasmaIds);

    netRamales.forEach((r) => {
      r.pts.forEach((pt: number[]) => {
        if (bajantesCerca.cerca(pt[0], pt[1])) return;
        vertexMap.set(pointKey(pt[0], pt[1]), pt);
      });
    });

    interface JunctionData {
      P: number[];
      uA: { x: number; y: number };
      uB: { x: number; y: number };
      branches: { x: number; y: number }[];
      isTee: boolean;
      isYee: boolean;
    }

    const junctions: JunctionData[] = [];

    vertexMap.forEach((P) => {
      const uniqueVectors = uniqDirs(vecsEnPunto(P));

      if (uniqueVectors.length >= 3 && uniqueVectors.length <= 4) {
        let bestPair = { i: -1, j: -1, dot: 1 };
        for (let i = 0; i < uniqueVectors.length; i++) {
          for (let j = i + 1; j < uniqueVectors.length; j++) {
            const dot =
              uniqueVectors[i].x * uniqueVectors[j].x + uniqueVectors[i].y * uniqueVectors[j].y;
            if (dot < bestPair.dot) {
              bestPair = { i, j, dot };
            }
          }
        }

        if (bestPair.dot < -0.9) {
          const uA = uniqueVectors[bestPair.i];
          const uB = uniqueVectors[bestPair.j];

          const branches: { x: number; y: number }[] = [];
          for (let k = 0; k < uniqueVectors.length; k++) {
            if (k !== bestPair.i && k !== bestPair.j) {
              branches.push(uniqueVectors[k]);
            }
          }

          const cosVal = branches[0].x * uB.x + branches[0].y * uB.y;
          const isTee = branches.length === 1 && Math.abs(cosVal) < 0.15;
          // En af (Agua Fría)/ac (Agua Caliente) no hay yees (uniones en Y a 45°), solo tees de 90°:
          // ante un dato viejo a 45° se prefiere no dibujar nada a dibujar una Y que no es de esta red.
          const isAfAc = group.includes('af') || group.includes('ac');
          const isYee = !isAfAc && Math.abs(cosVal) >= 0.25 && Math.abs(cosVal) <= 0.85;

          // Con tee específica ya asignada (ver `hasTeeMarkerAt`) se salta el tick genérico — ya
          // tiene glifo en renderRamales.ts. La tee af/ac plana sin accesorio sí pasa (caso común).
          if ((isTee && !hasTeeMarkerAt(P)) || isYee) {
            junctions.push({ P, uA, uB, branches, isTee, isYee });
          }
        }
      }
    });

    for (let i = 0; i < junctions.length; i++) {
      const j = junctions[i];

      // Identidad POR-UNIÓN solo para la yee doble: 4 vectores en un punto (≥2 salidas laterales)
      // merecen bandera [P,P]; la yee simple (1 rama) no se persiste — borrar un brazo borra el glifo.
      if (j.isYee && j.branches.length >= 2) {
        for (const pr of ramalesEnPunto(j.P)) {
          if (!pr.pts || pr.yeeDobleAt) continue;
          pr.yeeDobleAt = [
            [j.P[0], j.P[1]],
            [j.P[0], j.P[1]],
          ];
        }
      } else if (j.isYee) {
        // Auto-limpieza de banderas [P,P] viejas en yees simples (datos guardados antes de
        // esta regla) — sin esto un glifo simple seguía sobreviviendo al borrado.
        for (const pr of ramalesEnPunto(j.P)) {
          if (!pr.yeeDobleAt) continue;
          const [fa, fb] = pr.yeeDobleAt;
          if (fa[0] === fb[0] && fa[1] === fb[1]) {
            pr.yeeDobleAt = undefined;
          }
        }
      }

      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.2 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([]);
      const rad = engine.mm2cvs(1.4);
      const cvsP = engine.toCvs(j.P[0], j.P[1]);

      const vectors = [j.uA, j.uB, ...j.branches];
      ctx.beginPath();
      if (vectors.length > 0) {
        ctx.moveTo(cvsP.x + rad * vectors[0].x, cvsP.y + rad * vectors[0].y);
        for (let i = 1; i < vectors.length; i++) {
          ctx.lineTo(cvsP.x, cvsP.y);
          ctx.lineTo(cvsP.x + rad * vectors[i].x, cvsP.y + rad * vectors[i].y);
        }
      }

      // White halo: masks the pipe under the junction so the black symbol reads clean.
      ctx.lineWidth = 1.8 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.lineWidth = 1.2 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.strokeStyle = '#000000';
      ctx.stroke();

      // N5: trazos transversales más gruesos, extremo cuadrado, llegan a extremos
      const tickW = 1 * engine.zoom;
      const tickL = engine.mm2cvs(1.0);
      ctx.lineCap = 'square';
      ctx.lineWidth = tickW * (engine.lineWidthScale || 1);
      ctx.beginPath();
      vectors.forEach((u) => {
        const T_pt = { x: cvsP.x + rad * u.x, y: cvsP.y + rad * u.y };
        const perp = { x: -u.y, y: u.x };
        ctx.moveTo(T_pt.x - (perp.x * tickL) / 2, T_pt.y - (perp.y * tickL) / 2);
        ctx.lineTo(T_pt.x + (perp.x * tickL) / 2, T_pt.y + (perp.y * tickL) / 2);
      });
      ctx.stroke();

      ctx.restore();
    }

    // Yee doble PERSISTIDA (yeeDobleAt): si se borra un brazo lateral, el vértice baja a 2 vectores
    // y la detección geométrica deja de ver la unión — el par persistido en el ramal mantiene el
    // glifo (puntos del par + ticks por brazo) mientras el tronco siga pasando por ambos.
    /** Vectores sin repetir: dos ramales colineales aportan la misma dirección. */
    const rad = engine.mm2cvs(1.4);
    const tickLen = engine.mm2cvs(1.0);
    for (const r of netRamales) {
      if (!r.yeeDobleAt || r.yeeDobleAt.length !== 2) continue;
      const [A, B] = r.yeeDobleAt;
      // Regla del usuario: Yee doble SOLO en un punto. Pares de dos uniones [P1,P2] ya no se
      // dibujan como doble — cada unión dibuja su Y simple en el pase por-junction.
      if (Math.hypot(B[0] - A[0], B[1] - A[1]) >= 0.5) continue;
      let vA = uniqDirs(vecsEnPunto(A));
      let vB = uniqDirs(vecsEnPunto(B));
      // El glifo se mantiene aunque se borre el brazo principal: si el tronco ya no pasa (queda
      // 1 vector o ninguno), su dirección se sintetiza desde el par A↔B para seguir dibujándolo.
      const trunkAx = B[0] - A[0];
      const trunkAy = B[1] - A[1];
      const trunkLen = Math.hypot(trunkAx, trunkAy) || 1;
      const trunkDirA = { x: trunkAx / trunkLen, y: trunkAy / trunkLen };
      const trunkDirB = { x: -trunkAx / trunkLen, y: -trunkAy / trunkLen };
      // Par degenerado [P,P] (yee por-unión): no hay dirección de tronco que sintetizar —
      // los vectores vivos de la unión (laterales que siguen ahí) bastan para dibujar.
      if (trunkLen > 0.01) {
        const hasTrunkA = vA.some((u) => Math.abs(u.x * trunkDirA.x + u.y * trunkDirA.y) > 0.85);
        const hasTrunkB = vB.some((u) => Math.abs(u.x * trunkDirB.x + u.y * trunkDirB.y) > 0.85);
        if (!hasTrunkA) vA = [...vA, trunkDirA];
        if (!hasTrunkB) vB = [...vB, trunkDirB];
      }
      if (vA.length === 0 || vB.length === 0) continue;
      const cvsA = engine.toCvs(A[0], A[1]);
      const cvsB = engine.toCvs(B[0], B[1]);
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.2 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(cvsA.x + rad * vA[0].x, cvsA.y + rad * vA[0].y);
      for (let k = 1; k < vA.length; k++) {
        ctx.lineTo(cvsA.x, cvsA.y);
        ctx.lineTo(cvsA.x + rad * vA[k].x, cvsA.y + rad * vA[k].y);
      }
      ctx.lineTo(cvsA.x, cvsA.y);
      ctx.lineTo(cvsB.x, cvsB.y);
      if (vB.length > 0) {
        ctx.lineTo(cvsB.x + rad * vB[0].x, cvsB.y + rad * vB[0].y);
        for (let k = 1; k < vB.length; k++) {
          ctx.lineTo(cvsB.x, cvsB.y);
          ctx.lineTo(cvsB.x + rad * vB[k].x, cvsB.y + rad * vB[k].y);
        }
      }
      // White halo: masks the pipe under the junction so the black symbol reads clean.
      ctx.lineWidth = 1.8 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.lineWidth = 1.2 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.strokeStyle = '#000000';
      ctx.stroke();
      ctx.lineCap = 'square';
      ctx.lineWidth = 1 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.beginPath();
      for (const [P, vArr] of [
        [A, vA],
        [B, vB],
      ] as const) {
        const cP = engine.toCvs(P[0], P[1]);
        vArr.forEach((u) => {
          const T_pt = { x: cP.x + rad * u.x, y: cP.y + rad * u.y };
          const perp = { x: -u.y, y: u.x };
          ctx.moveTo(T_pt.x - (perp.x * tickLen) / 2, T_pt.y - (perp.y * tickLen) / 2);
          ctx.lineTo(T_pt.x + (perp.x * tickLen) / 2, T_pt.y + (perp.y * tickLen) / 2);
        });
      }
      ctx.stroke();
      ctx.restore();
    }
  });

  // Unión rci (Red Contra Incendio) ambigua esperando la decisión del usuario: un círculo
  // discontinuo naranja sobre el punto — desaparece cuando engine.resolverTeeRci resuelve.
  const pend = engine._teeRciPendiente;
  if (pend?.punto?.length === 2) {
    ctx.save();
    ctx.strokeStyle = '#F5A623';
    ctx.lineWidth = 1.5 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.setLineDash([4 * engine.zoom, 3 * engine.zoom]);
    const cP = engine.toCvs(pend.punto[0], pend.punto[1]);
    const r = engine.mm2cvs(3);
    ctx.beginPath();
    ctx.arc(cP.x, cP.y, r, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }
}

export { renderJunctions };
