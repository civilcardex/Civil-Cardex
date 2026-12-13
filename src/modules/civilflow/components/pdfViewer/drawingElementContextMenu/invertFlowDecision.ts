import {
  junctionHasIncomingFlow,
  junctionRespectsTributarioDirection,
} from '../../../utils/flowDirection.ts';
import { aparatoEnExtremoInvalido } from '../../../lib/PlanoEngine/drawingFlow.ts';
import type { PlanoBajante, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';

/** Suma las UC (Unidades de Consumo) de un ramal SOLO en el plano cargado: la clave incluye el plano, así el mismo código en otro piso no cuenta.
 * Ej: clave `af_R1_10` con planId `10` y { lava: 2 } -> { planId: '10', total: 2 }; con planId `20` -> { planId: null, total: 0 }. */
export function ucInfoFromRecords(
  all: Record<string, Record<string, number>>,
  net: string,
  ramalId: string,
  planId: string,
): { planId: string | number | null; total: number } {
  if (!planId) return { planId: null, total: 0 };
  const rec = all[`${net}_${ramalId}_${planId}`];
  if (!rec) return { planId: null, total: 0 };
  const total = Object.values(rec).reduce((s, n) => s + (n || 0), 0);
  return total > 0 ? { planId, total } : { planId: null, total: 0 };
}

/** Decide si invertir el sentido exige preguntar a dónde van las UC (Unidades de Consumo): solo con carga asignada Y un ramal vecino directo. Ej: total 3 y 2 vecinos -> true; total 3 y 0 vecinos -> false. */
export function invertNeedsUcMoveConfirmation(ucTotal: number, neighborCount: number): boolean {
  return ucTotal > 0 && neighborCount > 0;
}

/** Un tributario fuera de af (Agua Fria)/ac (Agua Caliente)/gas (Gas) tiene la cola fija hacia la unión y no admite invertir el flujo. Ej: tributario san (Sanitaria) -> true; tributario af -> false. */
export function tributaryFlowBlocked(r: Pick<PlanoRamal, 'tipo' | 'net'>): boolean {
  return r.tipo === 'tributario' && !['af', 'ac', 'gas'].includes(r.net);
}

/** Resultado de evaluar el ramal ya invertido: bloqueos y avisos que el menú decide en orden. Ej: aparato inválido en un extremo -> apparatusInvalid true aunque no haya entrante. */
export interface InvertPostFlipEvaluation {
  tributaryBlocked: boolean;
  apparatusInvalid: boolean;
  noOutlet: boolean;
  warnNoIncoming: boolean;
}

/** Extremos de un ramal sin repetir el punto compartido entre los dos propios (un solo punto cuenta una vez). Ej: ramal de un punto [5,5]-[5,5] -> [[5,5]]. */
function endpointsOf(r: PlanoRamal): number[][] {
  if (!r.pts || r.pts.length === 0) return [];
  const pts = [r.pts[0], r.pts[r.pts.length - 1]];
  return pts.filter((pt, i) => i === 0 || pt[0] !== pts[0][0] || pt[1] !== pts[0][1]);
}

/** Evalúa el estado REAL ya invertido (post-flip): aparato inválido, unión sin salida y aviso sin entrante; el que aplica decide el orden (aparato inválido antes que sin salida).
 * Ej: dos ramales que terminan en la misma unión, uno con aparato en ese extremo -> apparatusInvalid y noOutlet en true. */
export function evaluateInvertPostFlip(
  ramales: PlanoRamal[],
  bajantes: PlanoBajante[],
  aId: string,
  bId: string | null,
  net: string,
  nivelLabel?: string,
): InvertPostFlipEvaluation {
  const targets = [
    ramales.find((x) => x.id === aId),
    bId ? ramales.find((x) => x.id === bId) : undefined,
  ].filter((r): r is PlanoRamal => !!r);
  const seen = new Set<string>();
  const endpoints: number[][] = [];
  for (const r of targets) {
    for (const ep of endpointsOf(r)) {
      const key = `${ep[0]},${ep[1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      endpoints.push(ep);
    }
  }
  return {
    tributaryBlocked: targets.some((r) => tributaryFlowBlocked(r)),
    apparatusInvalid: targets.some((r) =>
      aparatoEnExtremoInvalido(ramales, bajantes, r, nivelLabel),
    ),
    noOutlet: !endpoints.every((ep) => junctionRespectsTributarioDirection(ramales, net, ep)),
    warnNoIncoming:
      ['af', 'ac', 'gas'].includes(net) &&
      !endpoints.every((ep) => junctionHasIncomingFlow(ramales, net, ep)),
  };
}
