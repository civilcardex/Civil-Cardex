import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { supabase } from '../src/lib/supabase.ts';
import type { Database } from '../src/lib/database.types.ts';
import PlanoEngine from '../src/modules/civilflow/lib/PlanoEngine/PlanoEngine.ts';
import type { ElementItem } from '../src/modules/civilflow/lib/PlanoEngine/PlanoState.ts';
import PdfViewerDrawnElements from '../src/modules/civilflow/components/pdfViewer/PdfViewerDrawnElements.tsx';
import {
  ViewerDrawingActions,
  ViewerPlanSteps,
} from '../src/modules/civilflow/components/pdfViewer/ViewerDrawingActions.tsx';
import { ViewerMobileChrome } from '../src/modules/civilflow/components/pdfViewer/ViewerMobileChrome.tsx';
import { useViewerResponsive } from '../src/modules/civilflow/components/pdfViewer/useViewerResponsive.ts';
import { RciRamalesTable } from '../src/modules/civilflow/components/rci/RCIRamalesTable.tsx';
import RciInputs from '../src/modules/civilflow/components/rci/RCIInputs.tsx';
import { RciTipologias } from '../src/modules/civilflow/components/rci/RCITypologies.tsx';
import { NavRciProvider, type NavRci } from '../src/modules/civilflow/components/rci/RCIUI.tsx';
import { focusRciInput } from '../src/modules/civilflow/components/rci/RCIInputTableScroll.tsx';
import { clasificar, compute } from '../src/modules/civilflow/lib/rci/index.ts';
import { ejemploVerificacion } from '../src/modules/civilflow/lib/rci/example.ts';
import { RUTA_DE } from '../src/modules/civilflow/utils/rci/RCIRowsModelExtras.ts';
import WorkAreaCivilManager from '../src/modules/civilmanager/WorkAreaCivilManager.tsx';
import { TOURS } from '../src/components/tour/tourSteps.ts';
import { CivilFlowSetupFixture, stubCivilFlowSetup } from './civilFlowSetupFixture.tsx';
import CatalogMasterPage from '../src/modules/civilflow/pages/CatalogMasterPage.tsx';
import '../src/styles/controls.css';
import '../src/styles/tables.css';

/** Multi-fixture de tablet.html: la escena se elige por query/ruta al montar — dibujo por
 *  defecto (motor real sobre lienzo de 500×250 px), contra incendio `?rci-drawing=tee|dmr`,
 *  `?rci-entradas`/`?rci-zonas`, `?catalogo-friccion`, `?cf-setup=1` y la ruta CivilManager
 *  con RPC (llamadas a procedimientos remotos) de mentira en sessionStorage. Ej: `?rci-zonas`
 *  persiste su estado entre recargas vía `tablet-rci-zonas`. */

// RPC simulados tipados contra el contrato generado de la BD (src/lib/database.types.ts):
// un nombre mal escrito no compila y cada rama trabaja con sus Args reales.
type RpcNombre = 'cm_get_data' | 'cm_save_project_state' | 'cm_patch_state';
type RpcArgs<N extends RpcNombre> = Database['public']['Functions'][N]['Args'];

/** Entradas contra incendio (rci: Red Contra Incendio) reales sobre el ejemplo de
 *  verificación; `?rci-zonas` cambia a tipologías y persiste en sessionStorage. */
function RciInputsFixture() {
  const zonas = new URLSearchParams(location.search).has('rci-zonas');
  const [estado, editar] = useState(() => {
    const saved = zonas ? sessionStorage.getItem('tablet-rci-zonas') : null;
    if (saved) return JSON.parse(saved) as ReturnType<typeof ejemploVerificacion>;
    const e = ejemploVerificacion();
    if (zonas) {
      const p = e.pisos.rows[0];
      e.pisos.rows = [
        { ...p, nombre: 'Piso de prueba 1', planId: 'piso-1', htecho: 4, pisoTipo: '' },
        {
          ...p,
          nombre: 'Piso de prueba 2',
          planId: 'piso-2',
          htecho: 5,
          npt: 4,
          pisoTipo: 'A',
          almacen: '',
        },
        {
          ...p,
          nombre: 'Piso de prueba 3',
          planId: 'piso-3',
          htecho: 5,
          npt: 8,
          pisoTipo: 'A',
          almacen: '',
        },
      ];
      e.pisos.tipoRep = { A: 'Piso de prueba 2' };
    }
    return e;
  });
  useEffect(() => {
    if (zonas) sessionStorage.setItem('tablet-rci-zonas', JSON.stringify(estado));
  }, [zonas, estado]);
  const [sub, setSub] = useState<string | null>(null);
  const irA: NavRci['irA'] = (_tab, next, field) => {
    setSub(next ?? null);
    if (field) window.setTimeout(() => focusRciInput(field), 60);
  };
  const tips = clasificar(estado);
  return (
    <main>
      {zonas && (
        <button
          type="button"
          onClick={() =>
            editar((e) => ({
              ...e,
              pisos: { ...e.pisos, rows: e.pisos.rows.filter((p) => p.planId !== 'piso-1') },
            }))
          }
        >
          Simular eliminación del piso 1
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          const route = RUTA_DE(['entradas', 'mont.dn']);
          irA('entradas', route.sub, route.campo);
        }}
      >
        Ir al dato
      </button>
      <NavRciProvider nav={{ tab: 'tipologias', sub, irA }}>
        {zonas ? (
          <RciTipologias ctx={{ estado, tips, R: compute(estado, tips), edit: false, editar }} />
        ) : (
          <RciInputs ctx={{ estado, tips, R: compute(estado, tips), edit: false, editar }} />
        )}
      </NavRciProvider>
    </main>
  );
}

/** Lienzo de dibujo real (PlanoEngine) cuyos contadores el spec lee por data-testid y
 *  `data-topology`/`data-gesture` en el canvas. */
function FlowFixture() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const eng = useRef<PlanoEngine>(null);
  const [line, setLine] = useState(false);
  const [count, setCount] = useState(0);
  const [points, setPoints] = useState(0);
  const [selected, setSelected] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [elements, setElements] = useState<ElementItem[]>([]);
  const [options, setOptions] = useState(false);
  const [index, setIndex] = useState(0);
  const [alerta, setAlerta] = useState('');
  const { isMobile, isNarrow } = useViewerResponsive();
  // El contrato real del visor: «tablet» = puntero grueso. Terminar es solo
  // de escritorio; en táctil se cierra con doble toque y Cancelar sigue disponible.
  const esTactil = matchMedia('(any-pointer: coarse)').matches;
  useEffect(() => {
    const engine = new PlanoEngine(wrap.current!, null, canvas.current!);
    engine.pageW = 500;
    engine.pageH = 250;
    engine._loadedPlanId = 'fixture';
    engine.snapMode = false;
    engine.gridMode = false;
    engine.resizeCanvas(500, 250);
    const modo = new URLSearchParams(location.search).get('rci-drawing');
    if (modo) {
      engine.activeNet = 'rci';
      engine.scaleM = 0.5;
      engine.onAlert((titulo, mensaje) => setAlerta(`${titulo}: ${mensaje}`));
      if (modo === 'dmr') {
        engine.dmuroRci = 1.7;
        engine.guideLines.push({
          id: 'muro-l',
          net: 'rci',
          esMuro: true,
          pts: [
            [10, 200],
            [460, 200],
            [460, 35],
          ],
        });
      }
    }
    engine.onDirty(() => {
      setCount(engine.ramales.length);
      setPoints(engine.ramales.at(-1)?.pts.length ?? 0);
      setElements(engine.getElementsByNet(engine.activeNet));
      canvas.current!.dataset.topology = JSON.stringify(engine.ramales.map((r) => r.pts));
    });
    engine.onSelect(() => {
      const element = engine.getSelected();
      setSelected(!!element);
      setSelectedId(element?.id);
    });
    eng.current = engine;
    const drawing = canvas.current!;
    const snapshot = () => {
      drawing.dataset.gesture = JSON.stringify({
        zoom: engine.zoom,
        dx: engine.offX,
        dy: engine.offY,
        points: engine.ramales[0]?.pts,
      });
    };
    drawing.addEventListener('touchmove', snapshot);
    drawing.addEventListener('touchend', snapshot);
    drawing.addEventListener('touchcancel', snapshot);
    return () => {
      drawing.removeEventListener('touchmove', snapshot);
      drawing.removeEventListener('touchend', snapshot);
      drawing.removeEventListener('touchcancel', snapshot);
      engine.destroy();
    };
  }, []);
  return (
    <>
      <div aria-label="Plano activo">Plano {index + 1}</div>
      <ViewerPlanSteps index={index} count={2} onSelect={setIndex} />
      {!isMobile && (
        <>
          <button
            type="button"
            onClick={() => {
              eng.current?.setTool('line');
              setLine(true);
            }}
          >
            Dibujar ramal
          </button>
          <button
            type="button"
            onClick={() => {
              eng.current?.setTool('sel');
              setLine(false);
            }}
          >
            Seleccionar
          </button>
          <button
            type="button"
            onClick={() => {
              eng.current?.setTool('pan');
              setLine(false);
            }}
          >
            Panear
          </button>
        </>
      )}
      <div ref={wrap} style={{ width: 500, height: 250, position: 'relative' }}>
        <canvas ref={canvas} aria-label="Lienzo de prueba" style={{ touchAction: 'none' }} />
        {!isMobile && (
          <ViewerDrawingActions
            engineRef={eng}
            drawing={line}
            disabled={false}
            tablet={esTactil}
            onSave={() => {}}
            onUndo={() => {}}
            onOptions={selected ? () => setOptions(true) : undefined}
          />
        )}
        <ViewerMobileChrome
          isMobile={isMobile}
          isNarrow={isNarrow || matchMedia('(any-pointer: coarse)').matches}
          currentFile={null}
          onFit={() => {}}
          onZoomStep={(factor) => eng.current?.zoomStep(factor)}
        />
      </div>
      <p data-testid="ramales">{count}</p>
      <p data-testid="puntos">{points}</p>
      {alerta && <p role="alert">{alerta}</p>}
      {!isMobile && (
        <PdfViewerDrawnElements
          drawnElements={elements}
          activeNet="af"
          selectedId={selectedId}
          engineRef={eng}
          onEdit={() => setOptions(true)}
        />
      )}
      {options && (
        <>
          <p>Opciones del ramal seleccionado</p>
          <button
            type="button"
            onClick={() => {
              const engine = eng.current;
              const selected = engine?.getSelected();
              if (selected) engine?.updateElementById(selected.id, { bloqueado: false });
            }}
          >
            Desbloquear movimiento
          </button>
        </>
      )}
      <div style={{ minWidth: 0, maxWidth: '100%' }}>
        <RciRamalesTable
          rams={[]}
          rd={null}
          editRam={false}
          setRamal={() => () => {}}
          zRamTxt="5"
          okN={false}
          roc={{ Nreq: 4, Nramal: 4, Llargo: 14.17 }}
        />
      </div>
    </>
  );
}

const id = '11111111-1111-4111-8111-111111111111';
const fixture = {
  proyectos: [{ id, updated_at: '2026-01-01T00:00:00Z' }],
  proveedores: [{ id: 'prov', nombre: 'Proveedor de prueba' }],
  equipos: [
    {
      id: 'eq',
      codigo: 'EQ-001',
      nombre: 'Mezcladora',
      tipo: 'Equipo menor',
      unidad: 'hr',
      costo_hora: 3000,
    },
  ],
};
const isManager = location.pathname.startsWith('/civilmanagerareatrabajo/');
const cfSetup = new URLSearchParams(location.search).has('cf-setup');
if (cfSetup) await stubCivilFlowSetup();
if (isManager) {
  localStorage.setItem('cm_proyecto_activo_id', id);
  for (const tour of Object.keys(TOURS).filter((key) => key.startsWith('cm:'))) {
    localStorage.setItem(`cardex_tour_${tour.replaceAll(':', '_')}`, '1');
  }
  // Rest calls here are local fixtures. The route does not use real user accounts.
  Object.defineProperty(supabase.auth, 'getSession', {
    value: async () => ({ data: { session: { user: { id } } } }),
  });
  Object.defineProperty(supabase, 'rpc', {
    value: async (name: RpcNombre, args: RpcArgs<RpcNombre>) => {
      const saved = sessionStorage.getItem('tablet-cm');
      const snapshot: typeof fixture & { config?: Record<string, unknown> } = saved
        ? JSON.parse(saved)
        : fixture;
      if (name === 'cm_get_data') {
        return { data: snapshot, error: null };
      }
      /** Persiste el estado visible con la marca de versión del proyecto (updated_at). */
      const persistir = (estado: Record<string, unknown>): void => {
        sessionStorage.setItem(
          'tablet-cm',
          JSON.stringify({
            ...estado,
            proyectos: snapshot.proyectos.map((proyecto) =>
              proyecto.id === id ? { ...proyecto, updated_at: new Date().toISOString() } : proyecto,
            ),
          }),
        );
      };
      if (name === 'cm_patch_state') {
        // Parche por registro (el camino nuevo del guardado): p_state lleva los singletons y
        // p_patch los upserts/deleteIds por colección; se aplican sobre el snapshot como el
        // servidor para que la siguiente lectura devuelva lo editado.
        const { p_state, p_patch } = args as RpcArgs<'cm_patch_state'>;
        const estado: Record<string, unknown> = { ...snapshot };
        for (const [clave, p] of Object.entries(
          (p_patch ?? {}) as Record<
            string,
            { upserts?: Record<string, unknown>[]; deleteIds?: string[] }
          >,
        )) {
          const borrados = new Set((p.deleteIds ?? []).map(String));
          const lista = [...((estado[clave] as { id?: unknown }[]) ?? [])].filter(
            (r) => !borrados.has(String(r.id)),
          );
          for (const fila of p.upserts ?? []) {
            const i = lista.findIndex((r) => String(r.id) === String(fila.id));
            if (i >= 0) lista[i] = { ...lista[i], ...fila };
            else lista.push(fila);
          }
          estado[clave] = lista;
        }
        const { factoresPrestaciones, config, config_listas, categorias_apu, ...sueltos } =
          (p_state ?? {}) as Record<string, unknown>;
        Object.assign(estado, sueltos);
        estado.config = {
          ...(estado.config as Record<string, unknown> | undefined),
          ...(config === undefined ? {} : { config }),
          ...(config_listas === undefined ? {} : { config_listas }),
          ...(categorias_apu === undefined ? {} : { categorias_apu }),
        };
        if (factoresPrestaciones !== undefined) estado.factores = factoresPrestaciones;
        persistir(estado);
        return { data: null, error: null };
      }
      // Cast puntual: TS no correlaciona args con name dentro de la unión (y el
      // contrato tipa p_state como unknown); el cast ata la rama al Args del RPC.
      const saveArgs = args as RpcArgs<'cm_save_project_state'>;
      if (name !== 'cm_save_project_state' || !saveArgs.p_state) {
        throw new Error(`RPC inesperado o sin datos en fixture: ${name}`);
      }
      const { factoresPrestaciones, config, config_listas, categorias_apu, ...colecciones } =
        saveArgs.p_state as Record<string, unknown>;
      persistir({
        ...snapshot,
        ...colecciones,
        ...(factoresPrestaciones === undefined ? {} : { factores: factoresPrestaciones }),
        config: {
          ...snapshot.config,
          ...(config === undefined ? {} : { config }),
          ...(config_listas === undefined ? {} : { config_listas }),
          ...(categorias_apu === undefined ? {} : { categorias_apu }),
        },
      });
      return { data: null, error: null };
    },
  });
}

createRoot(document.getElementById('root')!).render(
  isManager ? (
    <BrowserRouter>
      <Routes>
        <Route
          path="/civilmanagerareatrabajo/*"
          element={
            <div style={{ height: '100dvh' }}>
              <WorkAreaCivilManager />
            </div>
          }
        />
      </Routes>
    </BrowserRouter>
  ) : cfSetup ? (
    <CivilFlowSetupFixture />
  ) : new URLSearchParams(location.search).has('catalogo-friccion') ? (
    <BrowserRouter>
      <CatalogMasterPage />
    </BrowserRouter>
  ) : new URLSearchParams(location.search).has('rci-entradas') ? (
    <RciInputsFixture />
  ) : (
    <FlowFixture />
  ),
);
