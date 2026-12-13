import { buildBajanteVisualLabel, compararPorCodigo, pisoCorto } from '../../constants';
import type { AssocEndpoint } from '../../utils/bajanteAssociation';
import { splitPtr } from '../../utils/keys.ts';

/** Bajante mínimo de un grupo por piso para armar extremos y opciones. Ej: BAN9 del P0 con x/y y código visible. */
export interface BajanteGrupoRef {
  id: string;
  code?: string | null;
  x?: number | null;
  y?: number | null;
  tipo?: string;
  dNominal?: string;
}

/** Grupo de bajantes de un piso vecino: su plano, su npt (nivel de piso topografico) y si es el piso actual. Ej: grupo del P0 con isCurrent false. */
export interface GrupoBajantesRef {
  planId: string | number;
  planName: string;
  npt: number | string;
  bajantes?: BajanteGrupoRef[];
  isCurrent: boolean;
}

/** Plano mínimo para etiquetar el grupo y ubicar el nivel del extremo. Ej: plan 8 con nivel 0 -> etiqueta "Piso 0". */
export interface PlanNivelRef {
  id: number;
  nivel: number | null;
}

/** Extremo del bajante seleccionado en su piso actual, listo para asociar. Ej: BAN1 en P1 (selectedNivel 1, npt (nivel de piso topografico) 3) -> nivelN 1 y npt 3. */
export function endpointActual(
  selElement: {
    id: string;
    x: number;
    y: number;
    net?: string;
    dNominal?: string;
    code?: string;
    tipo?: string;
  },
  currentPlanId: string,
  selectedNivel: number | null,
  nptActual: number,
): AssocEndpoint {
  return {
    planId: currentPlanId,
    id: selElement.id,
    x: selElement.x,
    y: selElement.y,
    net: selElement.net || 'san',
    dNominal: selElement.dNominal || '',
    code: selElement.code || selElement.id,
    nivelN: selectedNivel ?? 0,
    npt: nptActual,
    tipo: selElement.tipo,
  };
}

/** Reconstruye el extremo destino u origen desde el puntero "planId|id" dentro de su grupo. Ej: '8|BAN9' en el grupo del P0 -> nivelN del plan 8 y npt (nivel de piso topografico) del grupo; null si el bajante falta o no tiene x/y. */
export function endpointFromPtr(
  ptr: string,
  group: GrupoBajantesRef | null | undefined,
  plans: PlanNivelRef[],
  net: string,
): AssocEndpoint | null {
  const [planId, bajanteId] = splitPtr(ptr, '');
  const baj = group?.bajantes?.find((b) => b.id === bajanteId);
  if (!baj || baj.x == null || baj.y == null) return null;
  const plan = plans.find((pl) => String(pl.id) === planId);
  return {
    planId,
    id: bajanteId,
    x: baj.x,
    y: baj.y,
    net,
    dNominal: baj.dNominal || '',
    code: baj.code || bajanteId,
    nivelN: plan?.nivel ?? 0,
    npt: Number(group?.npt ?? 0),
    tipo: baj.tipo,
  };
}

/** Una opción de los desplegables de destino/origen: valor "planId|id" y texto visible. Ej: { value: '8|BAN9', label: 'Bajante: BAN9' } en destino. */
export interface GrupoOpcion {
  value: string;
  label: string;
  disabled?: boolean;
}

/** Grupo listo para un optgroup: etiqueta del piso y opciones ordenadas por código. Ej: Piso 0 con BAN2 antes que BAN10 (orden natural). */
export interface GrupoOpciones {
  planId: string | number;
  label: string;
  options: GrupoOpcion[];
}

function grupoOpciones(
  group: GrupoBajantesRef,
  plans: PlanNivelRef[],
  pisoLblFn: (n: number) => string,
  excludeSelfId: string | null,
  optionLabel: (b: BajanteGrupoRef) => string,
): GrupoOpciones {
  const plano = plans.find((pl) => (pl.id as unknown as string) === (group.planId as unknown));
  const pLabel = plano?.nivel != null ? pisoLblFn(plano.nivel) : group.planName;
  // Ascendente por código (orig. usuario).
  const bajantesToShow = (
    group.isCurrent && excludeSelfId !== null
      ? (group.bajantes || []).filter((b) => b.id !== excludeSelfId)
      : group.bajantes || []
  ).toSorted((a, b) => compararPorCodigo(a, b));
  if (bajantesToShow.length === 0) {
    return {
      planId: group.planId,
      label: pLabel,
      options: [{ value: '', label: '— Sin elementos disponibles —', disabled: true }],
    };
  }
  return {
    planId: group.planId,
    label: pLabel,
    options: bajantesToShow.map((b) => ({
      value: `${group.planId}|${b.id}`,
      label: optionLabel(b),
    })),
  };
}

/** Grupos de pisos inferiores ofrecidos como destino de descarga, sin el propio bajante en su piso. Ej: P0 isCurrent -> BAN1 seleccionado no aparece entre opciones. */
export function gruposDestino(
  groups: GrupoBajantesRef[],
  plans: PlanNivelRef[],
  pisoLblFn: (n: number) => string,
  currentBajanteId: string,
): GrupoOpciones[] {
  return (groups || []).map((group) =>
    grupoOpciones(group, plans, pisoLblFn, currentBajanteId, (b) => `Bajante: ${b.code || b.id}`),
  );
}

/** Grupo del piso superior ofrecido como origen de recepción, ordenado por código. Ej: P2 sin bajantes -> opción única deshabilitada "— Sin elementos disponibles —". */
export function gruposOrigen(
  group: GrupoBajantesRef | null | undefined,
  plans: PlanNivelRef[],
  pisoLblFn: (n: number) => string,
): GrupoOpciones[] {
  if (!group) return [];
  return [grupoOpciones(group, plans, pisoLblFn, null, (b) => `${b.code || b.id}`)];
}

/** Textos de la confirmación al crear el fantasma entre pisos cuando origen y destino no están alineados. Ej: BAN1-P1 y BAN1-P0 desalineados -> "...en el piso de origen..." (destino) o "...en este piso..." (origen). */
export function confirmacionDesalineado(input: {
  variante: 'destino' | 'origen';
  source: AssocEndpoint;
  target: AssocEndpoint;
  nivelSource: number | null | undefined;
  nivelTarget: number | null | undefined;
}): { title: string; message: string } {
  const { variante, source, target, nivelSource, nivelTarget } = input;
  const srcLabel = buildBajanteVisualLabel(
    { code: source.code },
    nivelSource != null ? pisoCorto(nivelSource) : undefined,
  );
  const tgtLabel = buildBajanteVisualLabel(
    { code: target.code },
    nivelTarget != null ? pisoCorto(nivelTarget) : undefined,
  );
  return {
    title: 'Crear fantasma de asociación',
    message:
      variante === 'destino'
        ? `${srcLabel} y ${tgtLabel} no están alineados. Se creará un bajante fantasma y un ramal de desvío en el piso de origen, en la posición de ${srcLabel}. ¿Continuar?`
        : `${srcLabel} y ${tgtLabel} no están alineados. Se creará un bajante fantasma y un ramal de desvío en este piso, en la posición de ${srcLabel}. ¿Continuar?`,
  };
}
