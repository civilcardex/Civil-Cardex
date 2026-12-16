/** Cantidades del panel de aparatos del elemento y plano ACTUALES: lee el mapa visible (UC (Unidades de Consumo)/UD (Unidades de Desague)) y expone el único escritor +/−.
 * Ej: RAF1 en P1 suma en su clave de P1; al cambiar a P2 con el panel abierto, el siguiente clic escribe en la clave de P2. En solo lectura el escritor no escribe. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { usePuedeEditar } from '../../../components/shared/WriteGuard.tsx';
import type PlanoEngine from '../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanItem } from '../context/PlansContext.tsx';
import type { ProbedElement } from './pdfViewer/drawingElementContextMenu/context.ts';
import {
  esPropioDe,
  hidroDeClave,
  ownTotalDe,
  totalDeUnidades,
  type CountsMap,
  type GasAccMap,
  type HidroDataMap,
  type SelectableTarget,
} from './fixturesStorage.ts';
import type { AparatoItem } from './fixtures/panelItems.ts';
import { esEspejoDeBajante } from './fixtures/useFixturePanelModel.ts';
import { useFixtureAccMutations } from './fixtures/useFixtureAccMutations.ts';
import { useFixtureMirrors } from './fixtures/useFixtureMirrors.ts';
import { useFixtureMutations } from './fixtures/useFixtureMutations.ts';
import { useFixtureTarget } from './fixtures/useFixtureTarget.ts';

/** Todo lo que la lectura/cantidad necesita del panel — el destino contable (clave `<red>_<id>_<plano>`) llega ya resuelto por el panel (una sola resolución vía `resolverDestino`). */
export interface UseFixtureQuantitiesArgs {
  netId: string;
  planId?: string | number;
  selElement: SelectableTarget | null;
  setSelElement?: Dispatch<SetStateAction<ProbedElement | null>>;
  engineRef: MutableRefObject<PlanoEngine | null>;
  loadingPlanRef?: MutableRefObject<boolean>;
  plans: PlanItem[];
  items: AparatoItem[];
  unitKey: string | null;
  target: SelectableTarget | null;
  targetId: string | null;
  gasTargetKey: string | null;
  storageKey: string | null;
  mergeKeys: string[] | null;
  isBajanteSan: boolean;
  esPropagado: boolean;
  rejillasArea?: boolean;
  counts: CountsMap;
  setCounts: Dispatch<SetStateAction<CountsMap>>;
  hidroData: HidroDataMap;
  setHidroData: Dispatch<SetStateAction<HidroDataMap>>;
  gasAcc: GasAccMap;
  setGasAcc: Dispatch<SetStateAction<GasAccMap>>;
  planLoadedTick: number;
  librosTick: number;
  agregadoBajante: (bajId: string) => Record<string, number>;
  exitsDeBajante: (bajId: string) => Set<string>;
  onLibrosChange: () => void;
}

/** Lectura (mapa/totales visibles) y único escritor de cantidades del destino actual: los handlers devueltos son estables y leen la clave contable del último render (elemento+plano visibles), así un clic tras cambiar de plano escribe en el plano visible; en solo lectura no escriben. */
export function useFixtureQuantities(a: UseFixtureQuantitiesArgs) {
  const puedeEditar = usePuedeEditar();
  const {
    netId,
    planId,
    selElement,
    setSelElement,
    engineRef,
    loadingPlanRef,
    plans,
    items,
    unitKey,
    target,
    targetId,
    gasTargetKey,
    storageKey,
    mergeKeys,
    isBajanteSan,
    esPropagado,
    rejillasArea,
    counts,
    setCounts,
    hidroData,
    setHidroData,
    gasAcc,
    setGasAcc,
    planLoadedTick,
    librosTick,
    agregadoBajante,
    exitsDeBajante,
    onLibrosChange,
  } = a;

  // Cluster de espejos/herencia (rediseño): sanado de sifones + propagación + espejos
  // cross-floor — ver fixtures/useFixtureMirrors.ts.
  useFixtureMirrors({
    engineRef,
    loadingPlanRef,
    netId,
    planId,
    plans,
    planLoadedTick,
    targetId,
    counts,
    setCounts,
    hidroData,
    setHidroData,
    agregadoBajante,
    exitsDeBajante,
    onLibrosChange,
  });

  const currentMap = useFixtureTarget({
    netId,
    librosTick,
    storageKey,
    targetId,
    mergeKeys,
    isBajanteSan,
    planId,
    selElement,
    counts,
    hidroData,
    plans,
    engineRef,
    agregadoBajante,
    exitsDeBajante,
  });

  const curHidro = useMemo(() => hidroDeClave(hidroData, storageKey), [hidroData, storageKey]);

  const total = useMemo(
    () => totalDeUnidades(items, currentMap, unitKey, storageKey),
    [items, currentMap, unitKey, storageKey],
  );

  // Total de unidades MANUALES propias de este tramo: carga de la clave MENOS el libro
  // de herencia (auditoría #4 — antes sumaba la carga completa y un tramo con solo
  // heredado bloqueaba su primer manual). El cap del ítem 6 aplica solo sobre lo propio.
  const ownTotal = useMemo(() => ownTotalDe(counts, storageKey), [counts, storageKey]);
  const esPropio = (apId: string): boolean => esPropioDe(counts, storageKey, apId);

  const totalStr = useMemo(() => {
    if (Number.isInteger(total)) return String(total);
    return total.toFixed(2);
  }, [total]);

  // Asignación automática (orig. usuario): los ramales que SALEN de un bajante deben tener
  // las MISMAS UDs que el bajante. "Sale" = cola de la flecha de flujo del lado del bajante
  // (exitsDeBajante, geométrico); el valor copiado es el MISMO agregado que muestra el panel
  // del bajante (agregadoBajante, compartido con currentMap). Recorre TODOS los bajantes de
  // la red activa en cada cambio de conteos o selección: editar un ramal que drena en BAN1
  // actualiza su ramal de salida al momento, sin depender de qué tramo está seleccionado.

  // Ramal de salida de un bajante (espejo): sus UDs las manda el bajante — panel en modo
  // opaco/solo lectura, igual que el panel de bajante. Criterio completo (montantes
  // asociados, LD_, origenId/bombaEnId, salidas) en useFixturePanelModel.esEspejoDeBajante.
  const esEspejoBajante = useMemo(
    () =>
      esEspejoDeBajante({
        targetId,
        netId,
        selElement,
        engineRef,
        exitsDeBajante,
      }),
    [targetId, netId, selElement, exitsDeBajante, engineRef],
  );

  // Mutaciones de aparatos (en fixtures/useFixtureMutations.ts): el ctx viaja como objeto;
  // mutarInc/mutarDec son pinnables sin harness de React.
  const mutaciones = useFixtureMutations({
    netId,
    storageKey,
    target,
    mergeKeys,
    esEspejoBajante,
    esPropagado,
    rejillasArea,
    ownTotal,
    counts,
    setCounts,
    engineRef,
    selElement,
    setSelElement,
    esPropio,
  });

  // Escritura directa (write-through): cada handler guarda en disco al mutar. El antiguo
  // efecto de re-guardado ciego (`saveAll(counts)` ante cualquier cambio) pisaba escrituras
  // externas del menú contextual con estado React viejo entre el save y el reload del evento
  // → el primer clic "no hacía nada" de forma intermitente. Ya no existe ese efecto.
  const gasAccMap = useMemo(() => {
    if (!targetId) return {};
    return gasAcc[targetId] || {};
  }, [gasAcc, targetId]);

  const accesorios = useFixtureAccMutations({
    storageKey,
    gasTargetKey,
    setHidroData,
    setGasAcc,
  });

  // Único escritor expuesto a las filas: estable entre renders y lee SIEMPRE la clave
  // contable (storageKey/gasTargetKey ya resueltos) del último render — cambiar de plano
  // con el panel abierto redirige el siguiente +/− al plano visible, sin handlers rancios.
  // En solo lectura (WriteGuard) no escribe: la BD sigue siendo el candado real.
  const escritorRef = useRef({ puedeEditar, mutaciones, accesorios });
  useEffect(() => {
    escritorRef.current = { puedeEditar, mutaciones, accesorios };
  });
  const inc = useCallback((apId: string): void => {
    const w = escritorRef.current;
    if (!w.puedeEditar) return;
    w.mutaciones.inc(apId);
  }, []);
  const dec = useCallback((apId: string): void => {
    const w = escritorRef.current;
    if (!w.puedeEditar) return;
    w.mutaciones.dec(apId);
  }, []);
  const incAcc = useCallback((accId: string): void => {
    const w = escritorRef.current;
    if (!w.puedeEditar) return;
    w.accesorios.incAcc(accId);
  }, []);
  const decAcc = useCallback((accId: string): void => {
    const w = escritorRef.current;
    if (!w.puedeEditar) return;
    w.accesorios.decAcc(accId);
  }, []);
  const incAccGas = useCallback((accId: string): void => {
    const w = escritorRef.current;
    if (!w.puedeEditar) return;
    w.accesorios.incAccGas(accId);
  }, []);
  const decAccGas = useCallback((accId: string): void => {
    const w = escritorRef.current;
    if (!w.puedeEditar) return;
    w.accesorios.decAccGas(accId);
  }, []);

  return {
    currentMap,
    curHidro,
    totalStr,
    ownTotal,
    esEspejoBajante,
    gasAccMap,
    inc,
    dec,
    incAcc,
    decAcc,
    incAccGas,
    decAccGas,
  };
}
