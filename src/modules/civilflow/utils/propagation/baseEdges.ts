import { cntVacio, type Arista, type Cnt } from './counting.ts';

/** ¿Hay camino de CARGA (quién alimenta a quién) de un ramal a otro? Evita doble conteo y bucles al decidir aristas base. Ej: adj A→B→C, alcanzaPorCarga(adj,'A','C') → true. @returns true si el destino es alcanzable. */
export function alcanzaPorCarga(
  adj: Map<string, Set<string>>,
  origen: string,
  destino: string,
): boolean {
  if (origen === destino) return true;
  const vistos = new Set<string>([origen]);
  const cola = [origen];
  while (cola.length > 0) {
    const actual = cola.pop() as string;
    for (const sig of adj.get(actual) || []) {
      if (sig === destino) return true;
      if (!vistos.has(sig)) {
        vistos.add(sig);
        cola.push(sig);
      }
    }
  }
  return false;
}

/** Colector de aristas con deduplicación por tipo|origen|destino: la misma arista jamás se emite dos veces ni de un nodo a sí mismo. Ej: addArista('A','B','carga') dos veces → una sola arista. */
export function crearColectorAristas(): {
  aristas: Arista[];
  addArista: (from: string, to: string, tipo: Arista['tipo']) => void;
} {
  const aristas: Arista[] = [];
  const aristaViva = new Set<string>();
  const addArista = (from: string, to: string, tipo: Arista['tipo']): void => {
    if (from === to) return;
    const k = `${tipo}|${from}|${to}`;
    if (aristaViva.has(k)) return;
    aristaViva.add(k);
    aristas.push({ from, to, tipo });
  };
  return { aristas, addArista };
}

/** Aristas base entre salidas de un nudo: hacia las continuaciones (todas las salidas no entrantes si no se identificó ninguna) y solo si no hay ya camino de carga entre ambas en ningún sentido, para no duplicar lo que ya llega por carga. Ej: dos salidas ya alcanzables por carga → sin arista base. */
export function agregarAristasBaseEntreSalidas(params: {
  salidas: string[];
  entSet: ReadonlySet<string>;
  contGlobal: ReadonlySet<string>;
  cargaAdj: Map<string, Set<string>>;
  addArista: (from: string, to: string, tipo: Arista['tipo']) => void;
}): void {
  const { salidas, entSet, contGlobal, cargaAdj, addArista } = params;
  for (const s1 of salidas) {
    for (const s2 of salidas) {
      if (s1 === s2 || entSet.has(s2)) continue;
      // Solo hacia continuaciones (la lateral alimenta la principal; entre laterales
      // o hacia laterales no hay aporte). Sin continuación identificable: clásico.
      if (contGlobal.size > 0 && !contGlobal.has(s2)) continue;
      // Sin doble conteo ni inversión: si ya hay camino de carga entre ambas en
      // cualquier sentido, la base sobra (llega por la vía de carga).
      if (alcanzaPorCarga(cargaAdj, s1, s2) || alcanzaPorCarga(cargaAdj, s2, s1)) continue;
      addArista(s1, s2, 'base');
    }
  }
}

/** Unión solo de salidas (doctrina RAC6): las piezas CON aparato propio alimentan a las VACÍAS con aristas base, para que cada aparato baje ×1 sin duplicar copias.
 *  Ej: dos salidas, una con carga manual y otra vacía → una sola arista base con-carga→vacía. */
export function agregarAristasSoloSalidas(params: {
  salidas: string[];
  disk: Record<string, Cnt>;
  libros: Record<string, Cnt>;
  librosTrib: Record<string, Cnt>;
  cargaAdj: Map<string, Set<string>>;
  addArista: (from: string, to: string, tipo: Arista['tipo']) => void;
}): void {
  const { salidas, disk, libros, librosTrib, cargaAdj, addArista } = params;
  // Unión SOLO DE SALIDAS (orig. usuario RAC6: todas las flechas hacia afuera): la
  // malla clásica duplicaba cada aparato (cada par se alcanzaba por carga Y base).
  // Doctrina: las piezas CON aparato propio alimentan a las VACÍAS — cada aparato
  // baja ×1 y las que tienen no reciben copias (estable entre corridas).
  const manualDePieza = (k: string): Cnt => {
    const cur = disk[k] || {};
    const prev = libros[k] || {};
    const prevTrib = librosTrib[k] || {};
    const out: Cnt = {};
    for (const kk of new Set([
      ...Object.keys(cur),
      ...Object.keys(prev),
      ...Object.keys(prevTrib),
    ])) {
      out[kk] = Math.max(0, (cur[kk] || 0) - (prev[kk] || 0) - (prevTrib[kk] || 0));
    }
    return out;
  };
  const conCarga = salidas.filter((k) => !cntVacio(manualDePieza(k)));
  // Set de las salidas con carga: el .includes por cada salida vacía era O(n²).
  const setConCarga = new Set(conCarga);
  const vacias = salidas.filter((k) => !setConCarga.has(k));
  for (const s of conCarga) {
    if (!cargaAdj.has(s)) cargaAdj.set(s, new Set());
    for (const v of vacias) {
      addArista(s, v, 'base');
      cargaAdj.get(s)!.add(v);
    }
  }
}

/** Índice de aristas por destino para que la búsqueda por nodo no escanee todas. Ej: dos aristas a 'B' → mapa B → [ambas]. */
export function indexarAristasPorDestino(aristas: Arista[]): Map<string, Arista[]> {
  const aristasPorDestino = new Map<string, Arista[]>();
  for (const a of aristas) {
    if (!aristasPorDestino.has(a.to)) aristasPorDestino.set(a.to, []);
    aristasPorDestino.get(a.to)!.push(a);
  }
  return aristasPorDestino;
}
