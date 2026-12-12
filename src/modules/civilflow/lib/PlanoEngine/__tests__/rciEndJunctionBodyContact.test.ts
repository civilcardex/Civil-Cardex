import { describe, it, expect } from 'vitest';
import { finishRamal, handleLineDown } from '../PlanoEngineDrawing.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

function mkRamal(
  id: string,
  net: string,
  pts: number[][],
  extra: Partial<PlanoRamal> = {},
): PlanoRamal {
  return {
    id,
    net,
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini: '',
    fin: '',
    piso: '',
    dz: '',
    uc: 0,
    material: '',
    diametro: '',
    bloqueado: false,
    ...extra,
  } as PlanoRamal;
}

function makeEngine(ramales: PlanoRamal[], net = 'rci'): IPlanoEngineCore {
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
    _netCounts: { [net]: { ramal: 10, tributario: 0 } },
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
    realMmToCanvasPx: (mm: number) => mm,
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
  return engine;
}

function capturarAlertas(engine: IPlanoEngineCore): string[] {
  const alerts: string[] = [];
  (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (t, m) =>
    alerts.push(`${t}: ${m}`);
  return alerts;
}

function terminarTrazo(engine: IPlanoEngineCore, pts: number[][], piso = '1'): void {
  engine.activeRamal = {
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    piso,
    pts,
  } as never;
  finishRamal(engine);
}

describe('cruce en vivo rci cerca de una punta', () => {
  it('cruza a 2 px de la punta final: NO alerta y el punto se agrega', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 198, 50);
    handleLineDown(engine, 198, -50); // cruza el cuerpo en [198,0], a 2 px de la punta [200,0]

    expect(alerts).toEqual([]);
    expect(engine.activeRamal!.pts).toHaveLength(2);
  });

  it('cruza a 2 px de la punta inicial: tampoco alerta', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 2, 50);
    handleLineDown(engine, 2, -50);

    expect(alerts).toEqual([]);
    expect(engine.activeRamal!.pts).toHaveLength(2);
  });

  it('cruza a 5 px de la punta: SIGUE alertando y no agrega el tramo', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 195, 50);
    handleLineDown(engine, 195, -50); // a 5 px de la punta: fuera de la tolerancia de 3
    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(true);
    expect(engine.activeRamal!.pts).toHaveLength(1);
  });
});

describe('punta ajena junto al cuerpo: el trazo nuevo se desplaza, la ajena no se mueve', () => {
  it('a 2 px del cuerpo: la punta ajena queda donde estaba y el nuevo la roza y se parte', () => {
    const vertical = mkRamal(
      'RRCI1',
      'rci',
      [
        [150, 100],
        [150, 2],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([vertical]);
    const alerts = capturarAlertas(engine);
    terminarTrazo(engine, [
      [0, 0],
      [300, 0],
    ]);

    expect(alerts).toEqual([]);
    // La punta ajena NO se movió en silencio...
    expect(vertical.pts).toEqual([
      [150, 100],
      [150, 2],
    ]);
    // ...pero el trazo nuevo sí se desplazó para pasar por ella: ganó el vértice ahí y
    // autoSplit lo partió (la tee se forma y se dibuja).
    expect(engine.ramales.length).toBe(3);
    expect(engine.ramales.some((r) => r.mergesFrom)).toBe(true);
    expect(engine.ramales.some((r) => r.pts.some((p) => p[0] === 150 && p[1] === 2))).toBe(true);
  });
});
