/**
 * Datos puros del corte de una unión en T (M-03, revisión 2026-12-11): al partir un ramal
 * existente en la unión se calculan la porción aguas arriba, la aguas abajo, el reparto de
 * accesorios intermedios y los datos del extremo lejano que viajan al tramo nuevo. NO toca
 * el motor: la aplicación (mutar `existing`, crear `downstream`) queda en junctionAutoSplit.
 * Ej: vertice 1 con accMed1 y accMed2 → accUp {accMed1}, accDown {accMed1} (reindexado).
 */
import type { PlanoRamal } from './PlanoState.ts';

export interface DatosCorte {
  /** Vértices de la porción que se queda en `existing` (aguas arriba) + el punto de unión. */
  upstreamPts: number[][];
  /** Vértices de la porción nueva (unión + resto del recorrido). */
  downstreamPts: number[][];
  /** accMed que se queda en `existing` (índices sin desplazar). */
  accUp: Record<string, string>;
  /** accMed que viaja al tramo nuevo (reindexado desde la unión). */
  accDown: Record<string, string>;
  /** Accesorio que queda en el extremo de unión de `existing` (o '' si no hay). */
  accesorioFinUnion: string;
  /** Datos del extremo lejano pre-división, que pertenecen al tramo nuevo. */
  far: {
    accesorio: string;
    diametro: string;
    aparato: string;
    sifonLabel: [number, number] | undefined;
    etiquetaFin: [number, number] | undefined;
    fin: string;
  };
  /** Etiquetas de extremo que sobreviven en `existing` (solo la de inicio, si había). */
  extremosEtiquetasRestantes: PlanoRamal['extremosEtiquetas'];
}

/** Calcula el reparto de un corte en la unión `ep` sobre `existing`.
 *  @param existing - Ramal que se parte (solo se LEEN sus datos).
 *  @param ep - Punto de unión ya proyectado sobre el cuerpo.
 *  @param vertice - Índice de vértice exacto de la unión, o null si cae a mitad de segmento.
 *  @param segIdx - Segmento del corte (se usa cuando `vertice` es null).
 *  @returns Porciones, accesorios repartidos y datos del extremo lejano.
 */
export function calcularDatosCorte(
  existing: Pick<
    PlanoRamal,
    | 'pts'
    | 'accMed'
    | 'accesorioFin'
    | 'diametroFin'
    | 'aparatoFin'
    | 'sifonLabelFin'
    | 'extremosEtiquetas'
    | 'fin'
  >,
  ep: number[],
  vertice: number | null,
  segIdx: number,
): DatosCorte {
  const inicioContinuacion = segIdx + 1;
  const upstreamPts = [...existing.pts.slice(0, vertice ?? inicioContinuacion), ep];
  const downstreamPts = [ep, ...existing.pts.slice(inicioContinuacion)];
  const accDown: Record<string, string> = {};
  const accUp: Record<string, string> = {};
  for (const [key, val] of Object.entries(existing.accMed || {})) {
    const idx = Number(/^accMed(\d+)$/.exec(key)?.[1]);
    if (idx >= inicioContinuacion) accDown[`accMed${idx - inicioContinuacion + 1}`] = val;
    else accUp[key] = val;
  }
  const far = {
    accesorio: existing.accesorioFin ?? '',
    diametro: existing.diametroFin ?? '',
    aparato: existing.aparatoFin ?? '',
    sifonLabel: existing.sifonLabelFin,
    etiquetaFin: existing.extremosEtiquetas?.fin,
    fin: existing.fin ?? '',
  };
  const keyUnion = `accMed${vertice}`;
  const accesorioFinUnion = vertice === null ? '' : accUp[keyUnion] || '';
  if (vertice !== null) delete accUp[keyUnion];
  return {
    upstreamPts,
    downstreamPts,
    accUp,
    accDown,
    accesorioFinUnion,
    far,
    extremosEtiquetasRestantes: existing.extremosEtiquetas?.ini
      ? { ini: existing.extremosEtiquetas.ini }
      : undefined,
  };
}
