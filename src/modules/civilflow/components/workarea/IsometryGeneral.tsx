/** Vista isométrica del edificio: proyecta los ramales/bajantes de TODAS las redes y pisos a un lienzo isométrico (cada piso a la altura de su nivel), con navegación, sidebar de redes y exportación PDF/PNG.
 * Ej: activar solo san (Sanitaria) apila los bajantes sanitarios de todos los pisos para ver el edificio completo de un vistazo. */
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { NETS } from '../../lib/PlanoEngine/PlanoState.ts';
import { ISO_COLLAPSED_KEY } from '../../constants/storage-keys.ts';
import { prefetchAllTrazos } from '../../utils/prefetchStrokes.ts';
import { readDrawingAll, loadPlanImage } from './isometry/geometry';
import { buildTramoTree } from './isometry/tramoTree.ts';
import { buildIsometryDataMaps } from './isometry/isometryDataMaps.ts';
import { getIsoCoords as isoCoordsPuro, getZPix, computeFitView } from './isometry/viewFit.ts';
import { useIsometryVisibility } from './isometry/useIsometryVisibility.ts';
import { useIsometriaRender } from './isometry/useIsometryRender.ts';
import { useIsometriaInteraction } from './isometry/useIsometryInteraction.ts';
import { exportPdf, exportPng } from './isometry/export.ts';
import IsometriaToolbar from './IsometryToolbar.tsx';
import IsometriaSidebar from './IsometrySidebar.tsx';
import { devError } from '../../../../utils/devError.ts';
import type { useWorkAreaState } from '../useWorkAreaState.ts';

export type IsometryProjectState = Pick<
  ReturnType<typeof useWorkAreaState>,
  'plans' | 'pisos' | 'profs' | 'proy' | 'redes'
>;

interface IsometriaGeneralProps {
  state: IsometryProjectState;
}

function IsometriaGeneral({ state }: IsometriaGeneralProps) {
  const { plans, pisos, profs, proy, redes } = state;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Visibilidad de redes/pisos (isometry/useIsometryVisibility.ts): redes activas del
  // proyecto con fallback a caché, y pisos visibles (null = todos). Solo sesión (visual).
  const { activeNets, toggleNet, sortedNets, pisosVisibles, setPisosVisibles } =
    useIsometryVisibility({ redes, plans });

  const [rotX, setRotX] = useState(-45);
  const [rotZ, setRotZ] = useState(45);
  const [scaleZ, setScaleZ] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [offX, setOffX] = useState(0);
  const [offY, setOffY] = useState(0);
  const [selTramo, setSelTramo] = useState<string | null>(null);
  const [mostrarTramos, setMostrarTramos] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 500 });
  const planImagesRef = useRef<Map<number, { img: HTMLCanvasElement; w: number; h: number }>>(
    new Map(),
  );
  const [renderTick, setRenderTick] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setSize({ w: Math.floor(width), h: Math.floor(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // readDrawingAll solo lee la caché LOCAL de cada piso (civilflow_trazos_<planId>) — esa caché
  // solo se llena cuando el piso se abrió de verdad en el visor 2D durante esta sesión, o cuando
  // associateBajanteAcrossFloors.ts escribe directamente sobre el piso destino. Un piso que no se
  // abrió en esta sesión (navegador recién iniciado, o el usuario entró directo a Isometría) no
  // tiene caché local alguna, así que sus ramales/bajantes/crossFloorGhosts faltan aquí en
  // silencio — por eso una bajante que cruza pisos puede verse rota/desalineada o no dibujarse
  // nada: los datos de uno de sus extremos (normalmente el ghost o la bajante destino real)
  // aún no están cargados. Prefetch desde Supabase para todo piso sin caché local y luego
  // subir trazosPrefetchTick para que el memo de abajo se re-ejecute.
  const [trazosPrefetchTick, setTrazosPrefetchTick] = useState(0);
  // Pantalla de carga (orig. usuario, como en dibujo de redes): visible hasta que los planos
  // confirmados terminaron de rasterizarse.
  const [isoLoading, setIsoLoading] = useState(true);
  useEffect(() => {
    if (!plans || plans.length === 0) return;
    let cancelled = false;
    prefetchAllTrazos(plans)
      .then(() => {
        if (!cancelled) setTrazosPrefetchTick((t) => t + 1);
      })
      .catch((e) => devError('[ISO] prefetch de trazos:', e));
    return () => {
      cancelled = true;
    };
  }, [plans]);

  const result = useMemo(
    () => readDrawingAll(plans || [], sortedNets),
    // trazosPrefetchTick no se lee dentro del callback — es solo una señal de que el efecto de
    // prefetch de arriba acaba de escribir datos frescos en localStorage, que readDrawingAll lee
    // de forma síncrona; sin él en las dependencias este memo nunca se re-ejecutaría al
    // resolverse el fetch asíncrono.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plans, sortedNets, trazosPrefetchTick],
  );
  // Armaje puro de datos (isometry/isometryDataMaps.ts): niveles (nptMap), profundidades
  // por red (profByNet, con vent←san) y los mapas de la lectura (dataByNet y escalas). El
  // lienzo, la cámara y los gestos siguen siendo de este componente; la conversión de
  // coordenadas vive en isometry/viewFit.ts y aquí solo se envuelve con las entradas vivas.
  // Cada mapa va en su
  // propio memo con las dependencias que de verdad lee al construirse (la lectura solo
  // `result`, los niveles solo `pisos`, las profundidades solo `profs`): filtrar redes
  // cambia `result` sin reconstruir nptMap/profByNet ni romper su identidad aguas abajo.
  const {
    dataByNet,
    scaleMap: readScaleMap,
    origenMap: readOrigenMap,
  } = useMemo(() => buildIsometryDataMaps({ result }), [result]);
  const nptMap = useMemo(() => buildIsometryDataMaps({ pisos }).nptMap, [pisos]);
  const profByNet = useMemo(() => buildIsometryDataMaps({ profs }).profByNet, [profs]);

  const [collapsedNets, setCollapsedNets] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(ISO_COLLAPSED_KEY) || '[]'));
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    localStorage.setItem(ISO_COLLAPSED_KEY, JSON.stringify([...collapsedNets]));
  }, [collapsedNets]);
  const toggleCollapsedNet = useCallback((netId: string) => {
    setCollapsedNets((prev) => {
      const next = new Set(prev);
      if (next.has(netId)) next.delete(netId);
      else next.add(netId);
      return next;
    });
  }, []);

  // Pisos colapsables por red (orig. usuario): misma mecánica que collapsedNets, clave
  // `${netId}:${nivel}`. Solo sesión (visual), sin persistencia.
  const [collapsedNiveles, setCollapsedNiveles] = useState<Set<string>>(new Set());
  const toggleCollapsedNivel = useCallback((key: string) => {
    setCollapsedNiveles((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const tramoTree = useMemo(
    () => buildTramoTree(NETS, dataByNet, activeNets),
    [dataByNet, activeNets],
  );

  const populatedNets = useMemo(() => {
    const netsWithData: string[] = [];
    for (const n of NETS) {
      const nId = typeof n.id === 'string' ? n.id : n.id || '';
      const d = readDrawingAll(plans || [], [nId]);
      const nd = d.dataByNet[nId];
      if (nd && (nd.ramales.length > 0 || nd.bajantes.length > 0)) netsWithData.push(n.id);
    }
    return netsWithData;
    // trazosPrefetchTick: misma lógica que el memo `result` de arriba — fuerza una re-ejecución
    // cuando el efecto de prefetch termina de cachear pisos que aún no tenían datos de trazos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, trazosPrefetchTick]);

  const confirmedPlanos = useMemo(
    () => (plans || []).filter((p) => p.status === 'confirmed' && p.nivel != null),
    [plans],
  );

  // Conversión a iso (isometry/viewFit.ts, pura): aquí solo se le pasan las entradas vivas;
  // planImagesRef se lee en cada llamada, como antes, y getZPix se usa tal cual viene importado.
  const getIsoCoords = useCallback(
    (px: number, py: number, nivel: number) =>
      isoCoordsPuro(px, py, nivel, {
        confirmedPlanos,
        readScaleMap,
        readOrigenMap,
        planImages: planImagesRef.current,
      }),
    [confirmedPlanos, readScaleMap, readOrigenMap],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const newImages = new Map<number, { img: HTMLCanvasElement; w: number; h: number }>();
      try {
        for (const plan of confirmedPlanos) {
          if (cancelled) break;
          const existing = planImagesRef.current.get(plan.id);
          if (existing) {
            newImages.set(plan.id, existing);
            continue;
          }
          const result = await loadPlanImage(plan);
          if (result && !cancelled) {
            newImages.set(plan.id, result);
          }
        }
      } catch (e) {
        devError('[ISO] rasterización de planos:', e);
      } finally {
        // El overlay NUNCA debe quedar en spinner: un plan que lanza al rasterizar libera
        // la pantalla igual (con los planos que sí llegaron).
        if (!cancelled) {
          planImagesRef.current = newImages;
          setRenderTick((n) => n + 1);
          setIsoLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [confirmedPlanos]);

  /** Encuadra lo visible aplicando UNA vez la cámara de computeFitView (isometry/viewFit.ts); sin puntos no mueve nada y devuelve false.
   * Ej: proyecto sin trazos visibles -> fitView() = false y la cámara queda como estaba. */
  const fitView = useCallback(() => {
    const fit = computeFitView({
      dataByNet,
      activeNets,
      profByNet,
      nptMap,
      pisosVisibles,
      confirmedPlanos,
      coords: {
        confirmedPlanos,
        readScaleMap,
        readOrigenMap,
        planImages: planImagesRef.current,
      },
      rotZ,
      rotX,
      scaleZ,
      zoom,
      offX,
      offY,
      size,
    });
    if (!fit) return false;
    setZoom(fit.zoom);
    setOffX(fit.offX);
    setOffY(fit.offY);
    return true;
  }, [
    dataByNet,
    activeNets,
    profByNet,
    nptMap,
    rotZ,
    rotX,
    scaleZ,
    zoom,
    offX,
    offY,
    size,
    confirmedPlanos,
    pisosVisibles,
    readScaleMap,
    readOrigenMap,
  ]);

  const totals = useMemo(() => {
    let ramales = 0,
      bajantes = 0,
      len = 0;
    for (const nd of Object.values(dataByNet)) {
      for (const r of nd.ramales) {
        ramales++;
        len += r.totalL || 0;
      }
      bajantes += nd.bajantes.filter((b) => !b._isCrossFloorGhost).length;
    }
    return { ramales, bajantes, len: len.toFixed(1) };
  }, [dataByNet]);

  const { cursorStyle, pointerHandlers } = useIsometriaInteraction({
    canvasRef,
    rotX,
    setRotX,
    rotZ,
    setRotZ,
    offX,
    setOffX,
    offY,
    setOffY,
    zoom,
    setZoom,
    setSelTramo,
  });

  useIsometriaRender({
    canvasRef,
    planImagesRef,
    dataByNet,
    activeNets,
    profByNet,
    nptMap,
    pisos,
    rotZ,
    rotX,
    scaleZ,
    zoom,
    offX,
    offY,
    size,
    selTramo,
    confirmedPlanos,
    renderTick,
    getIsoCoords,
    getZPix,
    pisosVisibles,
  });

  useEffect(() => {
    if (!showExportMenu) return;
    const handler = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node))
        setShowExportMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showExportMenu]);

  const handleExportPdf = useCallback(
    () =>
      exportPdf({
        canvasRef,
        size,
        activeNets,
        nets: NETS,
        proyNombre: proy?.nombre,
        rotX,
        rotZ,
        scaleZ,
        zoom,
        totals,
      }),
    [size, activeNets, proy, rotX, rotZ, scaleZ, zoom, totals],
  );

  const handleExportPng = useCallback(
    () => exportPng({ canvasRef, size, proyNombre: proy?.nombre }),
    [size, proy],
  );

  const hasAnyData = useMemo(() => {
    for (const nd of Object.values(dataByNet)) {
      if (nd.ramales.length > 0 || nd.bajantes.some((b) => !b._isCrossFloorGhost)) return true;
    }
    return false;
  }, [dataByNet]);

  const fittedRef = useRef(false);
  useEffect(() => {
    if (!fittedRef.current && (hasAnyData || planImagesRef.current.size > 0)) {
      if (confirmedPlanos.length > 0 && planImagesRef.current.size === 0) return;
      const t = setTimeout(() => {
        if (fitView()) {
          fittedRef.current = true;
        }
      }, 100);
      return () => clearTimeout(t);
    }
  }, [dataByNet, hasAnyData, confirmedPlanos.length, renderTick, fitView]);

  return (
    <div
      className="fu"
      style={{ display: 'flex', flexDirection: 'column', gap: 0, flex: 1, minHeight: 0 }}
    >
      {/* Toolbar */}
      <IsometriaToolbar
        // Solo redes con trazos (orig. usuario): sin fallback a NETS — la primera entrada
        // mostraba TODAS mientras el prefetch llenaba populatedNets.
        nets={populatedNets.map((nid) => NETS.find((x) => x.id === nid)!).filter(Boolean)}
        activeNets={activeNets}
        toggleNet={toggleNet}
        pisosVisibles={pisosVisibles}
        setPisosVisibles={setPisosVisibles}
        // TODOS los pisos del proyecto (orig. usuario), de arriba a abajo — no solo los que
        // tienen contenido dibujado.
        pisosIso={(pisos || [])
          .toSorted((a, b) => b.n - a.n)
          .map((p) => ({
            nivel: p.n,
            label: p.n < 0 ? `S${Math.abs(p.n)}` : p.n === 99 ? 'C' : `P${p.n}`,
          }))}
        rotX={rotX}
        setRotX={setRotX}
        rotZ={rotZ}
        setRotZ={setRotZ}
        scaleZ={scaleZ}
        setScaleZ={setScaleZ}
        zoom={zoom}
        setZoom={setZoom}
        showExportMenu={showExportMenu}
        setShowExportMenu={setShowExportMenu}
        exportRef={exportRef}
        exportPdf={handleExportPdf}
        exportPng={handleExportPng}
      />

      {/* Área principal */}
      <div className="fu iso-network-layout" data-tramos={mostrarTramos}>
        {/* Sidebar de tramos — agrupados por red y luego por piso */}
        <IsometriaSidebar
          tramoTree={tramoTree}
          collapsedNets={collapsedNets}
          toggleCollapsedNet={toggleCollapsedNet}
          collapsedNiveles={collapsedNiveles}
          toggleCollapsedNivel={toggleCollapsedNivel}
          selTramo={selTramo}
          setSelTramo={setSelTramo}
          totals={totals}
        />

        {/* Lienzo 3D (ancla del tour: solo el visor, no los paneles laterales) */}
        <div ref={containerRef} data-tour="iso-canvas" className="iso-network-stage">
          <canvas
            ref={canvasRef}
            className="iso-gesture-canvas"
            style={{ cursor: cursorStyle }}
            {...pointerHandlers}
            onContextMenu={(e) => e.preventDefault()}
          />
          {/* Sin planos confirmados no hay nada que dibujar: aviso en lugar del lienzo
           *  vacío (ped. usuario 2026-11-26). El canvas queda debajo (transparente). */}
          {confirmedPlanos.length === 0 && (
            <div
              role="status"
              className="iso-loading-overlay"
              style={{ background: 'rgba(10, 14, 20, 0.82)' }}
            >
              <div style={{ fontSize: 40 }}>🗂️</div>
              <div className="iso-loading-title">No hay planos para dibujar en isometría</div>
              <div className="iso-loading-sub">
                Confirma planos en la pestaña «Planos» para ver las redes en 3D.
              </div>
            </div>
          )}
          <div className="iso-quick-controls">
            <button
              type="button"
              aria-expanded={mostrarTramos}
              onClick={() => setMostrarTramos((v) => !v)}
            >
              Tramos
            </button>
            <button
              type="button"
              aria-label="Alejar"
              onClick={() => setZoom((z) => Math.max(0.05, z / 1.25))}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Acercar"
              onClick={() => setZoom((z) => Math.min(2, z * 1.25))}
            >
              +
            </button>
            <button type="button" onClick={fitView}>
              Encuadrar
            </button>
          </div>
          <p className="iso-touch-hint">
            Toca un tramo · Arrastra para girar · Dos dedos para mover o ampliar
          </p>
          {isoLoading && (
            <div className="iso-loading-overlay">
              <div className="iso-loading-spinner" />
              <div className="iso-loading-title">Cargando planos y redes...</div>
              <div className="iso-loading-sub">Preparando isometría</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export { IsometriaGeneral };
