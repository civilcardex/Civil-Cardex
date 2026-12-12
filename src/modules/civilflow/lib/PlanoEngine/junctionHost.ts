/** Selección del ramal anfitrión de una unión en T: decide sin mutar qué ramal se parte
 *  (o si es extremo con extremo) y en qué punto; aplicar el corte queda en junctionAutoSplit.
 *  Ej: entrante en [50,0] sobre [[0,0],[100,0]] → corte en segmento 0, vértice null. */
import type { PlanoRamal } from './PlanoState.ts';
import { sameNetGroup } from './drawingAngles.ts';
import { anclaTeeEnTronco } from './intersectionTrim.ts';
import { calcularDatosCorte, type DatosCorte } from './splitJunctionData.ts';

/** Tolerancia de contacto de las uniones (px de plano). */
const TOL = 0.5;

/** Lo mínimo del ramal entrante que la selección necesita leer (nada más del motor). */
export interface JunctionHostEntrante {
  id: string;
  net: string;
  piso?: string;
}

/** Entrada de la selección: el extremo a unir y los ramales candidatos en su orden actual. */
export interface JunctionHostEntrada {
  /** Ramales del plano, en el orden en que se recorren buscando anfitrión. */
  ramales: readonly PlanoRamal[];
  /** Ramal entrante (solo su identidad, red y piso se leen aquí). */
  entrante: JunctionHostEntrante;
  /** Extremo del entrante a unir (px de plano), ya apoyado sobre el cuerpo si hubo tee clasificada. */
  punto: number[];
  /** Tee ya clasificada: solo ese tronco cuenta y el corte va en el segmento/vértice dados; null si no hay. */
  anclaForzada: { troncoId: string; vertice: number | null; segmento: number } | null;
  /** ¿Se admite aterrizar sobre un vértice recto intermedio del anfitrión? (rci (Red Contra Incendio) y ramal desde guía). */
  admitirVerticeRecto: boolean;
  /** Ids ya descartados en este extremo (validación sin corte): la selección no los re-ofrece. */
  excluidos?: ReadonlySet<string>;
}

/** Decisión de la selección para un extremo: 'endpoint' = unión extremo con extremo (nada que
 *  partir); 'corte' = anfitrión elegido con segmento/vértice y piezas de calcularDatosCorte.
 *  Ej: vértice recto admitido en 1 → corte con vertice 1 y segIdx 1. */
export type JunctionHostDecision =
  | { kind: 'endpoint'; host: PlanoRamal }
  | { kind: 'corte'; host: PlanoRamal; vertice: number | null; segIdx: number; corte: DatosCorte };

/** Busca el primer anfitrión válido para el extremo, en orden de lista y sin mutar nada:
 *  coincidir con un vértice devuelve 'endpoint'; si no, el primer 'corte' admisible.
 *  Ej: punto [100,0] sobre [[0,0],[100,0]] → 'endpoint' (sin anfitrión válido → null). */
export function selectJunctionHost(entrada: JunctionHostEntrada): JunctionHostDecision | null {
  const { ramales, entrante, punto: ep, anclaForzada, admitirVerticeRecto, excluidos } = entrada;
  for (const existing of ramales) {
    if (excluidos?.has(existing.id)) continue;
    if (existing.id === entrante.id || !sameNetGroup(existing.net, entrante.net)) continue;
    if (existing.piso && entrante.piso && existing.piso !== entrante.piso) continue;
    if (anclaForzada && existing.id !== anclaForzada.troncoId) continue;
    if (!existing.pts || existing.pts.length < 2) continue;
    const ancla = anclaForzada ?? (admitirVerticeRecto ? anclaTeeEnTronco(existing, ep) : null);
    if (!ancla && existing.pts.some(([x, y]) => Math.hypot(x - ep[0], y - ep[1]) < TOL)) {
      return { kind: 'endpoint', host: existing };
    }
    const vertice = ancla?.vertice ?? null;
    let segIdx = ancla?.segmento ?? -1;
    for (let i = 0; !ancla && !admitirVerticeRecto && i < existing.pts.length - 1; i++) {
      const [ax, ay] = existing.pts[i];
      const [bx, by] = existing.pts[i + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 0.0001) continue;
      const t = ((ep[0] - ax) * dx + (ep[1] - ay) * dy) / lenSq;
      if (t < 0.02 || t > 0.98) continue;
      if (Math.hypot(ep[0] - (ax + t * dx), ep[1] - (ay + t * dy)) < TOL) {
        segIdx = i;
        break;
      }
    }
    if (segIdx === -1) continue;
    return {
      kind: 'corte',
      host: existing,
      vertice,
      segIdx,
      corte: calcularDatosCorte(existing, ep, vertice, segIdx),
    };
  }
  return null;
}

/** ¿Algún ramal normal (no tributario) tiene un vértice justo en el punto? Si lo hay, manda
 *  ese ramal como padre de los tributarios del punto; si no, null.
 *  Ej: RS1 con vértice [100,0] compartido → 'RS1'; un tributario solo en el punto → null. */
export function ramalNormalEnPunto(entrada: {
  ramales: readonly PlanoRamal[];
  entrante: JunctionHostEntrante;
  punto: number[];
}): string | null {
  const { ramales, entrante, punto: ep } = entrada;
  for (const ex of ramales) {
    if (
      ex.id !== entrante.id &&
      sameNetGroup(ex.net, entrante.net) &&
      (!ex.piso || !entrante.piso || ex.piso === entrante.piso) &&
      ex.tipo !== 'tributario' &&
      !!ex.pts &&
      ex.pts.some(([x, y]) => Math.hypot(x - ep[0], y - ep[1]) < TOL)
    ) {
      return ex.id;
    }
  }
  return null;
}
