import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import { UD_BASE_INIT, APS_DEFAULT } from '../constants';
import { loadFromStorage, saveToStorage } from '../services/storageService.ts';
import { loadAparatosUsuario } from '../services/apparatusService.ts';
import {
  loadAparatosProyecto,
  saveAparatosProyecto,
  type ApsProyectoRow,
} from '../services/projectApparatusService.ts';
import { getActiveProyectoId } from '../services/storage/localStorage.ts';
import { APS_STORAGE_KEY } from '../constants/storage-keys.ts';
import { guardaConReintento } from '../../../utils/saveToCloud.ts';
import { devError } from '../../../utils/devError.ts';

/** Aparato sanitario de la lista UD base: id, nombre y cuántas UD (Unidades de Desague) gasta. Ej: lavamanos -> 2 UD. */
export interface UdBaseItem {
  id: string;
  nombre: string;
  ud: number;
}
/** Fila del catálogo APS (Aparatos del Proyecto): sigla, nombre, grupo, UC (Unidades de Consumo) af/ac, UD, presiones mín/máx, consumo de gas y control. Ej: inodoro con ucaf=4.2, ud=4. */
export interface ApsItem {
  id: string;
  s: string;
  n: string;
  g: string;
  ucaf: number;
  ucac: number;
  ud: number;
  pmin: number;
  pmax: number;
  qg: number;
  ctrl: string;
  _blkUd: boolean;
  /** Procedencia del valor efectivo (plan aparatos 2026-11-30): 'norma' verificado,
   *  'criterio' base CivilFlow, 'manual' editado, 'legado' resuelto del histórico.
   *  Registro interno — la UI no pinta distintivo de discrepancia. */
  procedencia?: string;
}

interface ApparatusContextValue {
  udBase: UdBaseItem[];
  aps: ApsItem[];
  setAps: React.Dispatch<React.SetStateAction<ApsItem[]>>;
}

const ApparatusContext = createContext<ApparatusContextValue | null>(null);

function loadAps() {
  const raw = loadFromStorage(APS_STORAGE_KEY, null);
  if (raw && Array.isArray(raw)) return raw;
  return APS_DEFAULT.map((a) => ({ ...a }));
}

/** Entrega la lista de aparatos que usan las tablas, con COPIA POR PROYECTO (plan aparatos 2026-11-30): al montar carga cf_aparatos_proyecto del proyecto activo —no el catálogo de la cuenta— y cada edición guarda SOLO ese proyecto.
 *  La caché local va por proyecto (`aps_v5:<id>`): abrir otro del mismo dueño no muestra el snapshot anterior ni acepta respuestas cruzadas; sin proyecto activo cae al catálogo de la cuenta en lectura.
 *  Ej: proyecto legado sin copia → al PRIMER guardado se crea la copia del histórico (`procedencia: 'legado'`), no al abrir. */
export function ApparatusProvider({ children }: { children?: ReactNode }) {
  const [udBase, setUdBase] = useState<UdBaseItem[]>([...UD_BASE_INIT]);

  const proyectoId = getActiveProyectoId();
  const cacheKey = proyectoId ? `${APS_STORAGE_KEY}:${proyectoId}` : APS_STORAGE_KEY;
  const [aps, setApsState] = useState<ApsItem[]>(() => {
    const raw = loadFromStorage(cacheKey, null);
    if (raw && Array.isArray(raw)) return raw;
    return loadAps();
  });
  const dirtyRef = useRef(false);
  const setAps: React.Dispatch<React.SetStateAction<ApsItem[]>> = useCallback((updater) => {
    dirtyRef.current = true;
    setApsState(updater);
  }, []);
  const saveTimerRef = useRef<number | null>(null);
  /* Revisión de la copia en BD. `undefined` = carga pendiente o fallida: NO se guarda encima;
     `null` = ausencia confirmada (primera creación / proyecto legado); string = copia existente. */
  const revisionRef = useRef<string | null | undefined>(undefined);

  // Carga al montar o cambiar de proyecto: una respuesta tardía con edición en curso (dirty) no pisa lo editado, y un fallo de carga deja revisionRef en undefined (no se guarda encima).
  useEffect(() => {
    let cancelled = false;
    if (!proyectoId) {
      // Sin proyecto activo (paneles previos a la creación): catálogo de la cuenta, lectura.
      void loadAparatosUsuario().then((data) => {
        if (cancelled || !data) return;
        if (dirtyRef.current) return;
        setUdBase(data.udBase.length > 0 ? data.udBase : [...UD_BASE_INIT]);
        setApsState(data.aps);
        saveToStorage(cacheKey, data.aps);
      });
      return () => {
        cancelled = true;
        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      };
    }
    void loadAparatosProyecto(proyectoId).then((res) => {
      if (cancelled) return;
      /* Edición en curso: NO sobrescribir con una respuesta que llegó tarde ni de otro
         proyecto (H-03). La caché ya está aislada por proyecto. */
      if (dirtyRef.current) return;
      if (res.estado === 'error') {
        revisionRef.current = undefined; // fallo ≠ ausencia: no guardar encima
        return; // conserva el respaldo local
      }
      if (res.estado === 'ausente') {
        revisionRef.current = null; // primera creación permitida en el primer guardado válido
        /* Proyecto LEGADO sin copia: resolver el catálogo histórico del dueño autorizado,
           solo con ausencia confirmada. Queda como 'legado' hasta que el usuario edite. */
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
      setApsState(res.aps);
      saveToStorage(cacheKey, res.aps);
    });
    return () => {
      cancelled = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    };
  }, [proyectoId, cacheKey]);

  useEffect(() => {
    saveToStorage(cacheKey, aps);
  }, [aps, cacheKey]);

  // Guardado debounced (600 ms) de la copia por proyecto: solo con revisión confirmada y si el proyecto sigue siendo el mismo al disparar el timer.
  useEffect(() => {
    if (!proyectoId) return; // sin proyecto: las ediciones NO crean copia ni tocan la cuenta
    if (!dirtyRef.current) return;
    /* Sin base confirmada (carga en vuelo o fallo) NO se guarda: conserva borrador y caché. */
    const revision = revisionRef.current;
    if (revision === undefined) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const pid = getActiveProyectoId();
      if (!pid || pid !== proyectoId) return; // cambió de proyecto en vuelo: no guardar cruzado
      const aGuardar = aps;
      void guardaConReintento('aparatos-proyecto', async () => {
        // Con la revisión EDITADA: si otro cliente guardó después → conflicto explícito
        // (el local se conserva; guardaConReintento avisa). Primera vez: null = LWW.
        const nueva = await saveAparatosProyecto(pid, aGuardar, revision);
        revisionRef.current = nueva;
      }).catch((e) => {
        devError('ApparatusContext save (por proyecto):', e);
      });
    }, 600);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    };
  }, [aps, proyectoId]);

  const value = useMemo(
    () => ({
      udBase,
      aps,
      setAps,
    }),
    [udBase, aps, setAps],
  );

  return <ApparatusContext.Provider value={value}>{children}</ApparatusContext.Provider>;
}

/** Lee el catálogo de aparatos. Falla fuera del provider. */
export function useApparatus() {
  const ctx = useContext(ApparatusContext);
  if (!ctx) throw new Error('useApparatus must be used within ApparatusProvider');
  return ctx;
}

/** Tipo de fila con procedencia, para servicios y pruebas. */
export type { ApsProyectoRow };
