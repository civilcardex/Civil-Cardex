// Decisión pura de la asociación ENTRE PISOS (bajante/montante): sentido del flujo,
// alineación ya capturada por el llamador y qué piso queda arriba. No escribe nada ni
// lee storage: quien llama captura antes la alineación y la traducción entre láminas, y
// después aplica esta decisión con sus escrituras en el orden de siempre.
// Ej: BAN1 del piso 2 (npt (nivel de piso topografico) 3) hacia BAN2 del piso 1 (npt 0)
// -> el de arriba marca 'baja' y el fantasma XFG (fantasma entrepisos) marca 'sube'.
import { pisoCorto } from '../constants';
import { ldesvioIdFor } from './crossFloorStorage.ts';
import type { CrossFloorGhost } from '../lib/shared/crossFloorGhostTypes.ts';
import type { AssocEndpoint } from './bajanteAssoc/index.ts';

/** Traductor de un punto entre láminas (px de un piso a px de otro): lo inyecta el
 *  llamador ya capturado (aFrameDe), para que la construcción de abajo no lea storage. */
export type FrameTranslator = (
  pt: { x: number; y: number },
  fromPlanId: string,
  toPlanId: string,
) => { x: number; y: number };

/** Decisión concreta de una asociación source→target, sin escribir: punteros
 *  `planId|id` de cada extremo, sentidos que cada extremo debe recibir, si están
 *  alineados (si no, toca LD_ (ramal desvio entrepisos)) y quién es el piso de arriba.
 *  Ej: sourceDireccion 'baja' con upper = source cuando el destino queda abajo. */
export interface BajanteAssociationDecision {
  /** Puntero que escribe `source`: `${target.planId}|${target.id}`. */
  linkValue: string;
  /** Puntero que escribe `target`: `${source.planId}|${source.id}`. */
  reverseValue: string;
  /** El destino está en un piso más bajo que el origen (por NPT (nivel de piso topografico)). */
  targetIsBelow: boolean;
  /** Alguno de los dos extremos es de la red rci (Red Contra Incendio): sentido fijo 'sube'. */
  esRci: boolean;
  /** Dirección que recibe el `source` (el de arriba marca 'baja', el fantasma la inversa). */
  sourceDireccion: 'sube' | 'baja';
  /** Dirección que lleva el fantasma XFG del enlace (inversa de la del source). */
  ghostDireccion: 'sube' | 'baja';
  /** Los dos extremos caen en el mismo punto del edificio (capturado antes con isAligned). */
  aligned: boolean;
  /** Extremo del piso superior (por NPT); en empate de NPT es el `target`, como siempre. */
  upper: AssocEndpoint;
  /** Extremo del piso inferior (por NPT). */
  lower: AssocEndpoint;
}

/** Datos de representación entre pisos ya construidos, sin escribir: el fantasma XFG
 *  listo para guardar, el LD_ (ramal desvio entrepisos) que toca crear solo si no están
 *  alineados, su desplazamiento y el diámetro que el inferior hereda del superior.
 *  Ej: upperEnLower = el de arriba traducido a la hoja de abajo, ghostPos al revés. */
export interface BajanteAssociationRepresentation {
  upper: AssocEndpoint;
  lower: AssocEndpoint;
  /** Id determinista del desvío: `LD_<id del superior>`. */
  ldId: string;
  /** El `upper` en el frame (px) del piso `lower`: ahí viven el anillo y el LD_ (ramal desvio entrepisos). */
  upperEnLower: { x: number; y: number };
  /** El `lower` en el frame (px) del piso `upper`: ahí va el marcador XFG del piso superior. */
  ghostPos: { x: number; y: number };
  /** Desplazamiento del anillo en el inferior: de `lower` al punto traducido del superior. */
  desplazamiento: { dx: number; dy: number; Ldesvio: string };
  /** Fantasma XFG (fantasma entrepisos) completo, listo para escribir en el piso superior. */
  ghost: CrossFloorGhost;
  /** Hay que crear el LD_ y el anillo: solo cuando los extremos NO están alineados. */
  crearLdesvio: boolean;
  /** Diámetro que el inferior adopta del superior, o null si no hay cambio que escribir. */
  dNominalHeredado: string | null;
}

/** Decide sentido y roles source→target sin tocar disco ni motor: el extremo de ARRIBA
 *  marca 'baja' y el fantasma XFG (fantasma entrepisos) 'sube'; con rci (Red Contra Incendio)
 *  en cualquier extremo ambos quedan 'sube'. Ej: source npt (nivel de piso topografico) 3, target npt 0 → upper = source.
 *  @param aligned - alineación ya capturada por el llamador (isAligned lee orígenes de
 *    calibración guardados; aquí entra como dato para no leer storage).
 *  @returns la decisión completa; ej: source en npt 3 y target en npt 0 → upper = source,
 *    sourceDireccion 'baja', ghostDireccion 'sube'. */
export function decideBajanteAssociation(
  source: AssocEndpoint,
  target: AssocEndpoint,
  aligned: boolean,
): BajanteAssociationDecision {
  const linkValue = `${target.planId}|${target.id}`;
  const reverseValue = `${source.planId}|${source.id}`;
  const targetIsBelow = target.npt < source.npt;
  const esRci = source.net === 'rci' || target.net === 'rci';
  const sourceDireccion: 'sube' | 'baja' = esRci ? 'sube' : targetIsBelow ? 'baja' : 'sube';
  const ghostDireccion: 'sube' | 'baja' = esRci ? 'sube' : targetIsBelow ? 'sube' : 'baja';
  const upper = targetIsBelow ? source : target;
  const lower = targetIsBelow ? target : source;
  return {
    linkValue,
    reverseValue,
    targetIsBelow,
    esRci,
    sourceDireccion,
    ghostDireccion,
    aligned,
    upper,
    lower,
  };
}

/** Construye los datos de representación entre pisos (fantasma, LD_ y desplazamiento)
 *  desde una decisión ya tomada, sin escribir: la traducción entre hojas la aporta
 *  `translate` inyectado (aFrameDe capturado por el llamador en el mismo punto de antes).
 *  Ej: con hojas corridas, upperEnLower trae al de arriba a los px de la hoja de abajo. */
export function buildBajanteAssociationRepresentation(
  decision: BajanteAssociationDecision,
  translate: FrameTranslator,
): BajanteAssociationRepresentation {
  const { upper, lower } = decision;
  const ldId = ldesvioIdFor(upper.id);
  const upperEnLower = translate({ x: upper.x, y: upper.y }, upper.planId, lower.planId);
  const ghostPos = translate({ x: lower.x, y: lower.y }, lower.planId, upper.planId);
  const ghost: CrossFloorGhost = {
    id: `XFG_${lower.id}_${lower.planId}`,
    net: lower.net,
    code: lower.code || lower.id,
    x: ghostPos.x,
    y: ghostPos.y,
    dNominal: upper.dNominal || lower.dNominal || '',
    direccion: decision.ghostDireccion,
    parentDireccion: decision.sourceDireccion,
    piso: pisoCorto(lower.nivelN),
    sourcePlanId: lower.planId,
    sourceBajanteId: lower.id,
    targetBajanteId: upper.id,
    layout: 2,
  };
  return {
    upper,
    lower,
    ldId,
    upperEnLower,
    ghostPos,
    desplazamiento: {
      dx: upperEnLower.x - lower.x,
      dy: upperEnLower.y - lower.y,
      Ldesvio: ldId,
    },
    ghost,
    crearLdesvio: !decision.aligned,
    dNominalHeredado: upper.dNominal && upper.dNominal !== lower.dNominal ? upper.dNominal : null,
  };
}
