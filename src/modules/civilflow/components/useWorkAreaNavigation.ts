/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useMemo, useState } from 'react';
import { REDES } from '../constants';
import { OPEN_TAB_KEY } from '../constants/storage-keys.ts';
import { NAV_TABS } from '../constants/uiConfig';
import { setAyudaContext } from '../../../components/help/helpContext.ts';

/** Intro de 1-2 líneas por pestaña para el panel de ayuda. */
const AYUDA_INTROS: Record<string, string> = {
  info: 'Datos del proyecto, ubicación, niveles y parámetros generales que alimentan todo el diseño.',
  planos: 'Carga y calibración de los planos PDF sobre los que se dibujan las redes.',
  datos: 'Catálogo maestro de materiales y parámetros de cálculo por red.',
  visor: 'Dibujo de redes sobre el plano: trazar ramales, ubicar bajantes, aparatos y accesorios.',
  redes: 'Tablas de diseño por red: caudales, diámetros, velocidades y verificaciones normativas.',
  iso: 'Representación isométrica 3D del diseño, detalle de aparatos y equipos de bombeo.',
  inf: 'Informes y memorias de cálculo generadas a partir del diseño.',
  crit: 'Normativa aplicada al proyecto y verificaciones de cumplimiento.',
};

/** Red activa → texto de introducción del panel de ayuda (pedido del cliente: la ayuda muestra solo la red activa). */
const AYUDA_REDES_INTROS: Record<string, string> = {
  san: 'Cálculo de UD, diseño de tramos, bajantes y ventilación de la red sanitaria.',
  ll: 'Método racional, diseño de lluvias, chequeo de bajantes (Wyly-Eaton) y canales.',
  af: 'Unidades de consumo, diseño Hazen-Williams, acometida y accesorios de agua fría.',
  ac: 'Unidades de consumo, diseño, selección de calentador y accesorios de agua caliente.',
  gas: 'Datos generales, Renouard (NTC 3728), chequeo de red y rejillas de ventilación (NTC 3631).',
  rejillas: 'Ventilación de recintos con gas (NTC 3631): sectores, aberturas y rejillas.',
  bom: 'Cálculo y selección de la bomba de aguas residuales y su cámara.',
  ep: 'Equipo de presión constante: datos de entrada, potencia y especificación.',
  rci: 'Diseño contra incendio (NFPA 13/14/20/22): pestañas de Entradas a Verificaciones con sub-secciones al costado; botón Guía de diseño arriba a la izquierda con los 9 pasos del cálculo.',
};

/** Grupo de la guía que la ayuda abre primero según la pestaña (título EXACTO de helpGuideProject). */
const FOCO_AYUDA_TAB: Record<string, string> = {
  planos: 'Requisitos del plano',
};

/** Grupo de la guía que la ayuda abre primero según la red activa (títulos EXACTOS de helpGuideNetworks). */
const FOCO_AYUDA_RED: Record<string, string> = {
  san: 'Sanitaria',
  rci: 'Red contra incendio (NFPA)',
};

const UI_TAB_KEY = 'civilflow_ui_tab';
const UI_RED_KEY = 'civilflow_ui_red';
const UI_PAGES_KEY = 'civilflow_ui_pages';
/** Total de páginas por red (misma cuenta que los PageNav de RedesTab). */
const MAX_PAGINA: Record<string, number> = { san: 4, ll: 4, af: 5, ac: 5, gas: 5, rci: 1 };

/** Lee UI persistida sin romper fuera del navegador (tests/SSR). */
function leerUI(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Persiste UI sin romper fuera del navegador. */
function guardarUI(key: string, val: string): void {
  try {
    sessionStorage.setItem(key, val);
  } catch {
    /* sin almacenamiento: la pestaña solo vive en memoria */
  }
}

/** Páginas por red guardadas como un solo JSON. */
function leerPaginas(): Record<string, number> {
  try {
    const raw = sessionStorage.getItem(UI_PAGES_KEY);
    if (raw) return JSON.parse(raw) as Record<string, number>;
  } catch {
    /* cae a defaults */
  }
  return {};
}

/** Sincroniza la pestaña del proyecto con la ruta, la sesión y la ayuda de la aplicación. */
export function useWorkAreaTab(tabInicial?: string | null, onTabChange?: (t: string) => void) {
  // La pestaña/red/páginas sobreviven a remontajes del subtree (el rebote a 'info' en el
  // primer ingreso a redes era un remount con estado efímero, no una recarga real).
  const [tab, setTab] = useState<string>(() => {
    // Subruta (ped. usuario): el segmento de ruta manda; fallback sessionStorage → 'info'.
    if (tabInicial && NAV_TABS.some((x) => x.id === tabInicial)) return tabInicial;
    const t = leerUI(UI_TAB_KEY);
    return t && NAV_TABS.some((x) => x.id === t) ? t : 'info';
  });
  useEffect(() => guardarUI(UI_TAB_KEY, tab), [tab]);
  // Subrutas: el dueño sincroniza la URL en cada cambio de pestaña.
  useEffect(() => {
    if (onTabChange) onTabChange(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callback estable del dueño
  }, [tab]);

  // Ayuda contextual (orig. usuario): reporta módulo + pestaña activa a la navbar. La sub-pestaña
  // de isometría la reporta IsometriaTab (hijo, reporta más específico): el padre la OMITE y al
  // salir de 'iso' este efecto (que corre después del cleanup del hijo) restaura el reporte.
  useEffect(() => {
    if (tab === 'iso' || tab === 'redes') return;
    const label = NAV_TABS.find((t) => t.id === tab)?.l || tab;
    setAyudaContext({
      key: `cf:${tab}`,
      modulo: 'Civil Flow',
      seccion: label,
      intro: AYUDA_INTROS[tab] || AYUDA_INTROS.info,
      ...(FOCO_AYUDA_TAB[tab] ? { focoGrupo: FOCO_AYUDA_TAB[tab] } : {}),
    });
    return () => setAyudaContext(null);
  }, [tab]);

  useEffect(() => {
    const openTab = sessionStorage.getItem(OPEN_TAB_KEY);
    if (openTab) {
      // Solo pestañas reales: un valor stale dejaba el área en blanco.
      if (NAV_TABS.some((t) => t.id === openTab)) setTab(openTab);
      sessionStorage.removeItem(OPEN_TAB_KEY);
    }
  }, []);
  return { tab, setTab };
}

/** Restaura la red y la página seleccionadas cuando se vuelve a las tablas de diseño. */
export function useWorkAreaNetworkNavigation(
  tab: string,
  redes: ReadonlySet<string>,
  redesRestoreDone: boolean,
  redesActivas: typeof REDES,
) {
  const paginasInit = useMemo(() => leerPaginas(), []);
  const [redActiva, setRedActiva] = useState<string>(() => leerUI(UI_RED_KEY) || 'san');
  useEffect(() => guardarUI(UI_RED_KEY, redActiva), [redActiva]);

  // La red restaurada puede no estar disponible (apagada o valor viejo como 'vent'):
  // corrige cada vez que cambia el set, no solo al montar (el restore de BD llega después).
  useEffect(() => {
    if (!redesRestoreDone) return;
    const ids = redesActivas.map((r) => r.id);
    if (!ids.includes(redActiva) && ids.length > 0) setRedActiva(ids[0]);
  }, [redes, redesRestoreDone, redActiva, redesActivas]);

  // Ayuda contextual por RED (orig. usuario): en Diseño de redes el panel muestra SOLO la
  // ayuda de la red/equipo activo (cf:redes:<red>).
  useEffect(() => {
    if (tab !== 'redes') return;
    const red = REDES.find((r) => r.id === redActiva);
    setAyudaContext({
      key: `cf:redes:${redActiva}`,
      modulo: 'Civil Flow',
      seccion: `Diseño de redes · ${red?.lbl || redActiva}`,
      intro: AYUDA_REDES_INTROS[redActiva] || 'Diseño y verificación de la red activa.',
      ...(FOCO_AYUDA_RED[redActiva] ? { focoGrupo: FOCO_AYUDA_RED[redActiva] } : {}),
    });
    return () => setAyudaContext(null);
  }, [tab, redActiva]);
  /** Página guardada ajustada al total de la red (si guardaste la 9 y la red tiene 4, vuelve
   *  a la 4 — si no, el navegador de páginas apunta a una que no existe). */
  const pag = (red: string): number => {
    const max = MAX_PAGINA[red] ?? 1;
    const v = paginasInit[red];
    return Number.isInteger(v) && (v as number) >= 1 ? Math.min(v as number, max) : 1;
  };
  const [sanPage, setSanPage] = useState<number>(() => pag('san'));
  const [llPage, setLlPage] = useState<number>(() => pag('ll'));
  const [afPage, setAfPage] = useState<number>(() => pag('af'));
  const [acPage, setAcPage] = useState<number>(() => pag('ac'));
  const [gasPage, setGasPage] = useState<number>(() => pag('gas'));
  const [rciPage, setRciPage] = useState<number>(() => pag('rci'));
  useEffect(() => {
    guardarUI(
      UI_PAGES_KEY,
      JSON.stringify({
        san: sanPage,
        ll: llPage,
        af: afPage,
        ac: acPage,
        gas: gasPage,
        rci: rciPage,
      }),
    );
  }, [sanPage, llPage, afPage, acPage, gasPage, rciPage]);

  // Re-clamp: al apagar la subred 'rejillas', el total de gas baja (7→5) y una página
  // 5/6 quedaba fuera de rango (PageNav pintaba "6 de 4"). Encender 'rejillas' NO mueve
  // la página — el render condicional ya redirige la 4 a RejillasVentilacion.
  useEffect(() => {
    if (!redes.has('rejillas') && gasPage > 4) setGasPage(4);
  }, [redes, gasPage, setGasPage]);

  return {
    redActiva,
    setRedActiva,
    sanPage,
    setSanPage,
    llPage,
    setLlPage,
    afPage,
    setAfPage,
    acPage,
    setAcPage,
    gasPage,
    setGasPage,
    rciPage,
    setRciPage,
  };
}
