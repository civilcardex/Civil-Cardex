/** Árbol de fuentes del panel de aparatos: red efectiva, tramo del piso y destino contable (UC (Unidades de Consumo)/UD (Unidades de Desague)).
 *  Ej: calentador anclado en af (Agua Fria) cuenta en ac (Agua Caliente). */
import { buildSanConnectivity, type MergedApBase } from '../../utils/sanitaryRows.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { Tramo } from '../../context/tramosReducer.ts';
import { etiquetaDelTarget } from './useFixturePanelModel.ts';
import { isCountableTarget, type SelectableTarget } from '../fixturesStorage.ts';
import type { AparatoItem } from './panelItems.ts';

const HIDROSAN_IDS = new Set(['af', 'ac', 'san']);
const GAS_ID = 'gas';

/** Entrada del árbol de fuentes del panel. Ej: rejillasArea true fuerza la red gas (Gas) aunque la pestaña sea af (Agua Fria). */
export interface ResolverArbolFuentesInput {
  activeNet: string;
  selElement: SelectableTarget | null;
  rejillasArea?: boolean;
  planId?: string | number;
  tramosSan: Tramo[];
  plans: PlanItem[];
  /** Aparatos de la red; sin ellos no se arma la conectividad san (Sanitaria). Ej: el memo del panel lo pasa tras calcular items. */
  items?: AparatoItem[];
  /** Etiqueta de nivel del motor para el sufijo de piso. Ej: 'Piso 1' → destino 'RS1-P1'. */
  nivelLbl?: string;
}

/** Derivaciones del panel: red efectiva, bajante san (Sanitaria)/ll (Lluvias), tramos del piso y claves del destino. Ej: contador → target CNT1 y storageKey con su planId. */
export interface ArbolFuentes {
  netId: string;
  isGas: boolean;
  isHidro: boolean;
  isAfAc: boolean;
  visible: boolean;
  esBajSanOLl: boolean;
  isBajanteSan: boolean;
  samePlan: (t: { planId?: string | number }) => boolean;
  tramosPiso: Tramo[];
  sanConnectivity: ReturnType<typeof buildSanConnectivity> | null;
  target: SelectableTarget | null;
  targetId: string | null;
  gasTargetKey: string | null;
  targetLbl: string;
  storageKey: string | null;
}

/** Entrada de la red efectiva. Ej: rejillasArea true fuerza gas (Gas). */
export interface ResolverRedEfectivaInput {
  activeNet: string;
  selElement: SelectableTarget | null;
  rejillasArea?: boolean;
}

/** Red efectiva y visibilidad del panel. Ej: calentador en af (Agua Fria) → netId ac (Agua Caliente). */
export interface RedEfectiva {
  netId: string;
  isGas: boolean;
  isHidro: boolean;
  isAfAc: boolean;
  visible: boolean;
  esBajSanOLl: boolean;
  isBajanteSan: boolean;
}

/** Resuelve solo la red efectiva, sin tocar tramos. Ej: pestaña af (Agua Fria) con calentador ac (Agua Caliente) → 'ac'. */
export function resolverRedEfectiva({
  activeNet,
  selElement,
  rejillasArea,
}: ResolverRedEfectivaInput): RedEfectiva {
  // Un bajante de calentador es siempre elemento AC (net 'ac') aunque el usuario lo ancle estando
  // en la red AF — sus aparatos deben caer en `ac_<id>_<planId>` para que el ramal sintético
  // AC-01-{id} (buildTramos) los tome en la tabla de selección de calentador. Usar activeNet aquí
  // los escribiría bajo `af_<id>_<planId>` y la tabla del calentador no leería nada.
  const netId = rejillasArea
    ? 'gas' // el área de sector siempre cuanta gasodomésticos, sea cual sea la pestaña activa
    : selElement?.tipo === 'calentador'
      ? selElement.net || 'ac'
      : activeNet;
  const isGas = netId === GAS_ID;
  const isHidro = HIDROSAN_IDS.has(netId);
  const isAfAc = netId === 'af' || netId === 'ac';
  const visible = isHidro || isGas;

  // Elemento "agregable" en el panel: bajantes/cajas/bomba en redes de bajante + MONTANTES
  // (orig. usuario: asociación entre pisos aplica igual) en cualquier red de suministro.
  const esBajSanOLl =
    selElement?.tipo === 'bajante' ||
    selElement?.tipo === 'caja_san' ||
    selElement?.tipo === 'caja_ll' ||
    selElement?.tipo === 'bomba';
  const isBajanteSan =
    selElement?.tipo === 'montante' || (esBajSanOLl && (netId === 'san' || netId === 'll'));

  return { netId, isGas, isHidro, isAfAc, visible, esBajSanOLl, isBajanteSan };
}

/** Entrada del destino contable. Ej: contador se normaliza a CNT1. */
export interface ResolverDestinoInput {
  selElement: SelectableTarget | null;
  rejillasArea?: boolean;
  netId: string;
  planId?: string | number;
  /** Etiqueta de nivel del motor para el sufijo de piso. Ej: 'Piso 1' → 'RS1-P1'. */
  nivelLbl?: string;
}

/** Destino contable del panel. Ej: ramal contable conserva su referencia y su id. */
export interface DestinoContable {
  target: SelectableTarget | null;
  targetId: string | null;
  gasTargetKey: string | null;
  targetLbl: string;
  storageKey: string | null;
}

/** Destino contable sin claves: elemento elegible o contador normalizado. Ej: ramal contable conserva su referencia. */
export function resolverTargetContable(
  selElement: SelectableTarget | null,
  rejillasArea?: boolean,
): SelectableTarget | null {
  return isCountableTarget(selElement) || (rejillasArea && selElement?.id?.startsWith('AR'))
    ? selElement
    : selElement?.tipo === 'contador'
      ? { ...selElement, id: 'CNT1' }
      : null;
}

/** Resuelve solo el destino contable, sin filtrar tramos. Ej: sin destino → claves null y etiqueta ''. */
export function resolverDestino({
  selElement,
  rejillasArea,
  netId,
  planId,
  nivelLbl,
}: ResolverDestinoInput): DestinoContable {
  const target = resolverTargetContable(selElement, rejillasArea);
  const targetId = target?.id || null;
  // Clave GAS_ACC compuesta por plano (los ids REPITEN entre pisos): sin esto, RS1 en P1 y P2
  // sumaban accesorios en la MISMA entrada y ΔP inflada en ambas (auditoría F-3).
  const gasTargetKey = target
    ? `gas_${target.id}_${(target as { planId?: string | number }).planId ?? 'x'}`
    : null;
  // Etiqueta COMPLETA con sufijo de piso (p. ej. "RS1-P1"/"BAN2-P1") — la misma del canvas
  // (orig. usuario pt. 2). Reactiva: selElement se re-deriva en cada dirty del engine.
  const targetLbl = etiquetaDelTarget(target, {
    rejillasArea,
    nivelLbl,
  });
  const storageKey = targetId
    ? planId
      ? `${netId}_${targetId}_${planId}`
      : `${netId}_${targetId}`
    : null;

  return { target, targetId, gasTargetKey, targetLbl, storageKey };
}

/** ¿El tramo pertenece al piso actual? Ej: planId 'P1' descarta un tramo de 'P2' y conserva uno sin planId. */
export function esMismoPlan(
  planId: string | number | undefined,
  t: { planId?: string | number },
): boolean {
  return planId == null || t.planId == null || String(t.planId) === String(planId);
}

/** Filtra los tramos del piso actual en una sola pasada. Ej: BAN1-P1 y BAN1-P2 (mismo código) → solo BAN1-P1 si planId es 'P1'. */
export function filtrarTramosPorPlan(tramosSan: Tramo[], planId?: string | number): Tramo[] {
  return tramosSan.filter((t) => esMismoPlan(planId, t));
}

/** Entrada de la conectividad sanitaria. Ej: items undefined → null (aún sin aparatos de la red). */
export interface ResolverConectividadInput {
  netId: string;
  tramosPiso: Tramo[];
  plans: PlanItem[];
  items?: AparatoItem[];
}

/** Arma la conectividad san (Sanitaria)/ll (Lluvias) desde tramos ya filtrados por piso. Ej: red af (Agua Fria) → null. */
export function resolverConectividadSanitaria({
  netId,
  tramosPiso,
  plans,
  items,
}: ResolverConectividadInput): ArbolFuentes['sanConnectivity'] {
  // Conectividad del árbol sanitario SOLO del piso actual — la geométrica conectaba tramos de
  // pisos distintos (mismas coordenadas de plano) y mezclaba UDs entre BAN1-P1 y BAN1-P2.
  if (items === undefined || (netId !== 'san' && netId !== 'll')) return null;
  return buildSanConnectivity(tramosPiso, plans, items as unknown as MergedApBase[]);
}

/** Resuelve red, piso y destino sin excluir espejos ni propagar herencias (eso queda en el panel). Ej: netId san (Sanitaria) con tramos de otro piso los deja fuera de tramosPiso. */
export function resolverArbolFuentes({
  activeNet,
  selElement,
  rejillasArea,
  planId,
  tramosSan,
  plans,
  items,
  nivelLbl,
}: ResolverArbolFuentesInput): ArbolFuentes {
  const red = resolverRedEfectiva({ activeNet, selElement, rejillasArea });
  // Discriminación por piso (orig. usuario): BAN1 existe en P1 y en P2 con el MISMO id —
  // todo lookup en tramosSan debe limitarse al piso actual o el panel agrega UDs del otro.
  const samePlan = (t: { planId?: string | number }): boolean => esMismoPlan(planId, t);
  const tramosPiso = filtrarTramosPorPlan(tramosSan, planId);
  const sanConnectivity = resolverConectividadSanitaria({
    netId: red.netId,
    tramosPiso,
    plans,
    items,
  });
  const destino = resolverDestino({
    selElement,
    rejillasArea,
    netId: red.netId,
    planId,
    nivelLbl,
  });

  return {
    ...red,
    samePlan,
    tramosPiso,
    sanConnectivity,
    ...destino,
  };
}
