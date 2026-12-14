import { expect } from 'vitest';
import PlanoEngineCtor from '../PlanoEngine.ts';
import type PlanoEngine from '../PlanoEngine.ts';
import { firmaGeometria, indiceFrame, terminarFrame } from '../renderers/frameIndex.ts';
import { makeCanvas } from './canvasFixture.ts';
import type { IPlanoEngineCore, PlanoBajante, PlanoRamal } from '../PlanoState.ts';

export interface StubEngineOptions {
  bajantes?: PlanoBajante[];
  activeNet?: string;
  tipoTramo?: string;
  padreTributario?: string | null;
  /** Conteos por red (ramal/tributario); se fusionan sobre san 1/0 + resto en 0. */
  netCounts?: Record<string, { ramal: number; tributario: number }>;
  /** Adjunta `calls` al engine ('alert:<titulo>' y 'modal'), como leía tribSanSplit. */
  captureCalls?: boolean;
  onAlert?: (titulo: string, mensaje?: string) => void;
  /** Conversores identidad y zoom/offsets (cmToCanvasPx/toCvs/toPlane/mm2cvs...). */
  conversores?: boolean;
  snapToExisting?: boolean;
  extra?: Partial<IPlanoEngineCore>;
}

/** Motor stub (campos mínimos que ejercitan los módulos) parametrizado por archivo. Ej: makeStubEngine([r], { tipoTramo: 'tributario', padreTributario: 'T1' }). */
export function makeStubEngine(
  ramales: PlanoRamal[] = [],
  opts: StubEngineOptions = {},
): IPlanoEngineCore {
  const calls: string[] = [];
  const cero = { ramal: 0, tributario: 0 };
  const engine: Partial<IPlanoEngineCore> = {
    ramales,
    bajantes: opts.bajantes ?? [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    selectedGhostId: null,
    _isGhostSel: false,
    _hiddenNets: new Set(),
    activeNet: opts.activeNet ?? 'san',
    tipoTramo: opts.tipoTramo ?? 'ramal',
    padreTributario: opts.padreTributario ?? null,
    tool: 'line',
    activeRamal: null,
    _ramalDefaults: { material: '', diametro: '', pendiente: 0 },
    _netCounts: {
      san: { ramal: 1, tributario: 0 },
      ll: { ...cero },
      af: { ...cero },
      ac: { ...cero },
      gas: { ...cero },
      ...opts.netCounts,
    },
    nivelActual: { label: 'P1', n: 1, npt: 0 } as unknown as IPlanoEngineCore['nivelActual'],
    pxToM: (px) => px,
    cmToPlanePx: (c) => c,
    ...(opts.conversores
      ? {
          cmToCanvasPx: (c: number) => c,
          toCvs: (x: number, y: number) => ({ x, y }),
          toPlane: (x: number, y: number) => ({ x, y }),
          realMmToCanvasPx: (mm: number) => mm,
          mm2cvs: (mm: number) => mm,
          zoom: 1,
          offX: 0,
          offY: 0,
        }
      : {}),
    ...(opts.snapToExisting ? { snapToExisting: (() => null) as never } : {}),
    getBajantesFantasma: () => [],
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _emitDelete: () => {},
    _markDirty: () => {},
    triggerAlert:
      opts.onAlert ?? (opts.captureCalls ? (t: string) => calls.push('alert:' + t) : () => {}),
    triggerAccesorioModal: opts.captureCalls ? () => calls.push('modal') : () => {},
    _renumberRamales: () => {},
    _renumberBajantes: () => {},
    _renumberMontantes: () => {},
    _renumberAreas: () => {},
    _loadedPlanId: null,
    ...opts.extra,
  };
  if (opts.captureCalls) (engine as unknown as { calls: string[] }).calls = calls;
  return engine as IPlanoEngineCore;
}

/** Como makeStubEngine pero devuelve las alertas aparte ({engine, alerts}), igual que leían autoSplitBlockedReturn/extendRamalSharedTribVertex. */
export function makeStubEngineConAlertas(
  ramales: PlanoRamal[] = [],
  opts: StubEngineOptions = {},
): { engine: IPlanoEngineCore; alerts: string[] } {
  const alerts: string[] = [];
  const engine = makeStubEngine(ramales, {
    ...opts,
    onAlert: (t, m) => alerts.push(m || t),
  });
  return { engine, alerts };
}

/** Motor REAL con canvas fixture, zoom 1 y alertas silenciadas (única entrada ejercitada: loadWorkCommand). */
export function makeRealEngine(): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  (eng as unknown as { _onAlertCb: ((t: string, m: string) => void) | null })._onAlertCb = () => {};
  eng.zoom = 1;
  return eng;
}

/** Plantilla de carga rci (Red Contra Incendio) en piso '2': pts y totalL los pone cada caso vía over. */
export function rciRamal(id: string, pts: number[][], over: Record<string, unknown> = {}) {
  return {
    id,
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 22.75,
    label: id,
    ini: '',
    fin: '',
    piso: '2',
    dz: '',
    uc: 0,
    material: 'Acero SCH 40',
    diametro: '1/2"',
    pendiente: 0,
    bloqueado: false,
    ...over,
  };
}

/** Engine mínimo con la geometría que indexa frameIndex (mismo patrón que los tests del módulo). */
export function crearEnginePrueba(): IPlanoEngineCore {
  const ramal: PlanoRamal = {
    id: 'R1',
    net: 'san',
    pts: [
      [0, 0],
      [100, 0],
    ],
    diametro: '2"',
    labelX: 10,
    labelY: 20,
    labelMoved: 0,
  } as unknown as PlanoRamal;
  const bajante: PlanoBajante = { id: 'B1', net: 'san', x: 50, y: 90 } as unknown as PlanoBajante;
  return {
    ramales: [ramal],
    bajantes: [bajante],
    areas: [],
    dims: [],
    nptLevels: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
    _netCounts: {},
    _hiddenNets: new Set<string>(),
    _dirty: false,
    scaleM: 0.5,
    definedScaleM: 0,
    activeNet: 'af',
    activeRamal: null,
    activeArea: null,
    selId: null,
    render: () => {},
    scheduleRender: () => {},
    toPlane: (x: number, y: number) => ({ x, y }),
    pxToM: (px: number) => px * 0.5,
    _emitSelect: () => {},
    _emitStatus: () => {},
    _onDirtyCb: null,
    triggerAlert: () => {},
  } as unknown as IPlanoEngineCore;
}

export const rev = (e: IPlanoEngineCore) =>
  (e as IPlanoEngineCore & { _revFrame?: number })._revFrame ?? -1;

/** Mutación pura de geometría: cambia la firma y DEBE mover la revisión (y reconstruir el índice). */
export function exigirParidad(eng: IPlanoEngineCore, mutacion: () => void): void {
  const firmaAntes = firmaGeometria(eng);
  const revAntes = rev(eng);
  terminarFrame();
  const idxAntes = indiceFrame(eng);
  mutacion();
  terminarFrame();
  const idxDespues = indiceFrame(eng);
  expect(firmaGeometria(eng)).not.toBe(firmaAntes);
  expect(rev(eng)).toBeGreaterThan(revAntes);
  // Y lo que importa de verdad: el índice se reconstruyó (no sirvió el anterior).
  expect(idxDespues).not.toBe(idxAntes);
}

/** Engine (motor) mínimo con ramales/bajantes y nivel P1, para quien solo lee esas listas. Ej: makeEngineMinimo([r], [ban]). */
export function makeEngineMinimo(
  ramales: PlanoRamal[],
  bajantes: PlanoBajante[],
): IPlanoEngineCore {
  return {
    ramales,
    bajantes,
    nivelActual: { label: 'P1', n: 1, npt: 0 },
  } as unknown as IPlanoEngineCore;
}

/** Engine (motor) mínimo con plan cargado para asociación entre pisos (nivel P2). Ej: makeEnginePlanCargado('2'). */
export function makeEnginePlanCargado(loadedPlanId: string): IPlanoEngineCore {
  return {
    _loadedPlanId: loadedPlanId,
    bajantes: [],
    ramales: [],
    crossFloorGhosts: [],
    nivelActual: { label: 'P2', n: 2, npt: 3 },
    scaleM: 0.5,
    updateElementById: () => {},
    render: () => {},
    _markDirty: () => {},
  } as unknown as IPlanoEngineCore;
}

/** Core mínimo para PlanoHistory (historial) con un ramal R1 sin aparato; pasa [] para un core vacío o tu lista para benchmarks. Ej: new PlanoHistory(makeCoreHistorial([])). */
export function makeCoreHistorial(ramales?: PlanoRamal[]): IPlanoEngineCore {
  const ramal = {
    id: 'R1',
    net: 'san',
    pts: [
      [0, 0],
      [100, 0],
    ],
    aparatoFin: '',
  } as unknown as PlanoRamal;
  const core = {
    ramales: ramales ?? [ramal],
    bajantes: [],
    areas: [],
    dims: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
    _netCounts: {},
    activeRamal: null,
    activeArea: null,
    selId: null,
    render: () => {},
    _emitSelect: () => {},
    _onDirtyCb: null,
  };
  return core as unknown as IPlanoEngineCore;
}

/** Motor mínimo para fusión por extremo: trazo entrante activo ya cargado y pxToM que divide píxeles/100. Ej: motorMergeExtremo([r], [[100, 0], [140, 0]]). */
export function motorMergeExtremo(ramales: PlanoRamal[], incoming: number[][]) {
  const eng = {
    ramales,
    bajantes: [],
    activeRamal: { pts: incoming, net: 'san', tipo: 'ramal', padre: null, totalL: 0 },
    _ramalDefaults: { diametro: '' },
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    render: () => {},
    pxToM: (n: number) => n / 100,
  };
  return eng as unknown as IPlanoEngineCore;
}

/** Motor real de canales con la red ll (Lluvias) y recolectora activas y nivel P1. Ej: makeEngineLluvias(). */
export function makeEngineLluvias(): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  eng.activeNetworks = new Set(['ll', 'recolectora']);
  eng.nivelActual = { label: 'P1', n: 1, npt: 0 } as never;
  return eng;
}

/** Motor real con alertas silenciadas y el zoom por defecto del constructor. Ej: makeEngineSinAlertas(). */
export function makeEngineSinAlertas(): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  (eng as unknown as { _onAlertCb: ((t: string, m: string) => void) | null })._onAlertCb = () => {};
  return eng;
}
