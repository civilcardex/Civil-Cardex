import { sleep } from '../components/shared/sequentialLoad.ts';
import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import {
  saveToStorage,
  loadFromStorage,
  removeFromStorage,
  getActiveProyectoId,
} from '../services/storageService.ts';
import { storePDF, loadPDF, deletePDF } from '../services/idbStorage.ts';
import {
  uploadPlanPDF,
  deletePlanPDF,
  deletePlanMeta,
  downloadPlanPDF,
} from '../services/pdfStorageService.ts';
import { restorePlanFile } from './restorePlanFile.ts';
import { saveProyectoPlansMeta } from '../services/projectDataService.ts';
import { leerProyectoUnaVez } from '../services/projectOpen.ts';
import { colaCorta, metaOrdenadaParaRestaurar } from '../services/planRestoreQueue.ts';
import { unionMetas, upsertMetas, type PlanFallido } from '../services/planMetaUnion.ts';
import {
  agregarLoteSiAusentes,
  agregarSiAusente,
  conCargando,
  conFallido,
  conOk,
  esArchivoPdf,
  faltantesDesdeMetas,
  metasDesdePlanes,
  pendientesTrasResueltos,
  planItemDeMeta,
  restauradosDesdeMetas,
  sinCargando,
  sinPlanDeRestauracion,
  type PlanRestoreState,
} from '../services/planSelection.ts';
import { supabase } from '../../../lib/supabase';
import { PLANS_META_KEY } from '../constants/storage-keys.ts';
import { useDebouncedEffect } from '../../../hooks/useDebouncedEffect.ts';
import { devError } from '../../../utils/devError.ts';
import { guardaConReintento } from '../../../utils/saveToCloud.ts';
import { getWorkspaceWriteAccess } from '../../../lib/subscriptions/writeAccess.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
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

/** Persiste solo las metas (sin el File del PDF) en storage local; lista vacía borra la clave para no resucitar planos viejos al reabrir.
 *  Ej: `persistMeta([])` → la clave de metas desaparece. */
function persistMeta(plans: (PlanItem | PlanMeta)[]) {
  const meta: PlanMeta[] = metasDesdePlanes(plans);
  if (meta.length === 0) {
    removeFromStorage(PLANS_META_KEY);
  } else {
    saveToStorage(PLANS_META_KEY, meta);
  }
}

/** Provee planos: restaura PDFs de IndexedDB al montar; persiste meta local + nube (debounce 1200ms). */
export function PlansProvider({ children }: { children?: ReactNode }) {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const restoredRef = useRef(false);
  // Largo local VIVO: el closure del efecto de montaje captura el array del primer render;
  // sin ref, el guard anti-pisado de la restauración nube comparaba el snapshot consigo mismo.
  const plansCountRef = useRef(plans.length);
  const [restoreDone, setRestoreDone] = useState(false);
  // Distinto de restoreDone (que solo significa "la restauración local desde IndexedDB
  // terminó"): el efecto de respaldo en la nube con debounce de abajo no debe dispararse
  // hasta que el efecto de restauración desde la nube también haya terminado, o un `plans`
  // vacío (aún restaurándose desde la nube) compite contra el timer de 1200ms y puede
  // sobrescribir los datos reales con un array vacío antes de que la restauración termine
  // de leerlos — perdiendo todos los planos en refresh/re-login/reapertura.
  const [cloudRestoreDone, setCloudRestoreDone] = useState(false);
  // Avance/reintento por plano: cargando se identifica por id; los fallidos conservan su META
  // completa (estado React, no un ref) para que la lista los pinte VISIBLES con REINTENTAR.
  const [planRestore, setPlanRestore] = useState<PlanRestoreState>({
    cargando: [],
    fallidos: [],
  });
  // Ids con descarga en vuelo (restauración o reintento): guarda anti doble-clic y señal de
  // cancelación cuando removePlan borra el plano a mitad de la bajada.
  const enVueloRef = useRef(new Set<number>());
  // Planos RETIRADOS por el usuario: la respuesta tardía de una descarga no puede volver a
  // cachear ni publicar el plano. Compartido por la restauración automática y el reintento.
  const retiradosRef = useRef(new Set<number>());
  // Generación del workspace de restauración (H-05/G-I5): resetPlans la incrementa y cada
  // restauración en vuelo captura la suya al arrancar. Si cambia a mitad de la bajada, el
  // bucle huérfano deja de cachear/publicar/marcar fallidos — aunque el efecto no se
  // re-ejecute al cambiar de proyecto dentro del workarea y `ignore` siga en false. Ej:
  // descargas del proyecto A resuelven tras resetPlans()+apertura de B → no contaminan B.
  const restoreGenRef = useRef(0);
  // Lista canónica de metas del proyecto (H-05): TODO meta que conocemos del proyecto se
  // registra aquí — exitosos, fallidos y aún sin PDF — y el guardado (localStorage + BD)
  // escribe la UNIÓN de esta lista con los vivos, nunca la lista parcial de `plans` sola.
  const [metaCanonica, setMetaCanonica] = useState<PlanMeta[]>([]);
  const registrarMetas = useCallback((ms: PlanMeta[]) => {
    if (ms.length === 0) return;
    setMetaCanonica((prev) => upsertMetas(prev, ms));
  }, []);
  const marcarCargando = (id: number) => {
    enVueloRef.current.add(id);
    setPlanRestore((r) => conCargando(r, id));
  };
  const marcarOk = (id: number) => {
    enVueloRef.current.delete(id);
    setPlanRestore((r) => conOk(r, id));
  };
  const marcarFallido = (meta: PlanFallido) => {
    enVueloRef.current.delete(meta.id);
    setPlanRestore((r) => conFallido(r, meta));
  };
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    plansCountRef.current = plans.length;
  }, [plans]);

  useEffect(
    () => () => {
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    // Generación capturada al arrancar (H-05/G-I5): un resetPlans a mitad de la
    // restauración local invalida esta corrida — no publica metas/planos del proyecto viejo.
    const genCapturada = restoreGenRef.current;
    const generacionVigente = () => restoreGenRef.current === genCapturada;
    // Guarda de una sola ejecución para la restauración asíncrona desde localStorage de
    // abajo — no se puede derivar de props/estado disponibles durante el render.
    if (plans.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRestoreDone(true);
      return;
    }
    (async () => {
      const meta = loadFromStorage<PlanMeta[]>(PLANS_META_KEY, []);
      if (meta.length === 0) {
        setRestoreDone(true);
        return;
      }

      // ponytail: sanitize decimal ids — parallel IndexedDB reads via Promise.all, then eager parallel load for first paint
      let metaChanged = false;
      const sanitizedMeta: PlanMeta[] = [...meta];
      const files: (File | null)[] = new Array(meta.length).fill(null);

      const decimalEntries = meta
        .map((m, i) => ({ m, i }))
        .filter(({ m }) => !Number.isInteger(m.id));
      if (decimalEntries.length > 0) {
        const decimalFiles = await Promise.all(decimalEntries.map(({ m }) => loadPDF(m.id)));
        for (let k = 0; k < decimalEntries.length; k++) {
          const { m, i } = decimalEntries[k];
          const file = decimalFiles[k];
          if (file) {
            const cleanId = Math.floor(m.id);
            await storePDF(cleanId, file);
            await deletePDF(m.id);
            const oldTrazosKey = `trazos_${m.id}`;
            const newTrazosKey = `trazos_${cleanId}`;
            const oldTrazos = loadFromStorage(oldTrazosKey, null);
            if (oldTrazos) {
              saveToStorage(newTrazosKey, oldTrazos);
              removeFromStorage(oldTrazosKey);
            }
            sanitizedMeta[i] = { ...m, id: cleanId };
            files[i] = file;
            metaChanged = true;
          }
        }
      }
      if (metaChanged) {
        persistMeta(sanitizedMeta);
      }
      // H-05: TODA la meta local pasa a la lista canónica — los planos cuyo PDF tarde o no
      // llegue siguen CONOCIDOS y por tanto presentes en cada guardado (nada se borra).
      // G-I5: solo si la generación sigue vigente — tras un reset, esta meta es del proyecto viejo.
      if (generacionVigente()) registrarMetas(sanitizedMeta);

      // ponytail: eager parallel load for first paint — was sequential for-loop, now Promise.all
      const pendingIndices = sanitizedMeta
        .map((_, i) => (files[i] ? -1 : i))
        .filter((i) => i !== -1);
      if (pendingIndices.length > 0) {
        const loaded = await Promise.all(
          pendingIndices.map((i) => loadPDF(Number(sanitizedMeta[i].id))),
        );
        loaded.forEach((file, idx) => {
          if (file) files[pendingIndices[idx]] = file;
        });
      }

      const restored = restauradosDesdeMetas(sanitizedMeta, files);
      if (restored.length > 0 && generacionVigente()) setPlans(restored);
      setRestoreDone(true);
      // PDFs restantes en background (paralelo): poblar `plans` conforme se resuelven.
      void (async () => {
        let pending = faltantesDesdeMetas(sanitizedMeta, files);
        // Reintento periódico: los PDFs pueden estar descargándose en background desde el perfil
        // (carga silenciosa) cuando este contexto monta — si no están aún en IndexedDB, se
        // reintenta hasta que todos se resuelvan o expire un límite, y cada lote nuevo se
        // publica en `plans` conforme llega.
        const MAX_ATTEMPTS = 40; // ~20s a 500ms
        for (let attempt = 0; attempt < MAX_ATTEMPTS && pending.length > 0; attempt++) {
          const resolved = await Promise.all(pending.map((x) => loadPDF(Number(x.id))));
          if (!generacionVigente()) return; // G-I5: reset a mitad del poll — lote del proyecto viejo, no publicar
          const late = resolved
            .map((file, i) => ({ file, m: pending[i].m }))
            .filter((x): x is { file: File; m: PlanMeta } => !!x.file);
          if (late.length > 0) {
            setPlans((prev) =>
              agregarLoteSiAusentes(
                prev,
                late.map(({ file, m }) => planItemDeMeta(m, file, file.name)),
              ),
            );
            const lateIds = new Set(late.map((x) => String(x.m.id)));
            pending = pendientesTrasResueltos(pending, lateIds);
          }
          if (pending.length > 0 && attempt < MAX_ATTEMPTS - 1) {
            await sleep(500);
          }
        }
        if (!generacionVigente()) return; // G-I5: fallidos del proyecto viejo no entran al workspace nuevo
        // H-05: los PDFs que nunca llegaron a la caché local NO desaparecen — quedan como
        // fallidos (visibles con REINTENTAR, que baja de la nube) con su meta registrada.
        for (const x of pending) marcarFallido({ ...x.m, motivo: 'descarga' });
      })();
    })();
    // Montaje único a propósito (protegido por restoredRef arriba) — plans.length solo se lee
    // para el valor actual de la guarda en esa única ejecución, no para re-correr en cada cambio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restauración desde la nube: mismo razonamiento que ProjectContext — un navegador nuevo
  // no tiene metadata de planos en localStorage ni PDFs en IndexedDB, pero Supabase guarda
  // ambos (tabla planos + bucket plan_pdfs). Corre una sola vez después de que termina la
  // restauración local, solo cuando la lista local está vacía, y vuelve a cachear todo
  // localmente para que las visitas siguientes sean offline-first de nuevo.
  // Sin ref de montaje único: en dev StrictMode monta el efecto dos veces y un ref dejaría
  // que la primera corrida (abortada) bloquee para siempre a la segunda. El flag ignore
  // alcanza — solo cancela el fetch en vuelo en un desmontaje real.
  useEffect(() => {
    if (!restoreDone) return;
    const proyectoId = getActiveProyectoId();
    if (!proyectoId || plans.length > 0) {
      // Guarda de una sola ejecución para la restauración asíncrona desde la nube de abajo
      // — no se puede derivar de props/estado disponibles durante el render (plans.length
      // se asienta de forma asíncrona vía IndexedDB).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCloudRestoreDone(true);
      return;
    }
    let ignore = false;
    // G-I5/H-05: generación capturada al arrancar — resetPlans la invalida sin desmontar
    // este efecto (cambio de proyecto dentro del workarea no lo re-ejecuta), así que
    // `ignore` solo no alcanza: toda publicación/fallido/cacheo revalida esta generación.
    const genCapturada = restoreGenRef.current;
    const generacionVigente = () => restoreGenRef.current === genCapturada;
    const cantLocalPre = plans.length;
    (async () => {
      const lectura = await leerProyectoUnaVez(proyectoId);
      if (!generacionVigente()) return; // reset durante la lectura: no registrar metas del proyecto viejo
      // Planos agregados localmente durante la red: el set absoluto de abajo los reemplazaría.
      if (!ignore && plansCountRef.current > cantLocalPre) {
        setCloudRestoreDone(true);
        return;
      }
      const meta = lectura.estado === 'datos' ? lectura.data.plans_meta : null;
      if (!ignore && meta && meta.length > 0) {
        // H-05: la meta de BD pasa COMPLETA a la lista canónica ANTES de bajar PDFs — así el
        // guardado debounced (1200 ms) que se dispare con publicaciones parciales escribe la
        // lista entera y el guard `delete ... not in (p_planos)` nunca borra los fallidos.
        registrarMetas(meta);
        // Carga silenciosa: el PDF seleccionado primero, el resto por cola corta. Cada uno se
        // cachea en IndexedDB y el plano se publica en cuanto está listo.
        const publicar = (item: PlanItem) => {
          if (!generacionVigente()) return; // G-I5: un plano del proyecto anterior nunca se publica en el nuevo
          setPlans((prev) => agregarSiAusente(prev, item, retiradosRef.current));
        };

        /* Sesión vigente al ARRANCAR la restauración (H-07): cada descarga en vuelo re-verifica
         *  usuario y proyecto antes de cachear — tras logout/expiración/cambio de cuenta la
         *  descarga tardía NO repuebla la caché de PDFs que la limpieza ya vació. G-I5: también
         *  la generación — cubre la ventana entre resetPlans() y setActiveProyectoId(B), donde
         *  usuario/proyecto aún parecen vigentes pero el workspace ya es otro. */
        const uidInicio = (await supabase.auth.getSession()).data.session?.user.id ?? null;
        if (!generacionVigente()) return; // reset durante getSession: aborto sin tocar el estado nuevo
        const sesionVigente = async (): Promise<boolean> =>
          generacionVigente() &&
          ((await supabase.auth.getSession()).data.session?.user.id ?? null) === uidInicio &&
          getActiveProyectoId() === proyectoId;
        // Ciclo por plano en restorePlanFile; el proveedor conserva el registro en vuelo,
        // la publicación (publicar/agregarSiAusente) y las señales de sesión/proyecto/retirado
        // que el ciclo consulta antes de cachear y de publicar.
        const bajar = async (m: (typeof meta)[number]): Promise<PlanItem | null> => {
          if (!generacionVigente()) return null; // G-I5: la cola huérfana no descarga ni marca cargando en el proyecto nuevo
          marcarCargando(m.id);
          const resultado = await restorePlanFile(m, {
            proyectoId,
            estaRetirado: (id) => retiradosRef.current.has(id),
            sesionVigente,
            sigueVigente: () => !ignore && generacionVigente() && !retiradosRef.current.has(m.id),
          });
          // G-I5: si resetPlans corrió durante la descarga, este resultado es del proyecto
          // viejo — no tocar NI planRestore NI enVuelo del workspace nuevo (ya los limpió el reset).
          if (!generacionVigente()) return null;
          if (resultado.estado === 'retirado') {
            // El borrado pudo limpiar ANTES de que arrancara esta descarga: no dejar restos
            // de «cargando» ni del id en vuelo.
            enVueloRef.current.delete(m.id);
            setPlanRestore((r) => sinCargando(r, m.id));
            return null;
          }
          if (resultado.estado === 'ok') {
            marcarOk(m.id);
            return resultado.item;
          }
          if (!ignore && generacionVigente() && !retiradosRef.current.has(m.id)) {
            // H-05: el fallido se expone en ESTADO (meta completa + motivo) — visible en la
            // lista con REINTENTAR, y presente en la unión que se guarda a BD y localStorage.
            // G-I5: con la generación muerta ni siquiera se llega aquí (return temprano arriba).
            marcarFallido({ ...m, motivo: 'descarga' });
          }
          return null;
        };
        /* El plano SELECCIONADO (o el primero como respaldo) baja y se publica SOLO: el visor
           puede dibujar antes de que llegue el secundario lento. El resto entra por una cola
           corta de 2 y se anexa por ID conforme está listo — actualización funcional para no
           pisar lo que ya se publicó. */
        const [primero, ...resto] = metaOrdenadaParaRestaurar(meta);
        if (primero) {
          const item = await bajar(primero);
          if (item) publicar(item);
        }
        await colaCorta(
          resto,
          2,
          async (m) => (await bajar(m)) ?? null,
          (item) => publicar(item),
        );
      }
      if (!ignore && generacionVigente()) setCloudRestoreDone(true);
    })();
    return () => {
      ignore = true;
    };
    // Montaje único después de la restauración local — plans.length solo se lee para la
    // guarda de lista vacía.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreDone]);

  // Meta local: la UNIÓN de metas conocidas (canónicas + vivos + fallidos), nunca la lista
  // parcial de `plans` sola — si no, un refresh durante la restauración perdía los metadatos
  // de los planos cuyo PDF aún no llegó (H-05).
  useEffect(() => {
    if (!restoreDone) return;
    const vivos = metasDesdePlanes(plans);
    persistMeta(unionMetas(metaCanonica, vivos, planRestore.fallidos));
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
      const vivos = metasDesdePlanes(plans);
      const meta = unionMetas(metaCanonica, vivos, planRestore.fallidos);
      saveProyectoPlansMeta(proyectoId, meta);
    },
    1200,
    [plans, metaCanonica, planRestore, cloudRestoreDone],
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
    [registrarMetas],
  );

  /** Borrado EXPLÍCITO de un plano: única vía que quita su meta de la unión guardada; además marca el id retirado (una descarga tardía ya no lo publica) y borra PDF+meta en nube con reintentos.
   *  Ej: quitar el plano 3 a mitad de su bajada → nunca reaparece ni se cachea. */
  const removePlan = useCallback((id: number) => {
    const proyectoId = getActiveProyectoId();
    if (getWorkspaceWriteAccess({ modulo: 'flow', proyectoId }) !== 'allowed') return;
    setPlans((prev) => prev.filter((p) => p.id !== id));
    // H-05: el borrado EXPLÍCITO es el único que quita la meta de la unión (y de BD vía
    // deletePlanMeta de abajo) — una restauración parcial jamás lo hace por su cuenta.
    setMetaCanonica((prev) => prev.filter((m) => m.id !== id));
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
  }, []);

  const updatePlan = useCallback((id: number, updates: Partial<PlanItem>) => {
    setPlans((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  }, []);

  const confirmPlan = useCallback((id: number) => {
    setPlans((prev) =>
      prev.map((p) => (p.id === id && p.status === 'pending' ? { ...p, status: 'confirmed' } : p)),
    );
  }, []);

  const resetPlans = useCallback(() => {
    // G-I5/H-05: invalidar TODA restauración en vuelo antes de vaciar — vaciar los sets no
    // alcanza, porque el bucle huérfano seguiría publicando/marcando fallidos del proyecto
    // anterior en el nuevo (el efecto no se re-ejecuta al cambiar de proyecto).
    restoreGenRef.current += 1;
    setPlans([]);
    setMetaCanonica([]);
    enVueloRef.current.clear();
    retiradosRef.current.clear();
    setPlanRestore({ cargando: [], fallidos: [] });
    removeFromStorage(PLANS_META_KEY);
  }, []);

  const restorePlans = useCallback(
    (items: PlanItem[]) => {
      registrarMetas(metasDesdePlanes(items));
      setPlans(items);
    },
    [registrarMetas],
  );

  const pauseCloudSync = useCallback(() => setCloudRestoreDone(false), []);
  const resumeCloudSync = useCallback(() => setCloudRestoreDone(true), []);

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
    [metaCanonica],
  );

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
