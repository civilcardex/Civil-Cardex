import { splitPtr, tramoKeyOf, tramoKeyPisoOf } from './keys.ts';
import { leerDocDePlan } from './readPlanDrawing';
import type { Tramo } from '../context/tramosReducer';
import type { BajanteRaw } from './drawingSyncTypes.ts';
import type { PlanItem } from '../context/PlansContext.tsx';
import { calcUDparcial } from './componentHelpers.tsx';
import { indicePorId } from './indices';
import { isLdesvioRamalId } from './associateBajanteAcrossFloors';
import { TRAZOS_PREFIX } from '../constants/storage-keys.ts';
import { loadFromStorage } from '../services/storageService.ts';
import type { DrawingData, RawElement } from './drawingSync.ts';
import {
  adyDesdeMapa,
  componentesDeAdy,
  enlazarSeccionesBajante,
  orientarComponentes,
} from './sanGraphShared.ts';
import {
  buscarConexionesExtremo,
  vecinosConectados,
  type ContextoExtremoSan,
} from './sanNeighbors.ts';

export type { BajanteRaw } from './drawingSyncTypes.ts';

/** Lo que aporta cada tramo sanitario ya fusionado de todas sus claves (id, nombre y UD (Unidades de Desague) propios); es la entrada de las tablas sanitarias. Ej: {id:'LV1', nombre:'Lavamanos', ud:2}. */
export interface MergedApBase {
  id: string;
  nombre: string;
  ud: number;
}

/** Mapa de quién descarga en quién (orientedConexiones, displayMap, totales por tramo en componentTotalMap y fullChildrenMap), el mismo para la tabla en pantalla y para la memoria de cálculo. Ej: componentTotalMap['RS1-3'] suma la UD (Unidades de Desague) propia de RS1 y de quienes le entregan. */
export interface SanConnectivity {
  orientedConexiones: Record<string, string[]>;
  displayMap: Record<string, string[]>;
  componentTotalMap: Record<string, number>;
  fullChildrenMap: Record<string, string[]>;
}

/** Arma el "quién le tira a quién" de la red san (Sanitaria) para poder sumar las UD (Unidades de Desague) de cada tramo con todas las de sus tributarios. Ej: en el diamante RS1→RS5→RS3 y RS1→RS3, el total de RS3 cuenta RS1 una sola vez. */
export function buildSanConnectivity(
  tramosSan: Tramo[],
  plans: PlanItem[],
  mergedBase: MergedApBase[],
): SanConnectivity {
  // Set por clave: la pertenencia (¿ya enlazado?) era un .includes sobre un array que crece.
  const calculoMap = new Map<string, Set<string>>();
  const enlazar = (padre: string, hijo: string): void => {
    let set = calculoMap.get(padre);
    if (!set) {
      set = new Set<string>();
      calculoMap.set(padre, set);
    }
    set.add(hijo);
  };

  // fin (código del elemento aguas abajo) vive en tramosSan; el trazo crudo de localStorage puede
  // no tenerlo persistido (el test lo define solo en el tramo). Se resuelve con el tramo por
  // `${id}-${planId}` para el desempate de co-sumideros de abajo.
  // Índice por clave de tramo: los .find repetidos (por _key) eran O(n) por consulta.
  const tramoPorClave = indicePorId(tramosSan, (t) => t._key || null);
  const tramoFinByKey = new Map<string, string>();
  for (const t of tramosSan) {
    const k = tramoKeyPisoOf(t);
    if (typeof t.fin === 'string' && t.fin) tramoFinByKey.set(k, t.fin);
  }

  for (const plan of plans || []) {
    if (plan.nivel == null) continue;
    const data = leerDocDePlan<DrawingData>(plan.id);
    if (!data) continue;

    const ramales = data.ramales || [];
    const bajantes = (data.bajantes || []) as BajanteRaw[];
    // Set de los ramales que cada bajante recibe: el .includes dentro del bucle de ramales era
    // O(n) por cada bajante y cada ramal.
    const recibePorBajante = new Map<string, Set<string>>();
    for (const b of bajantes) {
      if (b.id) recibePorBajante.set(b.id, new Set(b.recibeDeIds || []));
    }
    // índices id/label de los ramales: buscar "el ramal que se llama rxFin" con un .some
    // sobre toda la lista era O(n) por cada candidato (y había miles de candidatos).
    const ramalPorId = new Map<string, (typeof ramales)[number]>();
    const ramalPorLabel = new Map<string, (typeof ramales)[number]>();
    for (const rr of ramales) {
      if (!ramalPorId.has(rr.id)) ramalPorId.set(rr.id, rr);
      if (rr.label && !ramalPorLabel.has(rr.label)) ramalPorLabel.set(rr.label, rr);
    }

    // Los dos ramales origen de una división de unión a mitad de cuerpo (mergesFrom) terminan
    // ambos con un extremo en la coordenada exacta del inicio del ramal auto-creado — así que la
    // búsqueda por proximidad de abajo también los enlazaría directo entre sí (una arista
    // espuria), además de enlazar cada uno correctamente al ramal auto-creado. Esa arista espuria
    // deja que el UD de un origen se filtre al subárbol BFS del otro, y la corrección
    // mergeBranches más abajo lo cuenta doble cuando fuerza la suma del total del ramal
    // auto-creado desde ambos orígenes. Dos ramales que son los dos alimentadores del MISMO merge
    // nunca deben enlazarse directo.
    const mergeSiblingPairs = new Set<string>();
    for (const rr of ramales) {
      if (rr.mergesFrom) {
        mergeSiblingPairs.add(rr.mergesFrom.toSorted().join('|'));
      }
    }

    const ctxConexionSan: ContextoExtremoSan = {
      bajantes,
      recibePorBajante,
      ramales,
      ramalPorId,
      ramalPorLabel,
      mergeSiblingPairs,
      tramoFinByKey,
      planId: plan.id,
    };

    for (const r of ramales) {
      if (!r.pts || r.pts.length < 2) continue;
      if (isLdesvioRamalId(r.id)) continue;
      const pStart = r.pts[0];
      const pEnd = r.pts[r.pts.length - 1];
      const rKey = `${r.id}-${plan.id}`;

      // El orden de dibujo (la flecha) es la fuente de verdad del flujo; `_tribReversed` solo lo
      // invierte cuando el motor lo fijó explícitamente.
      const downstreamPt = r._tribReversed ? pStart : pEnd;
      let connections = buscarConexionesExtremo(downstreamPt, r, pStart, pEnd, ctxConexionSan);
      // Sin receptor por el extremo de descarga: la flecha puede haber quedado INVERTIDA por
      // historia (conversiones ramal↔tributario, splits, borrados) — reintentar por el OTRO
      // extremo antes de dar el tramo por huérfano. Sin esto su UD no llegaba al receptor ni
      // propagaba aguas abajo (orig. usuario: T2RS7 vacía pese a llegarle T10RS7 y T4RS7).
      // El re-intento corre por el extremo ORIGEN: un bajante ahí es una SALIDA (el bajante
      // alimenta al ramal, no al revés) — conectarlo registraba el ramal como "hijo" del
      // bajante y duplicaba sus UD en la fila del bajante (el espejo de salidas ya copia el
      // agregado a la clave del ramal; orig. usuario: "un lavamanos extra").
      if (connections.length === 0) {
        connections = buscarConexionesExtremo(
          r._tribReversed ? pEnd : pStart,
          r,
          pStart,
          pEnd,
          ctxConexionSan,
        ).filter((c) => c.type !== 'bajante');
      }

      for (const connection of connections) {
        const targetKey = `${connection.id}-${plan.id}`;
        enlazar(targetKey, rKey);
      }
    }
  }

  enlazarSeccionesBajante(tramosSan, enlazar);
  // Set por nodo: la adyacencia se consulta y se poda mucho (era .includes/.filter sobre
  // arrays — O(n²) al podar).
  const adj = adyDesdeMapa(tramosSan, calculoMap);

  const displayMap: Record<string, string[]> = {};
  for (const t of tramosSan) {
    if (t._key && t.tipo === 'ramal' && !t.esBajante) {
      displayMap[t._key] = vecinosConectados(t._key, adj, tramoPorClave);
    }
  }

  const components = componentesDeAdy(adj);
  const orientedConexiones = orientarComponentes(components, adj, tramoPorClave);

  // Corrección de ramas de merge (igual que AF/AC): los puntos de merge acumulan los UD de los
  // alimentadores.
  // Preferir mergesFrom de los datos crudos; caer a la detección por grafo de conectividad.
  const keyOf = (t: Tramo) => tramoKeyOf(t);
  const byKey = new Map(tramosSan.map((t) => [keyOf(t), t]));
  const mergeBranches: Record<string, string[]> = {};
  for (const plan of plans || []) {
    if (plan.nivel == null) continue;
    const raw = loadFromStorage<{ ramales?: RawElement[] } | string | null>(
      TRAZOS_PREFIX + plan.id,
      null,
    );
    if (!raw) continue;
    const data: { ramales?: RawElement[] } = typeof raw === 'string' ? JSON.parse(raw) : raw;
    for (const r of data.ramales || []) {
      if (!r.mergesFrom || !r.pts || r.pts.length === 0) continue;
      const mergedKeyFull = `${r.id}-${plan.id}`;
      const jc = r.pts[0];
      // `r.mergesFrom` ya registra EXACTAMENTE qué dos ramales crearon esta unión
      // (autoSplitJunctionAndSumFlow) — confiar en esos dos directo en vez de re-derivar la lista
      // completa de ramas solo por proximidad de coordenadas.
      const branchSet = new Set<string>(r.mergesFrom.map((id) => `${id}-${plan.id}`));
      for (const other of data.ramales || []) {
        if (other.id === r.id || !other.pts || other.pts.length < 2) continue;
        const otherKey = `${other.id}-${plan.id}`;
        if (branchSet.has(otherKey)) continue;
        const oStart = other.pts[0],
          oEnd = other.pts[other.pts.length - 1];
        const touchesJc =
          Math.hypot(oStart[0] - jc[0], oStart[1] - jc[1]) < 2.0 ||
          Math.hypot(oEnd[0] - jc[0], oEnd[1] - jc[1]) < 2.0;
        if (!touchesJc) continue;
        const originPt = other._tribReversed ? oEnd : oStart;
        const originsAtJc = Math.hypot(originPt[0] - jc[0], originPt[1] - jc[1]) < 2.0;
        if (originsAtJc) continue;
        branchSet.add(otherKey);
      }
      mergeBranches[mergedKeyFull] = Array.from(branchSet);
    }
  }

  // Respaldo: detectar puntos de merge desde el grafo de conectividad (tramo que aparece como
  // destino en calculoMap con >1 alimentador). Debe correr SIEMPRE para merges de extremo
  // (RS5→RS3 en imagen) donde el motor NO crea mergesFrom (solo cuerpo-medio lo crea); antes
  // solo corría si cero merges existían, entonces RS3 sin mergesFrom quedaba sin entrada y
  // dependía 100% de la geometría dirigida — si esa fallaba por 2px, RS3 perdía RS5.
  for (const [parentKey, children] of calculoMap) {
    if (mergeBranches[parentKey]) continue;
    const parentTramo = byKey.get(parentKey);
    if (!parentTramo) continue;
    const tramoChildren = [...children].filter((c) => byKey.has(c));
    if (tramoChildren.length > 1) {
      mergeBranches[parentKey] = tramoChildren;
    }
  }

  // Propagación de UD DIRIGIDA por dirección de flujo: cada tramo acumula su UD parcial + el
  // total de todos los tramos que le ENTREGAN (aguas arriba). El extremo aguas abajo de cada
  // ramal ya se resolvió por dirección de flujo (`_tribReversed` XOR orden de pts) en
  // checkEndpoint, así que `calculoMap` es un grafo DIRIGIDO (hijo → padre, padre = aguas
  // abajo). No se elige una raíz única: cada ramal drena hacia SU bajante, y una red con varios
  // bajantes (típico en sanitaria — uno por grupo de aparatos) no debe enrutar todas sus ramas
  // hacia una sola raíz. El modelo anterior de BFS desde una raíz única inflaba las ramas
  // alejadas con el UD de toda la red cuando el código del bajante no aparecía en ini/fin, o
  // enrutaba ramas de un segundo bajante hacia el bajante equivocado.
  const directedTotals: Record<string, number> = {};
  for (const t of tramosSan) {
    const k = keyOf(t);
    if (k) directedTotals[k] = calcUDparcial(t, mergedBase);
  }
  // Nodos de unión sin fila propia (bajantes inter-piso, nodos de cruce) también acumulan, para
  // propagar el total de una rama completa al tramo aguas abajo que la recibe.
  const childrenMap: Record<string, string[]> = {};
  for (const [parentKey, children] of calculoMap) {
    // El Set ya no tiene repetidos: el filtro de unicidad era O(n²) sobre el array.
    childrenMap[parentKey] = [...children];
  }
  // Punto fijo: cada tramo acumula SU UD parcial + el total de los tramos que le entregan.
  // La base es el UD PROPIO (fijo, calcUDparcial), NO el total en evolución del tramo — usar el
  // total en evolución re-agrega a los hijos en cada pasada (padre = own + hijo, pasada 2 =
  // padre + own + hijo de nuevo) e infla cualquier unión simple tributario→tronco. Con base
  // propia el DAG converge exacto en ≤ profundidad pasadas; un ciclo (dos ramales descargando
  // en el mismo punto) se propaga una vez por pasada y termina acotado por `mergePassCap` en
  // vez de divergir infinito (el desempate de co-sumideros en checkEndpoint evita que ese ciclo
  // se forme).
  // Cálculo de totales sin doble conteo: cada UD propia se cuenta una sola vez aunque el
  // grafo tenga diamante (RS1→RS5 y RS1→RS3 directo, o RS1→RS5→RS3 + RS1→RS3). Antes
  // `own + Σ child_total` duplicaba RS1 (una vez vía RS5 y otra directa). Ahora cada total
  // es `propia + Σ propias de descendientes únicos (transitivo, dedup por visited)`.
  const ownTotals: Record<string, number> = { ...directedTotals };
  // Grafo completo para totales: unión de hijos geométricos + ramas de merge (mergesFrom)
  const fullChildrenMap: Record<string, Set<string>> = {};
  for (const k of new Set([...Object.keys(childrenMap), ...Object.keys(mergeBranches)])) {
    fullChildrenMap[k] = new Set<string>([...(childrenMap[k] || []), ...(mergeBranches[k] || [])]);
  }
  // Cross-floor: bajante descargaEnId → target bajante/ramal asegura que el piso inferior
  // herede las UD/UC del superior, tanto si hay fantasma+Ldesvio como si es alineado (sin Ldesvio).
  // Sin esto, el tramosSan del piso inferior quedaba con UD propias 0 aunque sus ramales
  // tributarios estuvieran en otro piso (phantom no propagaba).
  for (const t of tramosSan) {
    if (!t.esBajante || !t.descargaEnId || !t._key) continue;
    const [dPlanId, tgtId] = splitPtr(t.descargaEnId, '');
    if (!tgtId || dPlanId == null) continue;
    const tgtKey = `${tgtId}-${dPlanId}`;
    // solo si el target existe como tramo (bajante inferior)
    if (
      !byKey.has(tgtKey) &&
      !Object.prototype.hasOwnProperty.call(fullChildrenMap, tgtKey) &&
      !Object.prototype.hasOwnProperty.call(ownTotals, tgtKey)
    )
      continue;
    let setTgt = fullChildrenMap[tgtKey];
    if (!setTgt) {
      setTgt = new Set<string>();
      fullChildrenMap[tgtKey] = setTgt;
    }
    setTgt.add(t._key);
  }
  const componentTotalMap: Record<string, number> = {};
  // Para cada nodo, BFS/DFS sobre fullChildrenMap con visited para no duplicar hojas compartidas
  const allKeysForTotals = new Set<string>([
    ...Object.keys(ownTotals),
    ...Object.keys(fullChildrenMap),
  ]);
  for (const k of allKeysForTotals) {
    if (ownTotals[k] === undefined && !fullChildrenMap[k]) continue;
    // visited arranca con la raíz: un ciclo que vuelva a k no debe volver a contar su propia UD.
    const visited = new Set<string>([k]);
    const stack = [...(fullChildrenMap[k] || new Set<string>())];
    let sum = ownTotals[k] ?? 0;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      sum += ownTotals[cur] ?? 0;
      for (const child of fullChildrenMap[cur] || new Set<string>()) {
        if (!visited.has(child)) stack.push(child);
      }
    }
    componentTotalMap[k] = sum;
  }
  // Asegurar que todo nodo con propia tenga entrada (hojas sin hijos)
  for (const [k, v] of Object.entries(ownTotals)) {
    if (componentTotalMap[k] === undefined) componentTotalMap[k] = v;
  }
  const allBranchIds = new Set<string>();
  for (const branches of Object.values(mergeBranches)) {
    for (const b of branches) allBranchIds.add(b);
  }
  // Un ramal que ALIMENTA un merge (una rama en mergeBranches) nunca debe mostrar un total
  // inflado por el doblez del árbol hacia él — pero TAMPOCO debe perder su autosuma legítima:
  // si la rama recibe UDs de sus propios alimentadores (RS6 = RS1+TIRS1, ramal manual sin
  // mergesFrom), su total acumulado debe conservarse completo para propagarse aguas abajo.
  // Solo se resetean las ramas HOJA (sin alimentadores propios): su total mostrado es
  // exactamente su UD propio, sin importar lo que el árbol dirigido haya recogido para ellas.
  for (const branchId of allBranchIds) {
    if (mergeBranches[branchId]) continue;
    if ((childrenMap[branchId] || []).length > 0) continue;
    const t = tramosSan.find((x) => tramoKeyOf(x) === branchId);
    if (t) componentTotalMap[branchId] = calcUDparcial(t, mergedBase);
  }

  // OTROS debe mostrar SOLO ramales inmediatamente conectados (hijos directos), no toda la
  // componente transitiva. Antes usaba BFS sobre adj y mostraba RS1 RS3 RS4 RS5 juntos aunque
  // RS3 no descarga directo en ese tramo. Sobrescribe displayMap con hijos inmediatos.
  // Un hijo ya contenido transitivamente en OTRO hijo del mismo padre es redundante para la
  // columna OTROS: su UD ya se cuenta vía ese otro hijo (p. ej. RS1 alimenta a RS5, y una
  // arista espuria RS1→RS3 por proximidad haría que RS3 listara RS1 además de RS5). Mostrarlo
  // duplica el ramal en la columna y confunde el total (el usuario exige: RS3 OTROS = RS5 RS2).
  const isDescendantOf = (node: string, ancestor: string): boolean => {
    const stack = [...(fullChildrenMap[ancestor] || [])];
    const seen = new Set<string>();
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur === node) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const child of fullChildrenMap[cur] || []) {
        if (!seen.has(child)) stack.push(child);
      }
    }
    return false;
  };
  for (const t of tramosSan) {
    if (!t._key) continue;
    const isHost = t.esBajante || t.tipo === 'ramal' || t.tipo === 'tributario';
    if (!isHost) continue;
    const immediate = new Set<string>([
      ...(childrenMap[t._key] || []),
      ...(mergeBranches[t._key] || []),
    ]);
    // Columna de conexiones: SOLO ramales entre sí — los tributarios asociados no se listan
    // (su UD ya se acumula aguas arriba vía componentTotalMap/fullChildrenMap).
    const ramalKids = Array.from(immediate).filter((k) => {
      const tr = byKey.get(k);
      return !!tr && !tr.esBajante && tr.tipo === 'ramal';
    });
    const filtered = ramalKids.filter((k) => {
      for (const other of ramalKids) {
        if (other !== k && isDescendantOf(k, other)) return false;
      }
      return true;
    });
    displayMap[t._key] = filtered;
  }

  // Limpiar "Otros Ramales" para los orígenes de merge — conservan solo sus propios UD
  // y no muestran nada en la columna de conexiones (igual que el comportamiento AF/AC).
  for (const branchId of allBranchIds) {
    if (mergeBranches[branchId]) continue;
    if (displayMap[branchId]) displayMap[branchId] = [];
  }

  // El tipo público sigue siendo Record<string, string[]>: se convierte el Set al salir.
  return {
    orientedConexiones,
    displayMap,
    componentTotalMap,
    fullChildrenMap: Object.fromEntries(
      Object.entries(fullChildrenMap).map(([k, v]) => [k, [...v]]),
    ),
  };
}

/** Todos los tramos que cuelgan de una clave (hijos, nietos…), recorridos uno por uno con
 *  una pila; la lista de visitados corta los ciclos cuando dos tramos comparten destino. */
export function descendientesDe(
  fullChildrenMap: Record<string, string[]>,
  start: string,
): string[] {
  const visited = new Set<string>([start]);
  const stack = [...(fullChildrenMap[start] || [])];
  const out: string[] = [];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    out.push(cur);
    for (const child of fullChildrenMap[cur] || []) if (!visited.has(child)) stack.push(child);
  }
  return out;
}
