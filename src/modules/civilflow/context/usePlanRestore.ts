import { sleep } from '../components/shared/sequentialLoad.ts';
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import {
  loadFromStorage,
  saveToStorage,
  removeFromStorage,
  getActiveProyectoId,
} from '../services/storageService.ts';
import { storePDF, loadPDF, deletePDF } from '../services/idbStorage.ts';
import { leerProyectoUnaVez } from '../services/projectOpen.ts';
import { colaCorta, metaOrdenadaParaRestaurar } from '../services/planRestoreQueue.ts';
import {
  agregarLoteSiAusentes,
  agregarSiAusente,
  conCargando,
  conFallido,
  conOk,
  faltantesDesdeMetas,
  pendientesTrasResueltos,
  planItemDeMeta,
  restauradosDesdeMetas,
  sinCargando,
  type PlanRestoreState,
} from '../services/planSelection.ts';
import { restorePlanFile } from './restorePlanFile.ts';
import { persistMeta } from './planMetadata.ts';
import { supabase } from '../../../lib/supabase';
import { PLANS_META_KEY } from '../constants/storage-keys.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
import type { PlanFallido } from '../services/planMetaUnion.ts';
import type { PlanItem } from './PlansContext.tsx';

interface UsePlanRestoreArgs {
  /** Largo VIVO de `plans` al renderizar: equivalen al `plans.length` que leían los efectos
   *  originales (montaje único local; al flip de `restoreDone` en la nube). */
  plansLength: number;
  plansCountRef: RefObject<number>;
  setPlans: Dispatch<SetStateAction<PlanItem[]>>;
  registrarMetas: (ms: PlanMeta[]) => void;
}

/** Cola de restauración de planos del proveedor (extraída de PlansContext): restauración
 *  LOCAL desde IndexedDB y luego la de la NUBE, con su única generación, el registro de
 *  retirados y las solicitudes en curso. El proveedor conserva la escritura local, el
 *  respaldo en la nube y las operaciones alta/baja.
 *  Ej: resetPlans durante la bajada de A → la generación muere y la respuesta tardía no
 *  aparece ni en memoria, caché ni fallidos del workspace nuevo. */
export function usePlanRestore({
  plansLength,
  plansCountRef,
  setPlans,
  registrarMetas,
}: UsePlanRestoreArgs) {
  const restoredRef = useRef(false);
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
  const marcarCargando = useCallback((id: number) => {
    enVueloRef.current.add(id);
    setPlanRestore((r) => conCargando(r, id));
  }, []);
  const marcarOk = useCallback((id: number) => {
    enVueloRef.current.delete(id);
    setPlanRestore((r) => conOk(r, id));
  }, []);
  const marcarFallido = useCallback((meta: PlanFallido) => {
    enVueloRef.current.delete(meta.id);
    setPlanRestore((r) => conFallido(r, meta));
  }, []);

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    // Generación capturada al arrancar (H-05/G-I5): un resetPlans a mitad de la
    // restauración local invalida esta corrida — no publica metas/planos del proyecto viejo.
    const genCapturada = restoreGenRef.current;
    const generacionVigente = () => restoreGenRef.current === genCapturada;
    // Guarda de una sola ejecución para la restauración asíncrona desde localStorage de
    // abajo — no se puede derivar de props/estado disponibles durante el render.
    if (plansLength > 0) {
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
    if (!proyectoId || plansLength > 0) {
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
    const cantLengthPre = plansLength;
    (async () => {
      const lectura = await leerProyectoUnaVez(proyectoId);
      if (!generacionVigente()) return; // reset durante la lectura: no registrar metas del proyecto viejo
      // Planos agregados localmente durante la red: el set absoluto de abajo los reemplazaría.
      if (!ignore && plansCountRef.current > cantLengthPre) {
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

  const pauseCloudSync = useCallback(() => setCloudRestoreDone(false), []);
  const resumeCloudSync = useCallback(() => setCloudRestoreDone(true), []);

  return {
    restoreDone,
    cloudRestoreDone,
    planRestore,
    setPlanRestore,
    enVueloRef,
    retiradosRef,
    restoreGenRef,
    marcarCargando,
    marcarOk,
    marcarFallido,
    pauseCloudSync,
    resumeCloudSync,
  };
}
