import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { removeFromStorage, getActiveProyectoId } from '../services/storageService.ts';
import { storePDF, deletePDF } from '../services/idbStorage.ts';
import {
  uploadPlanPDF,
  deletePlanPDF,
  deletePlanMeta,
  downloadPlanPDF,
} from '../services/pdfStorageService.ts';
import {
  agregarSiAusente,
  conCargando,
  esArchivoPdf,
  metasDesdePlanes,
  planItemDeMeta,
  sinPlanDeRestauracion,
  type PlanRestoreState,
} from '../services/planSelection.ts';
import { PLANS_META_KEY } from '../constants/storage-keys.ts';
import { devError } from '../../../utils/devError.ts';
import { guardaConReintento } from '../../../utils/saveToCloud.ts';
import { supabase } from '../../../lib/supabase';
import { getWorkspaceWriteAccess } from '../../../lib/subscriptions/writeAccess.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
import type { PlanFallido } from '../services/planMetaUnion.ts';
import type { PlanItem } from './PlansContext.tsx';

interface UsePlanActionsArgs {
  setPlans: Dispatch<SetStateAction<PlanItem[]>>;
  setError: Dispatch<SetStateAction<string | null>>;
  registrarMetas: (ms: PlanMeta[]) => void;
  quitarMeta: (id: number) => void;
  limpiarMetas: () => void;
  metaCanonica: PlanMeta[];
  enVueloRef: RefObject<Set<number>>;
  retiradosRef: RefObject<Set<number>>;
  restoreGenRef: RefObject<number>;
  setPlanRestore: Dispatch<SetStateAction<PlanRestoreState>>;
  marcarOk: (id: number) => void;
  marcarFallido: (meta: PlanFallido) => void;
}

/** Operaciones de alta/baja de planos del proveedor (extraídas de PlansContext): agregar,
 *  quitar, actualizar, confirmar, vaciar, restaurar la lista y reintentar UN plano fallido.
 *  Comparten con la cola de restauración sus referencias de retirados, en vuelo y generación.
 *  Ej: quitar el plano 3 a mitad de su bajada → nunca reaparece ni se cachea. */
export function usePlanActions({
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
}: UsePlanActionsArgs) {
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    },
    [],
  );

  /** Agrega PDFs nuevos: los cachea en IndexedDB, sube el binario con reintentos y los registra en la lista canónica desde el primer instante (aunque la suba falle después).
   *  Ej: soltar 2 PDFs → quedan en `plans` con id nuevo y su meta protegida en la unión guardada. */
  const addPlans = useCallback(
    (newFiles: FileList | File[]) => {
      const pdfs: PlanItem[] = [];
      const proyectoId = getActiveProyectoId();
      for (const f of newFiles) {
        const isPdf = esArchivoPdf(f);
        if (isPdf) {
          const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
          pdfs.push({
            id,
            file: f,
            name: f.name,
            nivel: null,
            scale: 100,
            status: 'pending',
            origen: null,
            factorX: null,
            factorY: null,
            calGlobal: null,
          });
          storePDF(id, f).catch((e) => {
            devError('storePDF error:', e);
          });
          // La subida a la nube es idempotente (upsert): se reintenta con backoff y, si
          // falla del todo, el canal global de alertas avisa. Antes era fire-and-forget con
          // el error tragado -> la metadata quedaba en cf_planos sin binario y el visor
          // abría sin lámina en otro dispositivo, sin explicación posible.
          if (proyectoId) {
            void guardaConReintento('pdf-plano', () => uploadPlanPDF(proyectoId, id, f));
          }
        }
      }
      if (pdfs.length === 0 && newFiles.length > 0) {
        setError('Solo se permiten archivos PDF.');
        if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
        errorTimerRef.current = setTimeout(() => {
          setError(null);
          errorTimerRef.current = null;
        }, 3000);
        return [];
      }
      if (pdfs.length === 0) return [];
      // Los nuevos entran a la lista canónica desde el primer instante: si su PDF se evicta o
      // la suba falla, el plano sigue conocido (visible/reintentable) y no se borra de BD.
      registrarMetas(metasDesdePlanes(pdfs));
      setPlans((prev) => [...prev, ...pdfs]);
      return pdfs;
    },
    [registrarMetas, setError, setPlans],
  );

  /** Borrado EXPLÍCITO de un plano: única vía que quita su meta de la unión guardada; además marca el id retirado (una descarga tardía ya no lo publica) y borra PDF+meta en nube con reintentos.
   *  Ej: quitar el plano 3 a mitad de su bajada → nunca reaparece ni se cachea. */
  const removePlan = useCallback(
    (id: number) => {
      const proyectoId = getActiveProyectoId();
      if (getWorkspaceWriteAccess({ modulo: 'flow', proyectoId }) !== 'allowed') return;
      setPlans((prev) => prev.filter((p) => p.id !== id));
      // H-05: el borrado EXPLÍCITO es el único que quita la meta de la unión (y de BD vía
      // deletePlanMeta de abajo) — una restauración parcial jamás lo hace por su cuenta.
      quitarMeta(id);
      retiradosRef.current.add(id); // una respuesta tardía ya no puede publicarlo ni cachearlo
      enVueloRef.current.delete(id);
      setPlanRestore((r) => sinPlanDeRestauracion(r, id));
      deletePDF(id).catch((e) => {
        devError('deletePDF error:', e);
      });
      // Auditoría 2026-11-27 (Alta 4): meta y binario se borran CON REINTENTOS; si algo falla se
      // avisa (podría quedar un PDF huérfano o un plano sin su archivo) en vez de fingir éxito.
      void (async () => {
        const [pdfOk, metaOk] = await Promise.all([
          proyectoId ? deletePlanPDF(proyectoId, id) : Promise.resolve(true),
          deletePlanMeta(id, proyectoId),
        ]);
        if (!pdfOk || !metaOk)
          setError(
            !metaOk && pdfOk
              ? 'El plano se retiró de la lista, pero su registro en la nube no se pudo borrar (reintentos agotados).'
              : !pdfOk && metaOk
                ? 'El plano se retiró de la lista, pero su PDF en la nube no se pudo borrar (reintentos agotados).'
                : 'El plano se retiró de la lista, pero su borrado en la nube falló (reintentos agotados).',
          );
      })();
    },
    [quitarMeta, setPlanRestore, setPlans, enVueloRef, retiradosRef, setError],
  );

  const updatePlan = useCallback(
    (id: number, updates: Partial<PlanItem>) => {
      setPlans((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
    },
    [setPlans],
  );

  const confirmPlan = useCallback(
    (id: number) => {
      setPlans((prev) =>
        prev.map((p) =>
          p.id === id && p.status === 'pending' ? { ...p, status: 'confirmed' } : p,
        ),
      );
    },
    [setPlans],
  );

  const resetPlans = useCallback(() => {
    // G-I5/H-05: invalidar TODA restauración en vuelo antes de vaciar — vaciar los sets no
    // alcanza, porque el bucle huérfano seguiría publicando/marcando fallidos del proyecto
    // anterior en el nuevo (el efecto no se re-ejecuta al cambiar de proyecto).
    restoreGenRef.current += 1;
    setPlans([]);
    limpiarMetas();
    enVueloRef.current.clear();
    retiradosRef.current.clear();
    setPlanRestore({ cargando: [], fallidos: [] });
    removeFromStorage(PLANS_META_KEY);
  }, [limpiarMetas, setPlanRestore, setPlans, restoreGenRef, enVueloRef, retiradosRef]);

  const restorePlans = useCallback(
    (items: PlanItem[]) => {
      registrarMetas(metasDesdePlanes(items));
      setPlans(items);
    },
    [registrarMetas, setPlans],
  );

  /** Reintenta solo el plano fallido: usa su meta de la lista canónica y no toca los ya
   *  publicados. Tras CADA await verifica sesión (misma que al iniciar) y proyecto activo —
   *  una respuesta tardía de una apertura anterior no escribe caché ni lista (H-05). */
  const reintentarPlano = useCallback(
    (id: number) => {
      const meta = metaCanonica.find((m) => m.id === id);
      const proyectoId = getActiveProyectoId();
      if (!meta || !proyectoId) return;
      // Guard anti doble-clic: el mismo plano no baja dos veces en paralelo.
      if (enVueloRef.current.has(id)) return;
      enVueloRef.current.add(id);
      setPlanRestore((r) => conCargando(r, id));
      void (async () => {
        const uidInicio = (await supabase.auth.getSession()).data.session?.user.id ?? null;
        const sesionVigente = async (): Promise<boolean> =>
          ((await supabase.auth.getSession()).data.session?.user.id ?? null) === uidInicio &&
          getActiveProyectoId() === proyectoId;
        // El plano sigue esperado (nadie lo eliminó a mitad de vuelo); removePlan lo saca del set.
        const sigueEnVuelo = () => enVueloRef.current.has(id) && !retiradosRef.current.has(id);
        // Motivo por defecto: la DESCARGA es el primer paso que puede fallar; solo si el
        // binario llegó y IndexedDB lo rechaza se reporta fallo de GUARDADO local.
        let motivo: PlanFallido['motivo'] = 'descarga';
        let listo = false;
        try {
          const file = await downloadPlanPDF(proyectoId, meta.id, meta.name);
          if (file && sigueEnVuelo() && (await sesionVigente())) {
            try {
              await storePDF(meta.id, file);
            } catch (e) {
              motivo = 'guardado';
              throw e;
            }
            if (sigueEnVuelo() && (await sesionVigente())) {
              setPlans((prev) => agregarSiAusente(prev, planItemDeMeta(meta, file)));
              marcarOk(id);
              listo = true;
            }
          }
        } catch (e) {
          devError('reintento de plano:', e);
        }
        if (!listo && sigueEnVuelo()) marcarFallido({ ...meta, motivo });
      })();
    },
    [metaCanonica, marcarOk, marcarFallido, setPlanRestore, setPlans, enVueloRef, retiradosRef],
  );

  return {
    addPlans,
    removePlan,
    updatePlan,
    confirmPlan,
    resetPlans,
    restorePlans,
    reintentarPlano,
  };
}
