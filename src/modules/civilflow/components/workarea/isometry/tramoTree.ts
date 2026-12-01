/** Árbol lateral de la isometría: agrupa ramales y bajantes por red y por nivel para el panel
 *  de la vista 3D. Es una función pura (sin canvas ni estado) para poder probar el orden de
 *  niveles sin montar la vista. Ej: cubierta C primero, luego P2, P1 y al final S1. */
import type { IsoBajante, IsoRamal } from './geometry.ts';

/** Lo único que el árbol necesita del catálogo de redes: código, nombre y color. */
export interface TramoTreeNetCatalog {
  id: string;
  name: string;
  col: string;
}

/** Datos de una red ya agrupados por `readDrawingAll`. */
export interface TramoTreeNetData {
  ramales: IsoRamal[];
  bajantes: IsoBajante[];
}

/** Un nivel del árbol con sus elementos y su etiqueta corta (C, P2, S1…). */
export interface TramoTreeNivel {
  nivel: number;
  label: string;
  ramales: IsoRamal[];
  bajantes: IsoBajante[];
}

/** Una red del árbol con sus niveles ya ordenados de arriba hacia abajo. */
export interface TramoTreeNet {
  netId: string;
  netName: string;
  netColor: string;
  niveles: TramoTreeNivel[];
}

/** Orden vertical: cubierta (99) primero, pisos de mayor a menor y sótanos al final
 *  (S1 antes que S2). Ej: rank(99) < rank(3) < rank(0) < rank(-1) < rank(-2). */
const rankNivel = (n: number): number => (n === 99 ? -Number.MAX_SAFE_INTEGER : -n);

/** Convierte el número de nivel en la etiqueta del árbol: 99 → C, 2 → P2, -1 → S1. */
const labelNivel = (n: number): string => (n < 0 ? `S${Math.abs(n)}` : n === 99 ? 'C' : `P${n}`);

/** Construye el árbol lateral: recorre el catálogo en su orden, omite redes inactivas o sin
 *  datos y descarta los fantasmas entre pisos (no son elementos propios del piso).
 *  Ej: red san con P2, P1 y S1 → san[P2, P1, S1]. */
export function buildTramoTree(
  nets: readonly TramoTreeNetCatalog[],
  dataByNet: Record<string, TramoTreeNetData | undefined>,
  activeNets: ReadonlySet<string>,
): TramoTreeNet[] {
  const tree: TramoTreeNet[] = [];
  for (const n of nets) {
    if (!activeNets.has(n.id)) continue;
    const netData = dataByNet[n.id];
    if (!netData || (netData.ramales.length === 0 && netData.bajantes.length === 0)) continue;
    const nivelMap: Record<number, { ramales: IsoRamal[]; bajantes: IsoBajante[] }> = {};
    for (const r of netData.ramales) {
      const niv = r.planNivel;
      if (!nivelMap[niv]) nivelMap[niv] = { ramales: [], bajantes: [] };
      nivelMap[niv].ramales.push(r);
    }
    for (const b of netData.bajantes) {
      // Los cross-floor ghosts son marcadores posicionales de una bajante ORIGEN de otro piso;
      // readDrawingAll los mezcla en el mismo array, así que aquí no cuentan como elemento real.
      if (b._isCrossFloorGhost) continue;
      const niv = b.planNivel;
      if (!nivelMap[niv]) nivelMap[niv] = { ramales: [], bajantes: [] };
      nivelMap[niv].bajantes.push(b);
    }
    const niveles = Object.entries(nivelMap)
      .sort(([a], [b]) => rankNivel(Number(a)) - rankNivel(Number(b)))
      .map(([nivel, data]) => ({
        nivel: Number(nivel),
        label: labelNivel(Number(nivel)),
        ...data,
      }));
    tree.push({ netId: n.id, netName: n.name, netColor: n.col || '#888', niveles });
  }
  return tree;
}
