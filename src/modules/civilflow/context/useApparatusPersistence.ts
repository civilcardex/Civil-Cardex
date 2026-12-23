/** Persistencia de aparatos por proyecto: carga y conciliación al abrir, caché local por proyecto y autoguardado debounced en cola.
 *  Ej: proyecto P1 → lee `cf_aparatos_proyecto`, cachea en `aps_v5:P1` y guarda cada edición a los 600 ms. */
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { UD_BASE_INIT, APS_DEFAULT } from '../constants';
import { loadFromStorage, saveToStorage } from '../services/storageService.ts';
import { loadAparatosUsuario } from '../services/apparatusService.ts';
import { loadAparatosProyecto, saveAparatosProyecto } from '../services/projectApparatusService.ts';
import { getActiveProyectoId } from '../services/storage/localStorage.ts';
import { APS_STORAGE_KEY } from '../constants/storage-keys.ts';
import { crearColaGuardadoAparatos, type ColaGuardadoAparatos } from './apparatusSaveQueue.ts';
import type { ApsItem, UdBaseItem } from './ApparatusContext.tsx';

/** Firma de la conciliación de ediciones pendientes sobre la copia remota (ver `conciliarAps`).
 *  Ej: servidor [A,B] + pendiente «A.ud = 5» → [A.ud 5, B]. */
export type ConciliadorAps = (
  servidor: ApsItem[],
  pendientes: Array<(p: ApsItem[]) => ApsItem[]>,
) => ApsItem[];

/** Estado de aparatos que expone el provider: lista UD (Unidades de Desague) base, lista APS (Aparatos del Proyecto) y su setter. */
export interface AparatosPersistidos {
  udBase: UdBaseItem[];
  aps: ApsItem[];
  setAps: Dispatch<SetStateAction<ApsItem[]>>;
}

function loadAps(): ApsItem[] {
  const raw = loadFromStorage(APS_STORAGE_KEY, null);
  if (raw && Array.isArray(raw)) return raw;
  return APS_DEFAULT.map((a) => ({ ...a }));
}

/** Carga y persiste los aparatos del proyecto activo: lee la copia del proyecto (o el catálogo de la cuenta sin proyecto), concilia ediciones hechas mientras carga, cachea en local y autoguarda con debounce de 600 ms en cola serializada.
 *  Ej: abrir el proyecto P1 → carga cf_aparatos_proyecto, cachea en `aps_v5:P1` y cada edición viaja a los 600 ms con la revisión vigente. */
export function useApparatusPersistence(conciliarAps: ConciliadorAps): AparatosPersistidos {
  const [udBase, setUdBase] = useState<UdBaseItem[]>([...UD_BASE_INIT]);

  const proyectoId = getActiveProyectoId();
  const cacheKey = proyectoId ? `${APS_STORAGE_KEY}:${proyectoId}` : APS_STORAGE_KEY;
  const [aps, setApsState] = useState<ApsItem[]>(() => {
    const raw = loadFromStorage(cacheKey, null);
    if (raw && Array.isArray(raw)) return raw;
    return loadAps();
  });
  const dirtyRef = useRef(false);
  /** Ediciones aún no confirmadas contra el servidor, en orden: se reaplican sobre la copia
   *  remota si la carga llega después de editar (antes se descartaba la respuesta y la
   *  revisión quedaba indefinida: nunca más se guardaba). */
  const pendientesRef = useRef<Array<(p: ApsItem[]) => ApsItem[]> | null>(null);
  const setAps: Dispatch<SetStateAction<ApsItem[]>> = useCallback((updater) => {
    dirtyRef.current = true;
    pendientesRef.current?.push(
      typeof updater === 'function' ? (updater as (p: ApsItem[]) => ApsItem[]) : () => updater,
    );
    setApsState(updater);
  }, []);
  /** Última lista renderizada: el guardado en cola envía SIEMPRE la edición más reciente. */
  const apsRef = useRef(aps);
  useEffect(() => {
    apsRef.current = aps;
  }, [aps]);
  const saveTimerRef = useRef<number | null>(null);
  /* Revisión de la copia en BD. `undefined` = carga pendiente o fallida: NO se guarda encima;
     `null` = ausencia confirmada (primera creación / proyecto legado); string = copia existente. */
  const revisionRef = useRef<string | null | undefined>(undefined);
  /** Cola de guardados: nunca dos envíos a la vez (el segundo espera al primero y lee la
   *  revisión ya confirmada, en vez de capturar una obsoleta al programar el timer). */
  const colaRef = useRef<ColaGuardadoAparatos | null>(null);
  useEffect(() => {
    if (colaRef.current !== null) return;
    colaRef.current = crearColaGuardadoAparatos({
      leerRevision: () => revisionRef.current,
      escribirRevision: (revision) => {
        revisionRef.current = revision;
      },
      leerLista: () => apsRef.current,
      guardar: saveAparatosProyecto,
    });
  }, []);

  // Carga al montar o cambiar de proyecto: si llega tarde una respuesta con edición en
  // curso, las ediciones pendientes se concilian sobre la copia del servidor (no se pierde
  // ninguna). Un fallo de carga deja revisionRef en undefined (no se guarda encima).
  useEffect(() => {
    let cancelled = false;
    dirtyRef.current = false;
    pendientesRef.current = [];
    // Proyecto nuevo: la revisión anterior NO vale para este; el guardado espera la carga.
    revisionRef.current = undefined;
    if (!proyectoId) {
      // Sin proyecto activo (paneles previos a la creación): catálogo de la cuenta, lectura.
      void loadAparatosUsuario().then((data) => {
        if (cancelled) return;
        const pendientes = pendientesRef.current ?? [];
        pendientesRef.current = null;
        if (!data) return;
        const conciliado = conciliarAps(data.aps, pendientes);
        setUdBase(data.udBase.length > 0 ? data.udBase : [...UD_BASE_INIT]);
        setApsState(conciliado);
        saveToStorage(cacheKey, conciliado);
      });
      return () => {
        cancelled = true;
        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      };
    }
    void loadAparatosProyecto(proyectoId).then((res) => {
      if (cancelled) return;
      // Tras resolver la lectura, la cola de guardado solo necesita la lista vigente.
      const pendientes = pendientesRef.current ?? [];
      pendientesRef.current = null;
      if (res.estado === 'error') {
        revisionRef.current = undefined; // fallo ≠ ausencia: no guardar encima
        // shortcut: sin reintento hasta remontar; el guardado queda bloqueado a propósito
        // para no pisar la BD. Reintentar la carga si esto resulta molesto en campo.
        return; // conserva el respaldo local
      }
      if (res.estado === 'ausente') {
        revisionRef.current = null; // primera creación permitida en el primer guardado válido
        /* Proyecto LEGADO sin copia: resolver el catálogo histórico del dueño autorizado,
           solo con ausencia confirmada. Queda como 'legado' hasta que el usuario edite. */
        if (dirtyRef.current) {
          // Ya hay ediciones locales: la copia nueva nace de ellas y se dispara el guardado
          // pendiente (antes quedaba sin efecto porque el estado no cambiaba).
          setApsState((prev) => [...prev]);
          return;
        }
        void loadAparatosUsuario().then((hist) => {
          if (cancelled || dirtyRef.current || !hist) return;
          setUdBase(hist.udBase.length > 0 ? hist.udBase : [...UD_BASE_INIT]);
          setApsState(
            hist.aps.map((a) => ({
              ...a,
              procedencia: a.procedencia || 'legado',
            })),
          );
        });
        return;
      }
      revisionRef.current = res.revision;
      const conciliado = conciliarAps(res.aps, pendientes);
      setApsState(conciliado);
      saveToStorage(cacheKey, conciliado);
    });
    return () => {
      cancelled = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    };
  }, [proyectoId, cacheKey, conciliarAps]);

  useEffect(() => {
    saveToStorage(cacheKey, aps);
  }, [aps, cacheKey]);

  // Guardado debounced (600 ms) de la copia por proyecto: solo con revisión confirmada y si el proyecto sigue siendo el mismo al disparar el timer.
  useEffect(() => {
    if (!proyectoId) return; // sin proyecto: las ediciones NO crean copia ni tocan la cuenta
    if (!dirtyRef.current) return;
    /* Sin base confirmada (carga en vuelo o fallo) NO se guarda: conserva borrador y caché. */
    if (revisionRef.current === undefined) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const pid = getActiveProyectoId();
      if (!pid || pid !== proyectoId) return; // cambió de proyecto en vuelo: no guardar cruzado
      // En cola: revisión y lista se leen AL ENVIAR (no al programar el timer), así un
      // guardado anterior en vuelo no las deja obsoletas.
      const cola = colaRef.current;
      if (!cola) return;
      void cola.encolar(pid);
    }, 600);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    };
  }, [aps, proyectoId]);

  return { udBase, aps, setAps };
}
