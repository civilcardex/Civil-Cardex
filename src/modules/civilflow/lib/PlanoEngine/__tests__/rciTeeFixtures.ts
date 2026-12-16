// Preparación de motor para las suites de tee RCI (Red Contra Incendio): cada llamada
// crea motor, ramales y pts nuevos — nunca comparte objetos mutables entre escenarios.

import { mkRamal } from './ramalFixtures.ts';
import { finishRamal } from '../PlanoEngineDrawing.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { resolverTeeRciPendiente } from '../rciTeeDecision.ts';

/** Motor fresco por escenario, con el resolver REAL de la tee RCI (Red Contra Incendio) cableado. Ej: makeEngine([mkRamal('RRCI1', 'rci', [[0, 0], [10, 0]])]) */
export function makeEngine(ramales: PlanoRamal[], net = 'rci'): IPlanoEngineCore {
  const engine = {
    ramales,
    bajantes: [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    selectedGhostId: null,
    _isGhostSel: false,
    _hiddenNets: new Set(),
    _netCounts: { [net]: { ramal: 5, tributario: 0 } },
    activeNet: net,
    tipoTramo: 'ramal',
    padreTributario: null,
    tool: 'line',
    activeRamal: null,
    snapMode: true,
    zoom: 1,
    _ramalDefaults: { material: '', diametro: '', pendiente: 0 },
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    _teeRciPendiente: null,
    pxToM: (px: number) => px,
    getBajantesFantasma: () => [],
    toPlane: (x: number, y: number) => ({ x, y }),
    toCvs: (x: number, y: number) => ({ x, y }),
    mm2cvs: (mm: number) => mm,
    snapToExisting: () => null,
    snapAngle: (_x: number, _y: number, px: number, py: number) => ({ x: px, y: py }),
    _snapToSegment: () => null,
    _ventFirstSegDir: null,
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    triggerTeeDecision: () => {},
    _renumberRamales: () => {},
    _renumberBajantes: () => {},
    _renumberMontantes: () => {},
    _renumberAreas: () => {},
    _emitDelete: () => {},
  } as unknown as IPlanoEngineCore;
  // El resolver REAL (el mismo que la clase PlanoEngine delega en rciTeeDecision.ts).
  (engine as unknown as { resolverTeeRci: (i: number) => void }).resolverTeeRci = (i: number) =>
    resolverTeeRciPendiente(engine, i);
  return engine;
}

/** Cierra un trazo con finishRamal: la decisión de la tee RCI (Red Contra Incendio) solo puede aparecer al terminar el trazo, nunca al primer clic. Ej: terminarTrazo(eng, [[0, 0], [220, 0]]) */
export function terminarTrazo(engine: IPlanoEngineCore, pts: number[][], piso = '1'): void {
  engine.activeRamal = {
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    piso,
    pts,
  } as never;
  finishRamal(engine);
}

/** Dos ramales colineales que se tocan en [100,0] + un tronco que pasa por ahí: el punto
 *  toca 3 trazos y hay 2 emparejamientos posibles (caso X). */
export function engineCruz(): {
  engine: IPlanoEngineCore;
  alerts: string[];
  decisiones: { punto: number[]; opciones: string[] }[];
} {
  const engine = makeEngine([
    mkRamal(
      'RRCI1',
      'rci',
      [
        [100, -50],
        [100, 0],
      ],
      { piso: '1' },
    ),
    mkRamal(
      'RRCI3',
      'rci',
      [
        [100, 0],
        [100, 50],
      ],
      { piso: '1' },
    ),
  ]);
  const alerts: string[] = [];
  (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (t, m) =>
    alerts.push(`${t}: ${m}`);
  const decisiones: { punto: number[]; opciones: string[] }[] = [];
  (
    engine as unknown as {
      triggerTeeDecision: (d: { punto: number[]; opciones: string[] }) => void;
    }
  ).triggerTeeDecision = (d) => decisiones.push(d);
  return { engine, alerts, decisiones };
}

/** Dos ramas verticales colineales contra DOS troncos horizontales distintos: ya no es una tee
 *  completa inequívoca (un solo tronco), así que el diálogo sigue siendo necesario. */
export function engineCruzVariosTroncos() {
  const engine = makeEngine([
    mkRamal(
      'RRCI1',
      'rci',
      [
        [100, -50],
        [100, 0],
      ],
      { piso: '1' },
    ),
    mkRamal(
      'RRCI3',
      'rci',
      [
        [100, 0],
        [100, 50],
      ],
      { piso: '1' },
    ),
    mkRamal(
      'RRCI5',
      'rci',
      [
        [50, 0],
        [300, 0],
      ],
      { piso: '1' },
    ),
  ]);
  const decisiones: { punto: number[]; opciones: string[] }[] = [];
  (
    engine as unknown as {
      triggerTeeDecision: (d: { punto: number[]; opciones: string[] }) => void;
    }
  ).triggerTeeDecision = (d) => decisiones.push(d);
  return { engine, decisiones };
}
