/** Pantalla de diseño de la red contra incendio (RCI): extrae lo GRIS de los trazos, mezcla lo
 *  AMARILLO digitado por id estable, calcula y guarda con debounce. Ej: al marcar «Fluyen» en
 *  un ramal, la derivación y la bomba se recalculan al instante y quedan guardadas. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDebouncedEffect } from '../../../../hooks/useDebouncedEffect.ts';
import { focusRciInput } from './RCIInputTableScroll.tsx';
import { usePlans } from '../../context/PlansContext.tsx';
import { useProject } from '../../context/ProjectContext.tsx';
import { saveToStorage, getActiveProyectoId } from '../../services/storageService.ts';
import { cargarEditorRci } from '../../services/projectDataService.ts';
import { encolarSaveRci } from '../../services/rciSaveQueue.ts';
import { RCI_ESTADO_VIVO_KEY, VISOR_ACTIVE_PLAN_ID_KEY } from '../../constants/storage-keys.ts';
import {
  EV_TRAZOS_SAVED,
  EV_PLAN_LOADED,
  emitRciVivoSaved,
  trazosSavedDe,
} from '../../utils/fixtureEvents.ts';
import { extraerGris, mezclarOverrides } from '../../utils/rci/extract.ts';
import { TECHO_DEF } from '../../utils/rci/ExtractNetwork.ts';
import { registrarEvento, consumir } from '../../utils/rci/fuentesRci.ts';
import { sembrarRci } from '../../utils/rci/RCIRowsModel.ts';
import { inicializarZonasDeTipo } from '../../utils/rci/rciTypes.ts';
import { SUBS_POR_TAB } from '../../utils/rci/RCIRowsModelExtras.ts';
import { clasificar, compute, num } from '../../lib/rci/index.ts';
import type { RciState, TipCalc } from '../../lib/rci/types.ts';
import { NavRciProvider, TABS_RCI, type RciCtx, type TabRci } from './RCIUI.tsx';
import { RciActiveFloorRow, RciDesignTopBar } from './RCIDesignHeader.tsx';
import { RciDesignPanels } from './RCIDesignPanels.tsx';
import { aplicarPerfilPais } from './countryDesignProfile.ts';
import RciGuiaModal from './RCIGuideModal.tsx';
import { acumuladorTrazosFuentes, useRciFloorSources } from './rciFloorSources.ts';
import { useRciDrawingSync } from './useRciDrawingSync.ts';

/** Rótulo legible de un huérfano del merge (dato digitado cuyo dibujo dejó de existir). */
const TIPO_HUERFANO: Record<string, string> = {
  ramal: 'El ramal',
  tramo: 'El tramo',
  piso: 'El piso',
  red: 'La red',
  montante: 'El montante',
};

function primeraSub(tab: TabRci): string | null {
  const subs = SUBS_POR_TAB[tab];
  return subs && subs.length ? subs[0].id : null;
}

/** Componente raíz (el export default): monta el shell de pestañas y corre en vivo el ciclo
 *  extraer → mezclar → calcular → guardar que describe la cabecera. Ej: <RciDesign /> extrae
 *  los pisos confirmados al montar y recalcula la bomba al marcar "Fluyen" en un ramal. */
function RciDesign() {
  const proyecto = getActiveProyectoId();
  const [ciclo, setCiclo] = useState(0);
  return (
    <Editor
      key={proyecto + ':' + ciclo}
      proyecto={proyecto}
      recargar={() => setCiclo((n) => n + 1)}
    />
  );
}

function Editor({ proyecto, recargar }: { proyecto: string | null; recargar: () => void }) {
  const [aviso, setAviso] = useState('');
  const pendienteRef = useRef<{
    proyectoId: string;
    est: RciState;
    clave: string;
    id: string;
  } | null>(null);
  const enviando = useRef(new WeakSet<RciState>());
  const registrar = useCallback((est: RciState) => {
    const rev = est.revisionLocal;
    if (!rev) return;
    const clave = 'rci_pendiente:' + rev.cuenta + ':' + rev.proyecto;
    const pendiente = { clave, proyectoId: rev.proyecto, est, id: crypto.randomUUID() };
    pendienteRef.current = pendiente;
    try {
      sessionStorage.setItem(clave, JSON.stringify(pendiente));
    } catch {
      setAviso('No se pudo conservar el borrador local.');
    }
  }, []);
  const guardar = useCallback(() => {
    const pendiente = pendienteRef.current;
    if (!pendiente || enviando.current.has(pendiente.est)) return;
    const { est, proyectoId, clave, id } = pendiente;
    enviando.current.add(est);
    void encolarSaveRci(proyectoId, est).then((ok) => {
      enviando.current.delete(est);
      if (ok) {
        try {
          const copia = JSON.parse(sessionStorage.getItem(clave) || 'null');
          if (copia?.id === id) sessionStorage.removeItem(clave);
          else if (
            copia?.id === pendienteRef.current?.id &&
            copia &&
            copia.est.revisionLocal?.sesion === est.revisionLocal?.sesion
          )
            sessionStorage.setItem(clave, JSON.stringify(pendienteRef.current));
        } catch {
          setAviso('Revise la copia local.');
        }
      }
      if (pendienteRef.current !== pendiente) return;
      if (ok) {
        pendienteRef.current = null;
        setAviso('');
      } else
        setAviso(
          'Guardado sin confirmar. Si otra sesión cambió el diseño, conserve el borrador y revise la versión remota.',
        );
    });
  }, []);
  function descartar() {
    const pendiente = pendienteRef.current;
    if (!pendiente) return;
    if (enviando.current.has(pendiente.est)) {
      setAviso('Espere la confirmación del guardado antes de descartar.');
      return;
    }
    if (
      !window.confirm(
        '¿Descartar los cambios locales y cargar el diseño del servidor? Descargue el borrador antes si desea conservarlo.',
      )
    )
      return;
    try {
      const copia = JSON.parse(sessionStorage.getItem(pendiente.clave) || 'null');
      if (copia && copia.id !== pendiente.id) {
        setAviso('La copia local cambió. Revísela antes de continuar.');
        return;
      }
      sessionStorage.removeItem(pendiente.clave);
      pendienteRef.current = null;
      recargar();
    } catch {
      setAviso('No se pudo descartar la copia local.');
    }
  }
  useEffect(() => {
    window.addEventListener('online', guardar);
    return () => window.removeEventListener('online', guardar);
  }, [guardar]);
  const [inicial, setInicial] = useState<Awaited<ReturnType<typeof cargarEditorRci>> | null>(null);
  const { plans } = usePlans();
  const { pisos, proy } = useProject();
  /** Estado RCI (Red Contra Incendio) vivo (gris + amarillo); null hasta la primera carga+mezcla. */
  const [estado, setEstado] = useState<RciState | null>(null);
  /** Piso activo (planId): gobierna las secciones de rociadores e hidráulica. */
  const [planActivo, setPlanActivo] = useState<string | null>(null);
  /** Mensajes de huérfanos del último merge (avisos, jamás borrado silencioso). */
  const [huerfanos, setHuerfanos] = useState<string[]>([]);
  /** Error de lectura BD (Base de Datos): mientras exista, el autoguardado queda apagado y
   *  la pantalla muestra el aviso en vez de defaults que pisarían el diseño guardado. */
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [guiaOpen, setGuiaOpen] = useState(false);
  /** Pestaña activa + la sub-pestaña abierta de cada una (se recuerda al volver). */
  const [tab, setTab] = useState<TabRci>('entradas');
  const seccionRef = useRef<HTMLDivElement>(null);
  const [subs, setSubs] = useState<Partial<Record<TabRci, string | null>>>({});
  const estadoRef = useRef<RciState | null>(null);

  /* Tick que refresca TODO lo leído del doc de trazos cuando el autosave del visor escribe
   * (muros/ramales/rociadores nuevos): sin él «Ramales del piso» y las verificaciones leían el
   * doc rancio de al montar (orig. usuario). Se consume en fuentes/dibujo/rectFuego. */
  const [trazosTick, setTrazosTick] = useState(0);
  useEffect(() => {
    const h = (evento: Event): void => {
      const detalle = trazosSavedDe(evento);
      // Evento de OTRO proyecto (dos pestañas abiertas): no re-leer este (registrarEvento
      // devuelve false y no tocamos el tick). Sin detalle (emisor antiguo) acumula la
      // invalidación amplia, como antes. Varios eventos ANTES del render se ACUMULAN: todos
      // re-leen (antes la marca escalar solo recordaba al último del grupo).
      if (!registrarEvento(acumuladorTrazosFuentes, detalle, String(getActiveProyectoId() ?? '')))
        return;
      setTrazosTick((t) => t + 1);
    };
    window.addEventListener(EV_TRAZOS_SAVED, h);
    return () => window.removeEventListener(EV_TRAZOS_SAVED, h);
  }, []);

  /* Consume los eventos acumulados DESPUÉS del render (nunca durante): el memo ya los usó
     para re-leer solo los planos tocados y el resto del estado queda como estaba. Sin esto,
     un remontaje podría reusar marcas viejas y saltarse una re-lectura. */
  useEffect(() => {
    consumir(acumuladorTrazosFuentes);
  }, [trazosTick]);

  /** Fuentes por plano confirmado: label y NPT (Nivel de Piso Terminado) del piso + doc de trazos
   *  RCI (Red Contra Incendio); la acumulación/selección/poda vive en fuentesRci.ts. Ej: dos
   *  guardados (planos 3 y 7) → se re-leen 3 y 7; el resto sale de caché si su firma no cambió. */
  const fuentes = useRciFloorSources(plans, pisos, trazosTick);

  /** Techo (m) con el que se extrae el gris: el de la tipología del piso activo — la misma vía
   *  que RciHidraulica (tip.roc.HtFt/3.28084, que para la tipología ACTIVA es el htecho de
   *  Entradas). Sin estado cargado aún cae al default del extractor (5.3). */
  const techoGris = useMemo(() => num(estado?.clas.htecho) || TECHO_DEF, [estado]);
  // ponytail: con el siPrev del merge, un zRam ya mezclado no sigue al techo cuando la tipología
  // cambia de htecho — limpiar "Cota de los ramales" lo resincroniza con la cota del dibujo.
  /** La parte gris (geometría del dibujo) se re-extrae cuando cambian planos, pisos o el techo. */
  const catalogoEsp = estado?.esp;
  const gris = useMemo(
    () => extraerGris(fuentes, { techo: techoGris, catalogoEsp }),
    [fuentes, techoGris, catalogoEsp],
  );

  useEffect(() => {
    if (!proyecto) return;
    let activa = true;
    void cargarEditorRci(proyecto)
      .then((carga) => {
        if (!activa) return;
        const { revision } = carga;
        const clave = 'rci_pendiente:' + revision.cuenta + ':' + proyecto;
        try {
          const copia = JSON.parse(sessionStorage.getItem(clave) || 'null');
          const rev = copia?.est?.revisionLocal;
          if (rev && rev.cuenta === revision.cuenta && rev.proyecto === proyecto) {
            carga.datos = copia.est;
            carga.revision = rev;
            pendienteRef.current = { ...copia, clave, proyectoId: proyecto };
            setAviso('Borrador recuperado de esta pestaña.');
          }
        } catch {
          setAviso('No se pudo leer el borrador local.');
        }
        setInicial(carga);
      })
      .catch((e) => {
        if (activa) setErrorCarga(String(e));
      });
    return () => {
      activa = false;
    };
  }, [proyecto]);
  useEffect(() => {
    if (!inicial) return;
    const base = estadoRef.current ?? inicial.datos;
    const mezcla = mezclarOverrides(gris, base);
    mezcla.estado.revisionLocal = inicial.revision;
    const sembrado = aplicarPerfilPais(sembrarRci(mezcla.estado, proy.nombre), proy.pais);
    const est = sembrado.pisos.rows.reduce(
      (actual, _, i) => inicializarZonasDeTipo(actual, i),
      sembrado,
    );
    estadoRef.current = est;
    setEstado(est);
    if (pendienteRef.current) registrar(est);
    saveToStorage(RCI_ESTADO_VIVO_KEY, est);
    emitRciVivoSaved();
    setHuerfanos(
      mezcla.huerfanos.map((h) => {
        const nombre = h.nombre.trim();
        const nombreLegible = nombre && !/^\d+$/.test(nombre) ? ` "${nombre}"` : '';
        return `${TIPO_HUERFANO[h.tipo] || 'El dato'}${nombreLegible} ya no está en el dibujo; sus datos digitados NO se conservan automáticamente. Redibuje el elemento y vuelva a digitarlos.`;
      }),
    );
    setPlanActivo((cur) => {
      if (cur) return cur;
      const claves = Object.keys(est.redes);
      return claves.length ? claves[0] : null;
    });
  }, [inicial, gris, proy.nombre, proy.pais, registrar]);

  useDebouncedEffect(guardar, 600, [estado], { flushOnUnmount: true });

  const editar = useCallback(
    (fn: (e: RciState) => RciState) => {
      const cur = estadoRef.current;
      if (!cur) return;
      const next = { ...fn(cur), revisionLocal: cur.revisionLocal };
      estadoRef.current = next;
      /* Registro inmediato (H-3): proyecto capturado ahora, antes de cualquier cambio de
       pestaña; el espejo local se escribe al instante para que el visor no lea viejo. */
      const proyectoId = getActiveProyectoId();
      if (proyectoId) {
        registrar(next);
        saveToStorage(RCI_ESTADO_VIVO_KEY, next);
        emitRciVivoSaved();
      }
      setEstado(next);
    },
    [registrar],
  );

  const tips = useMemo(() => (estado ? clasificar(estado) : null), [estado]);
  const planIdActivo = planActivo;
  /* El piso ACTIVO DEL VISOR manda (orig. usuario: el chequeo de muros es del piso donde
   * dibujas) — antes arrancaba con la 1.ª red extraída y el chequeo evaluaba OTRO piso.
   * Se sincroniza al montar y cada vez que el visor carga un piso. */
  useEffect(() => {
    const sync = (): void => {
      const id = localStorage.getItem(VISOR_ACTIVE_PLAN_ID_KEY);
      if (id) setPlanActivo(id);
    };
    sync();
    window.addEventListener(EV_PLAN_LOADED, sync);
    return () => window.removeEventListener(EV_PLAN_LOADED, sync);
  }, []);
  const { dibujo, rectFuego } = useRciDrawingSync(planIdActivo, trazosTick);
  const R = useMemo(
    () => (estado && tips ? compute(estado, tips, dibujo ?? undefined) : null),
    [estado, tips, dibujo],
  );

  /** Índice de fila por planId (los ids de plano son estables aunque se renombre el piso). */
  const idxPorPlanId = useMemo(() => {
    const m = new Map<string, number>();
    if (!estado) return m;
    estado.pisos.rows.forEach((r, i) => {
      const pid = (r as { planId?: string }).planId;
      if (pid !== undefined && pid !== null) m.set(String(pid), i);
    });
    return m;
  }, [estado]);

  const idxActivo = planIdActivo ? idxPorPlanId.get(planIdActivo) : undefined;
  /* La tipología activa es UNA sola para Criterios, Rectángulo e Hidráulica (ped. plan
   *  2026-11-27): sale de pisos.activa, no del piso del visor. Hidráulica calcula sobre el
   *  piso REPRESENTATIVO de esa tipología (su red es la que se pinta y edita). */
  const tipActivo: TipCalc | null = R ? (R.edif.active ?? null) : null;
  /* La red de la tipología manda si existe bajo su planta; si la clave no está en
   * `redes` (estados viejos con planta 'A' o nombre de piso), se cae al piso ACTIVO del
   * visor en vez de dejar las tablas de Hidráulica vacías. */
  const usaTip = !!(tipActivo && estado?.redes[tipActivo.g.planta]);
  const planCalculo = usaTip ? tipActivo!.g.planta : planIdActivo;
  const idxCalculo = usaTip ? tipActivo!.g.rep : (idxActivo ?? null);
  const redActiva = planCalculo && estado ? estado.redes[planCalculo] : undefined;
  const grisRed = planCalculo ? gris.estado.redes[planCalculo] : undefined;
  const pisoNombre =
    idxCalculo != null
      ? String(estado?.pisos.rows[idxCalculo]?.nombre ?? 'Piso')
      : planIdActivo
        ? fuentes.find((f) => f.planId === planIdActivo)?.label || 'Piso'
        : '';

  /** Seleccionar piso marca también la tipología activa del cálculo (la que usa Entradas). */
  const elegirPiso = (pid: string) => {
    setPlanActivo(pid);
    const idx = idxPorPlanId.get(pid);
    const tipId = tips && idx !== undefined ? tips.tipOf[idx] : null;
    if (tipId && estadoRef.current && estadoRef.current.pisos.activa !== tipId) {
      editar((e) => ({ ...e, pisos: { ...e.pisos, activa: tipId } }));
    }
  };

  /* Sincronía inversa: si el visor/RCI cambia el PISO activo (p. ej. al cargar otro plano),
     la tipología activa pasa a ser la de ESE piso. Así «Piso 1» y «T2 · Piso 2» no quedan
     descuadrados al abrir el proyecto. */
  useEffect(() => {
    if (!planIdActivo || !tips) return;
    const idx = idxPorPlanId.get(planIdActivo);
    const tipId = idx !== undefined ? tips.tipOf[idx] : null;
    if (tipId && estadoRef.current && estadoRef.current.pisos.activa !== tipId) {
      editar((e) => ({ ...e, pisos: { ...e.pisos, activa: tipId } }));
    }
  }, [planIdActivo, tips, idxPorPlanId, editar]);

  /** Seleccionar TIPOLOGÍA mueve también el «Piso activo» al piso representativo de esa
   *  tipología: los dos desplegables siempre apuntan al mismo piso/red. */
  const seleccionarTipologia = (id: string): void => {
    const g = tips?.groups.find((x) => x.id === id);
    const idx = g ? g.rep : null;
    const fila = idx !== null ? estado?.pisos.rows[idx] : null;
    const pid = String(fila?.planId || g?.planta || '');
    if (pid) setPlanActivo(pid);
    if (estadoRef.current?.pisos.activa !== id) {
      editar((e) => ({ ...e, pisos: { ...e.pisos, activa: id } }));
    }
  };

  /** Reinicia el scroll al cambiar de pestaña y enfoca un campo de la guía tras renderizarlo. */
  const irA = useCallback(
    (destino: TabRci, sub?: string, campo?: string) => {
      setTab(destino);
      const subDestino = sub ?? subs[destino] ?? primeraSub(destino);
      setSubs((prev) => ({ ...prev, [destino]: subDestino }));
      if (!campo) {
        seccionRef.current?.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      window.setTimeout(() => {
        if (!focusRciInput(campo)) seccionRef.current?.scrollTo({ top: 0, behavior: 'instant' });
      }, 60);
    },
    [subs],
  );
  const subActiva = subs[tab] ?? primeraSub(tab);
  const nav = useMemo(() => ({ tab, sub: subActiva, irA }), [tab, subActiva, irA]);

  if (!estado || !tips || !R) {
    // Fallo real de lectura: aviso visible, jamás defaults editables que el autoguardado
    // pudiera pisar sobre el diseño guardado. Ej: corte de red al abrir la pantalla.
    if (errorCarga) {
      return (
        <div
          role="alert"
          style={{ minHeight: 300, padding: 24, color: 'var(--txt2)', fontSize: 13 }}
        >
          No se pudo cargar el diseño guardado ({errorCarga}). Reintente al reabrir la pantalla;
          mientras tanto no se guardará nada.
        </div>
      );
    }
    return (
      <div
        role="status"
        style={{ minHeight: 300, padding: 24, color: 'var(--txt2)', fontSize: 13 }}
      >
        Cargando diseño contra incendio…
      </div>
    );
  }

  /* RciCtx exige `edit`: queda fijo en false — la edición por tabla (useEditarTabla propio)
     reemplazó al botón EDITAR global de la barra; nadie ya lee el flag global. */
  const ctx: RciCtx = {
    estado,
    R,
    tips,
    edit: false,
    editar,
    seleccionarTipologia,
    rectFuego: rectFuego ?? undefined,
  };
  const avisosGris = gris.avisos.map((a) => `${a.piso}: ${a.msg}`);
  const noCumplen = R.count['NO CUMPLE'] || 0;
  /* El selector de piso activo vive donde el contenido depende del piso: desde Hidráulica en
   * adelante (ped. usuario 2026-11-18 — en Tipologías la tabla ya muestra todos los pisos y
   * el desplegable sobra allí; el rectángulo de fuego por piso se elige en su subpestaña).
   * Entradas y Tipologías muestran TODOS los pisos, ahí el desplegable no aplica.
   * Bomba y tanque es del edificio completo (la bomba se selecciona con la demanda que
   * gobierna entre todas las tipologías): el HTML no tiene selector ahí (ped. usuario). */
  const idxTab = TABS_RCI.findIndex((t) => t.id === tab);
  const idxHid = TABS_RCI.findIndex((t) => t.id === 'hidraulica');
  const verPiso = idxTab >= idxHid && tab !== 'bomba';

  /** Conteo por estado para el chip resumen de la barra (clic → Verificaciones/Todas). */
  const conteo: { st: string; n: number }[] = ['CUMPLE', 'NO CUMPLE', 'REVISAR', 'PENDIENTE'].map(
    (st) => ({
      st,
      n: R.count[st] || 0,
    }),
  );

  return (
    <NavRciProvider nav={nav}>
      <div
        className="fu"
        style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minHeight: 0 }}
      >
        {/* Fila superior: las PÁGINAS centradas (mismo patrón que las otras redes); los CHIPS
         *  de verificaciones al MISMO NIVEL a la derecha (ped. usuario 2026-11-17). Ya NO
         *  absolute (2026-11-23): con la banda partida en dos filas quedaban ENCIMA de las
         *  pestañas (captura portátil) — ahora viven en el flujo flex y nunca tapan nada. */}
        {/* Guía de diseño: la PESTAÑA abre el MODAL (ped. usuario: se comporta como modal,
         *  no como página) — la pestaña activa NO cambia. */}
        {aviso && (
          <div role="alert">
            {aviso}{' '}
            <button type="button" onClick={guardar}>
              Reintentar
            </button>
            <a
              download="rci-borrador.json"
              href={
                'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(estado))
              }
            >
              Descargar borrador
            </a>
            <button type="button" onClick={descartar}>
              Descartar borrador y recargar
            </button>
          </div>
        )}
        <RciDesignTopBar
          tab={tab}
          onSelectTab={(t) => {
            if (t === 'guia') {
              setGuiaOpen(true);
              return;
            }
            irA(t);
          }}
          noCumplen={noCumplen}
          conteo={conteo}
          onVerVerificaciones={() => irA('verificaciones', 'todas')}
        />
        {/* Segunda fila (sección piso activo): Guía · pisos · avisos del merge */}
        <RciActiveFloorRow
          verPiso={verPiso}
          fuentes={fuentes}
          planIdActivo={planIdActivo}
          onElegirPiso={elegirPiso}
          avisos={[...avisosGris, ...huerfanos]}
        />
        {/* Contenido de la pestaña activa (cada página maneja sus sub-pestañas verticales). */}
        <RciDesignPanels
          tab={tab}
          ctx={ctx}
          planCalculo={planCalculo}
          tipActivo={tipActivo}
          redActiva={redActiva}
          grisRed={grisRed}
          seccionRef={seccionRef}
        />
      </div>
      {guiaOpen ? (
        <RciGuiaModal ctx={ctx} pisoNombre={pisoNombre} onClose={() => setGuiaOpen(false)} />
      ) : null}
    </NavRciProvider>
  );
}

export default RciDesign;
