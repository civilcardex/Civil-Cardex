import { describe, it, expect } from 'vitest';
import { finishRamal } from '../PlanoEngineDrawing.ts';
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

describe('rechazo posterior: los ajustes de punta se DESHACEN', () => {
  it('trazo con ángulo inválido: se rechaza sin dejar ajustes en la geometría', () => {
    const vertical = mkRamal(
      'RRCI1',
      'rci',
      [
        [50, 100],
        [50, 2],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([vertical]);
    const alerts = capturarAlertas(engine);
    // El segundo tramo gira 53° → rechazo por ángulo.
    terminarTrazo(engine, [
      [0, 0],
      [100, 0],
      [130, 40],
    ]);

    expect(alerts.some((a) => a.includes('Ángulo no recomendado'))).toBe(true);
    expect(engine.ramales).toHaveLength(1); // el trazo se retiró
    expect(vertical.pts).toEqual([
      [50, 100],
      [50, 2],
    ]);
  });
});
