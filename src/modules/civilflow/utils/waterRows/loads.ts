/**
 * Cargas de la red: elige la raíz del árbol de presiones (isAC2 → tramo que toca un CALENT →
 * tramo con más conexiones) y acumula por tramo la UC (Unidades de Consumo) total y su Q (Caudal)
 * probable (perfil nacional del país si hay datos; si no, Hunter histórico v1), el árbol de
 * padres (BFS) y la UD propia (carga de la clave − la heredada del libro de presiones).
 * Ej: RS1 con 2 lavamanos (1 UC) → udPropia 1 y Qprob = K·f(1) = 0.116 L/s con 2 descargas.
 */
import { calcUCparcial } from '../componentHelpers.tsx';
import { demandaSuministroViva, redondearQLps } from '../waterDemand/demandLive.ts';
import { leerHeredadosPresion } from '../propagation';
import { tramoKeyOf } from '../keys.ts';
import { isAC2 } from '../waterRowsShared.ts';
import type { Tramo } from '../../context/tramosReducer';
import type { AparatoUc } from './types.ts';

/** Elige la clave del tramo raíz (fuente de suministro); null si la red no tiene conexiones. */
export function pickRootKey(tramos: Tramo[], adj: Record<string, Set<string>>): string | null {
  // Probar ambas heurísticas de raíz sin importar el tipo de red (no solo "AF usa isAC2, AC usa
  // CALENT") — una red AC alimentada indirectamente, o cuyo tramo troncal no lleva literalmente
  // un código 'CALENT', antes no encontraba raíz aquí y caía silenciosamente a la suma no
  // dirigida de componente completa de computeComponentTotals (todo tramo mostrando el mismo
  // total general) sin ninguna indicación de que algo había salido mal.
  // índice de claves de tramo: el .some por cada nodo de la adyacencia era O(n²).
  const clavesDeTramo = new Set(tramos.map((t) => tramoKeyOf(t)));
  const rootT =
    tramos.find(isAC2) ||
    tramos.find(
      (t) => String(t.ini || '').startsWith('CALENT') || String(t.fin || '').startsWith('CALENT'),
    );
  let rootKey = rootT ? tramoKeyOf(rootT) : null;
  // Ninguna heurística encontró raíz (p. ej. una red AC sin tramo de calentador dibujado aún, o
  // con nomenclatura ini/fin no estándar) — caer a ninguna raíz significaba que
  // computeDirectedTotals terminaba en la suma no dirigida de componente completa de
  // computeComponentTotals (todo tramo mostrando el total general idéntico, que es el síntoma
  // exacto "todos con el mismo caudal"). Aproximar el tronco en su lugar: el tramo con más
  // conexiones es el mejor sustituto disponible de "lo más cercano a la fuente" sin que haya uno
  // identificable explícitamente.
  if (!rootKey) {
    let bestKey: string | null = null,
      bestDeg = -1;
    for (const k of Object.keys(adj)) {
      if (!clavesDeTramo.has(k)) continue;
      const deg = adj[k]?.size || 0;
      if (deg > bestDeg) {
        bestDeg = deg;
        bestKey = k;
      }
    }
    if (bestDeg > 0) rootKey = bestKey;
  }
  return rootKey;
}

/** Cuenta tanques y válvulas de un tramo según sus aparatos (solo cantidad > 0 y descarga conocida): el método tabulado elige columna con esto. Ej: 1 inodoro de tanque + 2 duchas de válvula → { tanques: 1, valvulas: 2 }. */
export function contarDescargas(t: Tramo, AP: AparatoUc[]): { tanques: number; valvulas: number } {
  let tanques = 0;
  let valvulas = 0;
  for (const ap of AP) {
    const cant = t.fixtures?.[ap.id] || 0;
    if (cant <= 0 || !ap.descarga) continue;
    if (ap.descarga === 'tanque') tanques += cant;
    else valvulas += cant;
  }
  return { tanques, valvulas };
}

/** Mapas de carga resultantes: UC total, Q probable Hunter, árbol de padres y UC propia. */
export interface LoadsResult {
  componentTotalMap: Record<string, number>;
  qpropMap: Record<string, number>;
  tramoParentOf: Record<string, string>;
  propiaMap: Record<string, number>;
}

/** Lee la carga propagada y resuelve los padres que alimentan cada tramo. El Q de cada tramo sale del perfil nacional del país cuando el tramo trae descargas identificadas; si no, conserva Hunter histórico v1. */
export function computeNetworkLoads(
  tramos: Tramo[],
  adj: Record<string, Set<string>>,
  rootKey: string | null,
  AP: AparatoUc[],
  pais?: string,
  red: 'af' | 'ac' = 'af',
): Omit<LoadsResult, 'propiaMap'> {
  // Dirigido (enraizado en la fuente real de suministro), no la componente conectada no dirigida
  // completa — ver connectionGraph.ts. Una rama que alimenta un fixture debe mostrar solo SU
  // total acumulado propio, no la demanda de todo el edificio solo porque hidráulicamente sea
  // parte de la misma red.
  // CARGA PROPAGADA (orig. usuario): las claves de aparatos ya traen la carga acumulada
  // escrita por propagarAparatosPresion (propia + heredada aguas arriba). El total del tramo
  // es SU carga directamente — acumular el subárbol encima duplicaría lo que ya viene en la
  // clave. mergeBranches queda para conectividad/etiquetas, ya no reescribe totales.
  const componentTotalMap: Record<string, number> = {};
  for (const t of tramos) {
    componentTotalMap[tramoKeyOf(t)] = calcUCparcial(t, AP, 'uc');
  }
  // La carga del tramo ya incluye los aparatos propagados. Las descargas (tanque/válvula) se
  // cuentan de los MISMOS fixtures para que el método tabulado elija su columna.
  const qpropMap: Record<string, number> = {};
  for (const t of tramos) {
    const key = tramoKeyOf(t);
    const { tanques, valvulas } = contarDescargas(t, AP);
    qpropMap[key] = redondearQLps(
      demandaSuministroViva(pais, componentTotalMap[key] || 0, red, { tanques, valvulas }).qLps,
    );
  }

  const nodeParentOf: Record<string, string> = {};
  if (rootKey) {
    const visited = new Set<string>([rootKey]);
    const queue = [rootKey];
    while (queue.length > 0) {
      const node = queue.shift()!;
      for (const neighbor of adj[node] || new Set<string>()) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          nodeParentOf[neighbor] = node;
          queue.push(neighbor);
        }
      }
    }
  }

  const tramoKeySet = new Set(tramos.map((t) => tramoKeyOf(t)));
  const tramoParentOf: Record<string, string> = {};
  for (const t of tramos) {
    const key = tramoKeyOf(t);
    let cur = nodeParentOf[key];
    while (cur && !tramoKeySet.has(cur)) cur = nodeParentOf[cur];
    if (cur) tramoParentOf[key] = cur;
  }

  return { componentTotalMap, qpropMap, tramoParentOf };
}

/** Añade la carga propia que muestran las memorias. Ej: total 4 y heredada 2 dan 2 propias. */
export function computeLoads(
  tramos: Tramo[],
  adj: Record<string, Set<string>>,
  rootKey: string | null,
  AP: AparatoUc[],
  pais?: string,
  red: 'af' | 'ac' = 'af',
): LoadsResult {
  const cargas = computeNetworkLoads(tramos, adj, rootKey, AP, pais, red);
  // UD PROPIA = carga de la clave − heredada del libro: lo nacido en el tramo más lo
  // plegado por sus tributarios (orig. usuario: lo propagado por tributarios cuenta en
  // propia). El plegado vive DENTRO de la carga y fuera del libro her, así que queda
  // incluido sin sumarlo aparte.
  const propiaMap: Record<string, number> = {};
  for (const t of tramos) {
    const hered = t._aparatosKey ? leerHeredadosPresion(t._aparatosKey) : {};
    let hUc = 0;
    for (const d of AP) hUc += (hered[d.id] || 0) * (Number(d.uc) || 0);
    propiaMap[tramoKeyOf(t)] = Math.max(0, calcUCparcial(t, AP, 'uc') - hUc);
  }

  return { ...cargas, propiaMap };
}
