import {
  useState,
  useEffect,
  useRef,
  useMemo,
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import { getActiveProyectoId } from '../services/storageService.ts';
import { saveProyectoPlansMeta } from '../services/projectDataService.ts';
import { metaParaGuardar, persistMeta, usePlanMetadata } from './planMetadata.ts';
import { usePlanRestore } from './usePlanRestore.ts';
import { usePlanActions } from './usePlanActions.ts';
import { useDebouncedEffect } from '../../../hooks/useDebouncedEffect.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
import type { PlanFallido } from '../services/planMetaUnion.ts';
export type { PlanMeta } from '../lib/shared/projectTypes.ts';

/** Un plano del proyecto: su PDF, nombre, nivel de piso, escala y estado de la calibración (origen/factores). Ej: plano del P1 con origen calibrado y factorX 0.669. */
export interface PlanItem {
  id: number;
  file: File;
  name: string;
  nivel: number | null;
  scale: number;
  status: string;
  origen?: { x_px: number; y_px: number } | null;
  factorX?: number | null;
  factorY?: number | null;
  calGlobal?: boolean | null;
  definedScale?: number | null;
}
/** Lista de planos (un plano = un piso con su PDF) + las acciones para manejarla: agregar, quitar, editar, confirmar, vaciar y restaurar. */
interface PlansContextValue {
  plans: PlanItem[];
  error: string | null;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  addPlans: (newFiles: FileList | File[]) => PlanItem[];
  removePlan: (id: number) => void;
  updatePlan: (id: number, updates: Partial<PlanItem>) => void;
  confirmPlan: (id: number) => void;
  resetPlans: () => void;
  restorePlans: (items: PlanItem[]) => void;
  /** Restauración local desde IndexedDB terminada — distingue "aún cargando" de "vacío real". */
  restoreDone: boolean;
  /** Restauración desde la nube terminada — hasta entonces un `plans` vacío puede ser transitorio. */
  cloudRestoreDone: boolean;
  /** Pausa el guardado nube antes de reset+restaurar: sin pausa, el reset vacío se guarda y borra las filas. */
  pauseCloudSync: () => void;
  resumeCloudSync: () => void;
  /** Restauración de PDFs desde la nube: ids en vuelo y metas que fallaron (con motivo). */
  planRestore: { cargando: number[]; fallidos: PlanFallido[] };
  /** Lista canónica de metas CONOCIDAS del proyecto: exitosos + fallidos + aún sin PDF. Es la
   *  fuente del guardado (local y nube) para que un plano fallido NUNCA se borre de BD. */
  metaCanonica: PlanMeta[];
  /** Reintenta SOLO el plano fallido (no relanza toda la restauración). */
  reintentarPlano: (id: number) => void;
}

export const PlansContext = createContext<PlansContextValue | null>(null);

/** Provee planos: restaura PDFs de IndexedDB al montar; persiste meta local + nube (debounce 1200ms).
 *  La conciliación de metadatos vive en planMetadata.ts, la cola de restauración en
 *  usePlanRestore.ts y las operaciones alta/baja en usePlanActions.ts; aquí quedan el
 *  orden de efectos (restauración local → lectura remota → escritura local → publicación
 *  en la nube), los límites de pausa/reanudación y el único guardado nube diferido. */
export function PlansProvider({ children }: { children?: ReactNode }) {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Largo local VIVO: el closure del efecto de montaje captura el array del primer render;
  // sin ref, el guard anti-pisado de la restauración nube comparaba el snapshot consigo mismo.
  const plansCountRef = useRef(plans.length);
  useEffect(() => {
    plansCountRef.current = plans.length;
  }, [plans]);

  const { metaCanonica, registrarMetas, quitarMeta, limpiarMetas } = usePlanMetadata();
  const {
    restoreDone,
    cloudRestoreDone,
    planRestore,
    setPlanRestore,
    enVueloRef,
    retiradosRef,
    restoreGenRef,
    marcarOk,
    marcarFallido,
    pauseCloudSync,
    resumeCloudSync,
  } = usePlanRestore({ plansLength: plans.length, plansCountRef, setPlans, registrarMetas });

  // Meta local: la UNIÓN de metas conocidas (canónicas + vivos + fallidos), nunca la lista
  // parcial de `plans` sola — si no, un refresh durante la restauración perdía los metadatos
  // de los planos cuyo PDF aún no llegó (H-05). Jamás escribe antes de `restoreDone`.
  useEffect(() => {
    if (!restoreDone) return;
    persistMeta(metaParaGuardar(metaCanonica, plans, planRestore.fallidos));
  }, [plans, metaCanonica, planRestore, restoreDone]);

  // Respaldo en la nube con debounce de la lista de planos (solo metadata — los binarios PDF
  // suben por separado conforme se agregan). Mismo espíritu de debounce que usePersistedState,
  // pero condicionado a restoreDone para que jamás dispare con una lista vacía vieja antes de
  // que la restauración local desde IndexedDB haya tenido oportunidad de poblar `plans`.
  useDebouncedEffect(
    () => {
      if (!cloudRestoreDone) return;
      const proyectoId = getActiveProyectoId();
      if (!proyectoId) return;
      // Lista vacía NUNCA respalda: un arranque con caché local vacía (o un get_proyecto_data
      // que falla) disparaba el RPC con [] y vaciaba cf_planos (incidente 2026-09-18: la tabla
      // se borró entera; PDFs intactos en el bucket). La limpieza del plano eliminado la hace
      // removePlan vía deletePlanMeta — uno a uno, nunca un vaciado masivo.
      if (plans.length === 0) return;
      // H-05: la lista que sale a BD es la UNIÓN (canónicas + vivos + fallidos) — el guard de
      // `save_planos_meta` (`delete from cf_planos where id not in (p_planos)`) borraba de BD
      // los planos cuya descarga falló cuando solo se enviaban los publicados.
      saveProyectoPlansMeta(proyectoId, metaParaGuardar(metaCanonica, plans, planRestore.fallidos));
    },
    1200,
    [plans, metaCanonica, planRestore, cloudRestoreDone],
  );

  const {
    addPlans,
    removePlan,
    updatePlan,
    confirmPlan,
    resetPlans,
    restorePlans,
    reintentarPlano,
  } = usePlanActions({
    setPlans,
    setError,
    registrarMetas,
    quitarMeta,
    limpiarMetas,
    metaCanonica,
    enVueloRef,
    retiradosRef,
    restoreGenRef,
    setPlanRestore,
    marcarOk,
    marcarFallido,
  });

  const value = useMemo(
    () => ({
      plans,
      error,
      setError,
      addPlans,
      removePlan,
      updatePlan,
      confirmPlan,
      resetPlans,
      restorePlans,
      pauseCloudSync,
      resumeCloudSync,
      restoreDone,
      cloudRestoreDone,
      planRestore,
      metaCanonica,
      reintentarPlano,
    }),
    [
      plans,
      error,
      planRestore,
      metaCanonica,
      reintentarPlano,
      addPlans,
      removePlan,
      updatePlan,
      confirmPlan,
      resetPlans,
      restorePlans,
      pauseCloudSync,
      resumeCloudSync,
      restoreDone,
      cloudRestoreDone,
    ],
  );

  return <PlansContext.Provider value={value}>{children}</PlansContext.Provider>;
}

/** Lee el estado de planos. Falla fuera de PlansProvider. */
export function usePlans() {
  const ctx = useContext(PlansContext);
  if (!ctx) throw new Error('usePlans must be used within PlansProvider');
  return ctx;
}
