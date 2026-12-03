import {
  createContext,
  useContext,
  useMemo,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
  useRef,
} from 'react';
import { usePersistedState } from '../../../hooks/usePersistedState.ts';
import { MATS_DEFAULT, CRIT0, PROFS_DEFAULT, normalizarMatsRci } from '../constants';
import { NOMBRES_PAIS, normalizarPais, type PaisCodigo } from '../constants/jurisdiction.ts';
import { CHEQUEOS_PRESION_KEY } from '../constants/storage-keys.ts';
import { getActiveProyectoId } from '../services/storageService.ts';
import { saveProyectoCoreData, saveProjectCountry } from '../services/projectDataService.ts';
import { leerProyectoUnaVez } from '../services/projectOpen.ts';
import { useDebouncedEffect } from '../../../hooks/useDebouncedEffect.ts';
import type { Piso } from '../lib/shared/projectTypes.ts';

/** Datos generales del proyecto (hoja 1 del cuaderno): identificación, materiales por red y parámetros de cálculo. */
export interface Proyecto {
  nombre: string;
  dir: string;
  ciudad: string;
  pais: string;
  /** Código canónico; null = país pendiente (dato original conservado en `paisOriginal`). */
  paisCodigo?: PaisCodigo | null;
  paisOriginal?: string;
  /** Sube al corregir el país: invalida resultados derivados y bloquea respuestas viejas. */
  paisRevision?: number;
  /** Referencia profesional de una revisión manual o de su no aplicación, por regla. */
  evidenciaNormativa?: Record<string, { aplica: boolean; referencia: string }>;
  /** Tipo de gas de la red (redes gas): 'gn' gas natural | 'glp' gas licuado de petróleo. Define qué columna del catálogo NTC 3728 alimenta el consumo por aparato. */
  tipoGas: 'gn' | 'glp';
  uso: string;
  empresa: string;
  p_red: string;
  dot: string;
  mat_af: string;
  mat_ac: string;
  mat_rci: string;
  mat_san: string;
  mat_ll: string;
  mat_ven: string;
  mat_gas: string;
  altitud: string;
  p_atm: string;
  poblFija: number;
  poblFlot: number;
  areaPiscina: number;
  areaVerdes: number;
  C_escorrentia: number;
  pendienteSan: number;
}

/** Fila del catálogo de materiales de una red: id estable + texto mostrado. Ej: { id: 'af0', val: 'PVC-PR' } (los ids son red + posición, af0 = primer material de af). */
export interface MaterialItem {
  id: string;
  val: string;
}

/** Fila de la tabla de profundidades: red, su color en la tabla (col, ej. 'var(--san)'), profundidad en m (ej. −0.7 bajo losa), norma (RAS (Reglamento de Agua y Saneamiento) D.4.1) y nota. */
export interface ProfItem {
  id: string;
  red: string;
  col: string;
  prof: number;
  norma: string;
  nota: string;
}

/** Fila de la tabla de criterios de diseño: red, parámetro con valor y unidades, norma y artículo que lo exige, y si cumple. Ej: velocidad máxima en af según RAS (Reglamento de Agua y Saneamiento). */
export interface CritItem {
  id: string;
  red: string;
  param: string;
  val: string;
  uni: string;
  norma: string;
  art: string;
  cumple: string;
  nota: string;
}

/** Valores de arranque de un proyecto nuevo (materiales PVC-PR, altitud 959, pendiente sanitaria 0.02…). recoverProyecto los mezcla sobre datos viejos. */
export const PROY_DEFAULTS: Proyecto = {
  nombre: '',
  dir: '',
  ciudad: '',
  pais: '',
  tipoGas: 'gn',
  uso: '',
  empresa: '',
  p_red: '',
  dot: '',
  mat_af: 'PVC-PR',
  mat_ac: 'CPVC',
  mat_rci: '',
  mat_san: 'PVC-S',
  mat_ll: 'PVC-S',
  mat_ven: 'PVC-V',
  mat_gas: '',
  altitud: '959',
  p_atm: '90.32',
  poblFija: 6,
  poblFlot: 10,
  areaPiscina: 40.12,
  areaVerdes: 50,
  C_escorrentia: 0.95,
  pendienteSan: 0.02,
};

// ponytail: structuredClone en vez de 3 clonadores manuales (ya se usa en PlanoHistory).
const MATS_CLONED: Record<string, MaterialItem[]> = structuredClone(MATS_DEFAULT);
const PROFS_CLONED: ProfItem[] = structuredClone(PROFS_DEFAULT);
const CRITS_CLONED: CritItem[] = structuredClone(CRIT0);

// Proyectos guardados antes del renombre ciudad/pais aún tienen las claves viejas 'mun'/'dep' — se
// mapean una sola vez al cargar para que los proyectos existentes no parezcan perder ciudad/país.
function recoverProyecto(saved: unknown): Proyecto {
  const s = saved as Partial<Proyecto> & { mun?: string; dep?: string };
  const j = normalizarPais(s.paisCodigo ?? s.pais ?? s.dep);
  return {
    ...PROY_DEFAULTS,
    ...s,
    ciudad: s.ciudad ?? s.mun ?? PROY_DEFAULTS.ciudad,
    pais: j.pendiente ? j.original || '' : j.nombre,
    paisCodigo: j.codigo,
    paisOriginal: j.pendiente ? j.original : undefined,
  };
}

/** Estado agregado del proyecto (pisos/materiales/profundidades/criterios) en un solo contexto. */
interface ProjectContextValue {
  pisos: Piso[];
  proy: Proyecto;
  mats: Record<string, MaterialItem[]>;
  profs: ProfItem[];
  crits: CritItem[];
  setPisos: React.Dispatch<React.SetStateAction<Piso[]>>;
  setP: (k: string, v: string | number) => void;
  setProyAll: (p: Proyecto) => void;
  /** Corrige el país SOLO con confirmación: conserva planos/datos, invalida derivados y marca
   *  los ajustes manuales para revisión. Ej: corregir un proyecto con 'México' a PE. */
  corregirPais: (codigo: PaisCodigo, confirmado: boolean) => Promise<boolean>;
  setProy: React.Dispatch<React.SetStateAction<Proyecto>>;
  setMats: React.Dispatch<React.SetStateAction<Record<string, MaterialItem[]>>>;
  setProfs: React.Dispatch<React.SetStateAction<ProfItem[]>>;
  setCrits: React.Dispatch<React.SetStateAction<CritItem[]>>;
  resetToDefaults: () => void;
  /** Pausa el guardado nube antes de reset+repoblado: sin pausa, el vacío del reset borra la BD. */
  pauseCloudSync: () => void;
  resumeCloudSync: () => void;
}

/** Contexto React que comparte el estado del proyecto con toda el área de trabajo: lo crea ProjectProvider y se lee con useProject (o los atajos de abajo). */
export const ProjectContext = createContext<ProjectContextValue | null>(null);

/** Provee el estado de proyecto (pisos/materiales/profundidades/criterios). */
export function ProjectProvider({ children }: { children?: ReactNode }) {
  const [pisos, setPisos] = usePersistedState<Piso[]>('civilflow_pisos', []);
  const [proy, setProy] = usePersistedState<Proyecto>(
    'civilflow_proy',
    PROY_DEFAULTS,
    recoverProyecto,
  );
  const [mats, setMats] = usePersistedState<Record<string, MaterialItem[]>>(
    'civilflow_mats',
    MATS_CLONED,
    (saved) => {
      const savedMats = saved as Record<string, MaterialItem[]>;
      const merged = { ...MATS_CLONED };
      for (const k of Object.keys(savedMats)) {
        merged[k] = savedMats[k];
      }
      return normalizarMatsRci(merged); // rci siempre canónico (claves PIPES)
    },
  );
  const [profs, setProfs] = usePersistedState<ProfItem[]>('civilflow_profs', PROFS_CLONED);
  const [crits, setCrits] = usePersistedState<CritItem[]>('civilflow_crits', CRITS_CLONED);
  const latestCoreRef = useRef('');
  useEffect(() => {
    latestCoreRef.current = JSON.stringify([
      pisos,
      proy.nombre,
      proy.paisCodigo ?? proy.pais,
      proy.paisRevision ?? 0,
      proy.evidenciaNormativa,
      mats,
      profs,
      crits,
    ]);
  }, [pisos, proy, mats, profs, crits]);

  const setP = useCallback(
    (k: string, v: string | number) => setProy((p) => ({ ...p, [k]: v })),
    [setProy],
  );
  const setProyAll = useCallback((p: Proyecto) => setProy(p), [setProy]);

  const corregirPais = useCallback(
    async (codigo: PaisCodigo, confirmado: boolean) => {
      if (!confirmado) return false;
      const proyectoId = getActiveProyectoId();
      if (!proyectoId || !(await saveProjectCountry(proyectoId, codigo))) return false;
      setProy((p) => ({
        ...p,
        pais: NOMBRES_PAIS[codigo],
        paisCodigo: codigo,
        evidenciaNormativa: p.paisCodigo === codigo ? p.evidenciaNormativa : {},
        paisOriginal: undefined,
        paisRevision: (p.paisRevision ?? 0) + 1,
      }));
      // Resultados derivados del perfil anterior: se invalidan, no se restauran en silencio.
      try {
        localStorage.removeItem(`civilflow_${CHEQUEOS_PRESION_KEY}`);
      } catch {
        /* sin storage: nada que invalidar */
      }
      setCrits((cs) => cs.map((c) => ({ ...c, cumple: 'Revisar tras corregir país' })));
      return true;
    },
    [setProy, setCrits],
  );

  const resetToDefaults = useCallback(() => {
    setPisos([]);
    setProy({ ...PROY_DEFAULTS });
    setMats(structuredClone(MATS_DEFAULT));
    setProfs(structuredClone(PROFS_DEFAULT));
    setCrits(structuredClone(CRIT0));
  }, [setPisos, setProy, setMats, setProfs, setCrits]);

  // Respaldo en la nube con debounce de todo lo que pertenece al proyecto, salvo trazos y
  // PDFs de planos (esos se guardan por sus propios caminos dedicados). Mismo patrón de
  // debounce que usePersistedState en localStorage, pero con ventana más larga porque aquí
  // se golpea la red. Condicionado a restoreDone para que el estado vacío del montaje jamás
  // borre el respaldo en la nube cuando la restauración asíncrona de abajo tarda más que la
  // ventana del debounce. restoreDone nace en true cuando no hay nada que restaurar (sin
  // proyecto activo o con datos locales presentes) y solo pasa a true cuando la restauración
  // asíncrona de la nube aplica sus datos.
  const [restoreDone, setRestoreDone] = useState(() => {
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return true;
    // Solo pisos locales marcan el estado como completo: nombre/mats sin pisos fue exactamente
    // el estado del incidente 2026-09-24 (borrado de cf_pisos) y si marcara restoreDone la
    // restauración de nube jamás correría — generador vacío para siempre con pisos en BD.
    // mats se excluye a propósito: siempre cae al default no vacío MATS_CLONED (categorías
    // predefinidas por red), así que Object.keys(mats).length da > 0 incluso con localStorage
    // vacío o acabado de limpiar — incluirlo aquí habría vuelto hasLocalData
    // incondicionalmente, saltándose el efecto de restauración de la nube de abajo en cada
    // montaje (navegador nuevo, logout/login, reapertura desde Profile) y el proyecto siempre
    // mostraría defaults en blanco en vez del respaldo real.
    return pisos.length > 0;
  });
  // TUMBA de borrado total (auditoría ronda 7 R-6): el guard anti-incidente de arriba hace
  // imposible persistir pisos:[] por el RPC (server-side lo rechaza), y sin marca el borrado
  // del ÚLTIMO piso se revertía en cada montaje — la restauración re-traía lo "borrado".
  // Distinción: tumba = restoreDone ya true (restauración completa) + pisos pasan de >0 a 0.
  // Ámbito LOCAL: cruzar dispositivos el borrado total no viaja (deuda documentada — necesita
  // columna de tumba en cf_proyectos; hoy ningún path del RPC puede expresarlo).
  const pisosPrevRef = useRef(pisos.length);
  useEffect(() => {
    const antes = pisosPrevRef.current;
    pisosPrevRef.current = pisos.length;
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return;
    const key = `civilflow_pisos_tumba_${proyectoId}`;
    if (restoreDone && antes > 0 && pisos.length === 0) {
      try {
        localStorage.setItem(key, JSON.stringify({ ts: Date.now() }));
      } catch {
        /* sin storage: la tumba no aplica */
      }
    } else if (pisos.length > 0) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignorar */
      }
    }
  }, [pisos.length, restoreDone]);

  useDebouncedEffect(
    () => {
      if (!restoreDone) return;
      const proyectoId = getActiveProyectoId();
      if (!proyectoId) return;
      const isEmptyCore =
        pisos.length === 0 &&
        profs.length === 0 &&
        crits.length === 0 &&
        Object.keys(mats).length === 0 &&
        proy.nombre.trim() === '';
      if (isEmptyCore) return;
      // Pisos vacíos NUNCA respaldan (incidente 2026-09-24: estado local parcial — nombre/
      // materiales presentes, pisos aún sin restaurar — guardaba pisos:[] y el RPC destructivo
      // borraba cf_pisos entera, mismo patrón que cf_planos 2026-09-18). La lista se reconstruye
      // desde la nube al montar; borrar pisos a mano se persiste con ≥1 restante.
      if (pisos.length === 0) return;
      saveProyectoCoreData(proyectoId, { pisos, proy, mats, profs, crits });
    },
    1200,
    [pisos, proy, mats, profs, crits, restoreDone],
  );

  // Restauración de la nube al montar: la fuente de verdad del área de trabajo es
  // localStorage, que llega vacío en un navegador nuevo (re-login, otro dispositivo,
  // storage limpiado). Supabase guarda el respaldo — se trae una sola vez mientras el
  // estado local sigue en blanco para que el proyecto, pisos, materiales, profundidades y
  // criterios vuelvan en lugar de mostrar un área de trabajo vacía.
  // Si hay datos locales, ganan ellos (una edición reciente no debe ser pisada por un
  // respaldo más viejo).
  // Sin ref de montaje único: en dev StrictMode monta el efecto dos veces y un ref dejaría
  // que la primera corrida (abortada) bloquee para siempre a la segunda. El flag ignore
  // alcanza — solo cancela el fetch en vuelo en un desmontaje real.
  useEffect(() => {
    if (restoreDone) return;
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return;
    let ignore = false;
    // Firma local antes del fetch: si el usuario editó durante la red (los sets absolutos de
    // abajo son reemplazos, no merges), aplicar el respaldo desharía esas ediciones.
    const firmaPre = latestCoreRef.current;
    (async () => {
      const lectura = await leerProyectoUnaVez(proyectoId);
      const data = lectura.estado === 'datos' ? lectura.data : null;
      if (ignore) return;
      if (latestCoreRef.current !== firmaPre) {
        setRestoreDone(true);
        return;
      }
      // Tumba vigente: el usuario borró TODOS los pisos en este dispositivo — no resucitar
      // los de la nube (se limpia: agregar un piso de nuevo la elimina).
      let tumba = false;
      try {
        tumba = localStorage.getItem(`civilflow_pisos_tumba_${proyectoId}`) != null;
      } catch {
        tumba = false;
      }
      if (data?.pisos && data.pisos.length > 0 && !tumba) setPisos(data.pisos);
      // Datos generales: solo si el local no tiene nombre (estado parcial sin nada propio) —
      // un nombre recién tecleado en un proyecto nuevo no debe pisarse con el respaldo.
      if (data?.proy) {
        // El mapper de filas del RPC devuelve Partial<Proyecto> con campos undefined para
        // las columnas faltantes — se filtran para que los defaults de PROY_DEFAULTS
        // sobrevivan al merge.
        const patch = Object.fromEntries(
          Object.entries(data.proy).filter(([, v]) => v != null),
        ) as Partial<Proyecto>;
        // Corrección de país hecha en este dispositivo: una respuesta iniciada con el perfil
        // anterior NO puede restablecer sus resultados ni la identificación ya corregida.
        setProy((p) => {
          if (p.nombre.trim() !== '') return p;
          const safePatch = { ...patch };
          if ((p.paisRevision ?? 0) > 0) {
            delete safePatch.pais;
            delete safePatch.paisCodigo;
            delete safePatch.paisOriginal;
            delete safePatch.paisRevision;
          }
          return { ...p, ...safePatch };
        });
      }
      if (data?.mats && Object.keys(data.mats).length > 0) setMats(data.mats);
      if (data?.profs && data.profs.length > 0) setProfs(data.profs);
      if (data?.crits && data.crits.length > 0) setCrits(data.crits);
      setRestoreDone(true);
    })();
    return () => {
      ignore = true;
    };
    // Intención de montaje único — restoreDone ya codifica los casos sin restauración, así
    // que nada más necesita re-ejecutarse cuando cambia el estado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pauseCloudSync = useCallback(() => setRestoreDone(false), []);
  const resumeCloudSync = useCallback(() => setRestoreDone(true), []);

  const value = useMemo(
    () => ({
      pisos,
      proy,
      mats,
      profs,
      crits,
      setPisos,
      setP,
      setProyAll,
      corregirPais,
      setProy,
      setMats,
      setProfs,
      setCrits,
      resetToDefaults,
      pauseCloudSync,
      resumeCloudSync,
    }),
    [
      pisos,
      proy,
      mats,
      profs,
      crits,
      setPisos,
      setP,
      setProyAll,
      corregirPais,
      setProy,
      setMats,
      setProfs,
      setCrits,
      resetToDefaults,
      pauseCloudSync,
      resumeCloudSync,
    ],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

/** Hook principal del contexto del proyecto: pisos, materiales, profundidades, criterios y datos generales. Lanza si no hay ProjectProvider encima. */
export function useProject() {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject must be used within ProjectProvider');
  return ctx;
}

/** Atajos para usar solo una parte del estado (pisos, materiales…): existen para no reescribir todo el código cuando los contextos separados se juntaron en uno. */
export const usePisos = () => {
  const { pisos, setPisos } = useProject();
  return { pisos, setPisos };
};

/** Solo el bloque de identificación del proyecto (nombre, ciudad, uso, materiales por red…). */
export const useProyecto = () => {
  const { proy, setP, setProyAll, setProy, corregirPais } = useProject();
  return { proy, setP, setProyAll, setProy, corregirPais };
};
