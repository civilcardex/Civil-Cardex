/**
 * Estado central del área de trabajo: pestaña activa, redes activas (af/ac/san/ll/gas/…), colores por red y persistencia de todo eso por proyecto (localStorage + BD).
 * Ej: activar la red gas en el menú de redes se guarda en ACTIVE_NETS_KEY y el visor lo relee al montar.
 */
/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { useDebouncedEffect } from '../../../hooks/useDebouncedEffect.ts';
import { useTramos } from '../context/TramosContext.tsx';
import { useProject } from '../context/ProjectContext.tsx';
import { useApparatus } from '../context/ApparatusContext.tsx';
import { usePlans } from '../context/PlansContext.tsx';
import { REDES } from '../constants';
import { NETS } from '../lib/PlanoEngine/PlanoState.ts';
import { devError } from '../../../utils/devError.ts';
import { loadFromStorage, saveToStorage, getActiveProyectoId } from '../services/storageService.ts';
import { saveRedesActivas } from '../services/projectDataService.ts';
import { leerProyectoUnaVez } from '../services/projectOpen.ts';
import { loadNetColors, applyNetColors } from '../services/netColorsService.ts';
import {
  ACTIVE_NETS_KEY,
  NET_COLOR_PREFIX,
  NETS_CHANGED_EVENT,
} from '../constants/storage-keys.ts';
import { useWorkAreaFloorEditor } from './useWorkAreaFloorEditor.ts';
import { useWorkAreaPlanSelection } from './useWorkAreaPlanSelection.ts';
import { useWorkAreaTab, useWorkAreaNetworkNavigation } from './useWorkAreaNavigation.ts';

/** Hook raíz del área de trabajo: une contexto (tramos/proyecto/planes) con la UI (pestaña, redes, colores) y su persistencia. Ej: tabInicial='memoria' abre el área directamente en esa pestaña. */
export function useWorkAreaState(tabInicial?: string | null, onTabChange?: (t: string) => void) {
  const tramosCtx = useTramos();
  const projectCtx = useProject();
  const apparatusCtx = useApparatus();
  const plansCtx = usePlans();

  const { tab, setTab } = useWorkAreaTab(tabInicial, onTabChange);

  const [redes, setRedes] = useState<Set<string>>(() => {
    const saved = loadFromStorage(ACTIVE_NETS_KEY, null);
    if (saved && Array.isArray(saved)) return new Set(saved);
    return new Set(['san', 'vent', 'll']);
  });

  const redesActivas = useMemo(
    () =>
      REDES.filter(
        (r) => redes.has(r.id) && r.id !== 'vent' && r.id !== 'recolectora' && r.id !== 'rejillas',
      ),
    [redes],
  );

  // Sincronización en la nube de "Redes activas"/"Equipos activos" — antes solo vivía en
  // localStorage, así que nunca seguía al proyecto (reabrir desde Profile, un navegador nuevo
  // u otro dispositivo siempre recaía en el default hardcodeado ['san','ll']). Replica el
  // patrón restoreDone de ProjectContext: redesRestoreDone arranca en true solo si ya existen
  // datos locales del proyecto activo (para que una caché realmente limpiada cargue desde
  // Supabase en vez de que el efecto de guardado persista el default sobre lo guardado antes).
  const [redesRestoreDone, setRedesRestoreDone] = useState(() => {
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return true;
    return loadFromStorage(ACTIVE_NETS_KEY, null) != null;
  });

  useEffect(() => {
    if (redesRestoreDone) return;
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return;
    let ignore = false;
    (async () => {
      const lectura = await leerProyectoUnaVez(proyectoId);
      /* La lectura tarda: solo se aplica si este sigue siendo el proyecto activo del usuario. */
      if (ignore || getActiveProyectoId() !== proyectoId) return;
      const redesGuardadas = lectura.estado === 'datos' ? lectura.data.redesActivas : null;
      if (redesGuardadas && redesGuardadas.length > 0) {
        setRedes(new Set(redesGuardadas));
      }
      setRedesRestoreDone(true);
    })();
    return () => {
      ignore = true;
    };
    // Se ejecuta una sola vez — redesRestoreDone ya codifica el caso en que no hay nada que restaurar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // El guardado con debounce de 1200ms se cancelaba al desmontar (navegar al visor/lógica antes
  // de que corriera): localStorage y NETS_CHANGED_EVENT nunca se escribían y el visor — que lee
  // active_nets UNA vez al montar — mostraba el set viejo ("me toca volver a activarlas").
  // El unmount-flush ANTES solo subía BD. Ahora el flush hace TODO (localStorage + evento + BD)
  // y corre tanto en el debounce como en el desmonte: salir dentro de la ventana de 1.2 s ya
  // no pierde los checks.
  const redesSaveRef = useRef(redes);
  useEffect(() => {
    redesSaveRef.current = redes;
  }, [redes]);
  const redesRestoreDoneSaveRef = useRef(redesRestoreDone);
  useEffect(() => {
    redesRestoreDoneSaveRef.current = redesRestoreDone;
  }, [redesRestoreDone]);
  const flushRedes = useCallback(() => {
    saveToStorage(ACTIVE_NETS_KEY, [...redesSaveRef.current]);
    window.dispatchEvent(
      new CustomEvent(NETS_CHANGED_EVENT, { detail: [...redesSaveRef.current] }),
    );
    if (!redesRestoreDoneSaveRef.current) return;
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return;
    saveRedesActivas(proyectoId, [...redesSaveRef.current]);
  }, []);
  useDebouncedEffect(
    () => {
      flushRedes();
    },
    1200,

    [redes, redesRestoreDone],
  );
  useEffect(() => {
    return () => flushRedes();
  }, [flushRedes]);

  const networkNavigation = useWorkAreaNetworkNavigation(
    tab,
    redes,
    redesRestoreDone,
    redesActivas,
  );

  const [netColors, setNetColors] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    REDES.forEach((r) => {
      const v = getComputedStyle(document.documentElement).getPropertyValue(`--${r.id}`).trim();
      init[r.id] = v || '#666';
    });
    return init;
  });

  const planSelection = useWorkAreaPlanSelection(plansCtx.plans);
  const floorEditor = useWorkAreaFloorEditor(projectCtx);

  useEffect(() => {
    const restored: Record<string, string> = {};
    REDES.forEach((r) => {
      const raw = localStorage.getItem(NET_COLOR_PREFIX + r.id);
      const saved = raw
        ? (() => {
            try {
              return JSON.parse(raw);
            } catch {
              return raw;
            }
          })()
        : null;
      if (saved && typeof saved === 'string') {
        document.documentElement.style.setProperty('--' + r.id, saved);
        try {
          const nets = NETS;
          const net = nets.find((n) => n.id === r.id);
          if (net) net.col = saved;
        } catch (e) {
          devError(e);
        }
        restored[r.id] = saved;
      } else {
        // Sin override guardado — sincroniza el default de la variable CSS hacia NETS[].col
        // para que el motor de dibujo (que lee exclusivamente de NETS[].col) use el mismo color
        // que la UI/selector de color (que lee de variables CSS). Evita que lluvias quede en
        // morado (#8B5CF6 hardcodeado en PlanoState.ts) mientras la variable CSS dice cyan
        // (#22d3ee).
        const cssVal = getComputedStyle(document.documentElement)
          .getPropertyValue('--' + r.id)
          .trim();
        if (cssVal) {
          try {
            const net = NETS.find((n) => n.id === r.id);
            if (net) net.col = cssVal;
          } catch (e) {
            devError(e);
          }
        }
      }
    });
    if (Object.keys(restored).length > 0) {
      setNetColors((prev) => ({ ...prev, ...restored }));
    }
  }, []);

  // Colores de redes desde la fuente de verdad (perfiles.net_colors), aplicados después del
  // restore local para que la BD gane. loadNetColors además refresca el caché de localStorage.
  useEffect(() => {
    let cancelled = false;
    void loadNetColors().then((colors) => {
      if (cancelled) return;
      applyNetColors(colors);
      setNetColors((prev) => ({ ...prev, ...colors }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    ...tramosCtx,
    ...projectCtx,
    ...apparatusCtx,
    ...plansCtx,

    tab,
    setTab,
    redes,
    setRedes,
    redesRestoreDone,
    redesActivas,
    ...networkNavigation,
    netColors,
    setNetColors,
    confirmedPlanos: planSelection.confirmedPlanos,
    planSelection,
    floorEditor,
  };
}
