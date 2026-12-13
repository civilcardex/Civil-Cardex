// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { aplicarStubsDom } from '../../../../test/domStubs.ts';

// El repo no usa @testing-library (ver src/test/render.tsx): se monta con
// createRoot + act, igual que planesRestauracion/viewerExtractedHooks, con
// rerender manual porque renderEnJsdom no lo expone.
vi.mock('../../services/storageService.ts', () => ({
  getActiveProyectoId: () => 'P1',
  loadFromStorage: vi.fn((_key: string, fallback: unknown) => fallback),
  saveToStorage: vi.fn(() => true),
}));

vi.mock('../rainwaterOverridesService.ts', () => ({
  loadRainwaterOverrides: vi.fn(),
  saveRainwaterOverrides: vi.fn(),
}));

import { useRainwaterRestore } from '../useRainwaterRestore.ts';
import { loadRainwaterOverrides, saveRainwaterOverrides } from '../rainwaterOverridesService.ts';
import type { BajanteLL, CanalLL } from '../rainwaterTypes.ts';

/**
 * Caracterización del trío de persistencia extraído de RainwaterProvider a
 * useRainwaterRestore (ficha 78): carga desde BD al montar (con guardia de
 * cancelación), guardado con debounce de 600 ms y flush solo al desmontar.
 * Si cambia algún conteo o payload, alguien tocó la lógica y hay que decidirlo.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

type Params = Parameters<typeof useRainwaterRestore>[0];

const baj = (bajante: string, extras: Partial<BajanteLL> = {}): BajanteLL => ({
  id: `BLL-${bajante}`,
  bajante,
  areaParcial: 0,
  areaOtras: 0,
  areaAcumulada: 0,
  intensidad: 100,
  coeficienteC: 0,
  R: '',
  manning: 0,
  diamPropuesto: 0,
  ...extras,
});

const can = (sector: string, extras: Partial<CanalLL> = {}): CanalLL => ({
  id: `CLL-${sector}`,
  sector,
  areaParcial: 0,
  areaOtras: 0,
  areaAcumulada: 0,
  intensidad: 100,
  coeficienteC: 0,
  manning: 0.009,
  pendiente: 2,
  b: 0,
  h: 0,
  ...extras,
});

function Probe({ params }: { params: Params }) {
  useRainwaterRestore(params);
  return null;
}

interface Montado {
  rerender: (p: Params) => Promise<void>;
  unmount: () => Promise<void>;
}

/** Monta con createRoot + act (mismo patrón que src/test/render.tsx) y deja rerender a mano. */
async function montar(inicial: Params): Promise<Montado> {
  aplicarStubsDom();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const render = async (p: Params): Promise<void> => {
    await act(async () => {
      root.render(<Probe params={p} />);
    });
  };
  await render(inicial);
  return {
    rerender: render,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

/** Bombea microtareas dentro de act (la carga de BD resuelve en microtarea, sin timers). */
async function flushMicro(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
}

const mockLoad = vi.mocked(loadRainwaterOverrides);
const mockSave = vi.mocked(saveRainwaterOverrides);

// tumbasRef debe ser LA MISMA instancia en todos los rerenders del montaje
// (como el useRef del provider productivo): si fuera nuevo en cada llamada,
// el efecto de restauración se reiniciaría y su limpieza cancelaría el timer
// de guardado, ocultando una regresión en la cancelación del debounce.
function paramsBase(
  bajantesLl: BajanteLL[],
  canalesLl: CanalLL[],
  setBajantesLl: ReturnType<typeof vi.fn>,
  setCanalesLl: ReturnType<typeof vi.fn>,
  tumbasRef: Params['tumbasRef'],
): Params {
  return {
    bajantesLl,
    canalesLl,
    setBajantesLl: setBajantesLl as never,
    setCanalesLl: setCanalesLl as never,
    tumbasRef,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockLoad.mockResolvedValue({ bajantes: [], canales: [] });
  mockSave.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useRainwaterRestore', () => {
  it('carga aplicada: al resolver load con overrides no vacíos, los setters se llaman una vez cada uno', async () => {
    const setBaj = vi.fn();
    const setCan = vi.fn();
    const tumbasRef: Params['tumbasRef'] = { current: [] };
    const bajRemoto = baj('BALL1');
    const canRemoto = can('CNL1');
    mockLoad.mockResolvedValue({ bajantes: [bajRemoto], canales: [canRemoto] });

    const m = await montar(paramsBase([], [], setBaj, setCan, tumbasRef));
    await flushMicro();

    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(mockLoad).toHaveBeenCalledWith('P1');
    expect(setBaj).toHaveBeenCalledTimes(1);
    expect(setCan).toHaveBeenCalledTimes(1);
    // El updater real une lo remoto sobre lo local (local manda): con prev vacío queda lo remoto.
    const updBaj = setBaj.mock.calls[0][0] as (prev: BajanteLL[]) => BajanteLL[];
    const updCan = setCan.mock.calls[0][0] as (prev: CanalLL[]) => CanalLL[];
    expect(updBaj([])).toEqual([bajRemoto]);
    expect(updCan([])).toEqual([canRemoto]);

    await m.unmount();
  });

  it('carga tardía tras desmontar NO aplica: resolver después del unmount no llama los setters', async () => {
    const setBaj = vi.fn();
    const setCan = vi.fn();
    const tumbasRef: Params['tumbasRef'] = { current: [] };
    let resolver: (v: { bajantes: BajanteLL[]; canales: CanalLL[] }) => void = () => {};
    mockLoad.mockImplementation(
      () =>
        new Promise<{ bajantes: BajanteLL[]; canales: CanalLL[] }>((res) => {
          resolver = res;
        }),
    );

    const m = await montar(paramsBase([], [], setBaj, setCan, tumbasRef));
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(mockLoad).toHaveBeenCalledWith('P1');
    expect(setBaj).not.toHaveBeenCalled();
    expect(setCan).not.toHaveBeenCalled();

    await m.unmount();
    resolver({ bajantes: [baj('BALL1')], canales: [can('CNL1')] });
    await flushMicro();

    expect(setBaj).not.toHaveBeenCalled();
    expect(setCan).not.toHaveBeenCalled();
  });

  it('debounce: a los 600 ms guarda los arrays iniciales y, tras rerenders, los nuevos; la carga ocurre una sola vez', async () => {
    vi.useFakeTimers();
    const setBaj = vi.fn();
    const setCan = vi.fn();
    const tumbasRef: Params['tumbasRef'] = { current: [] };
    const baj1 = [baj('BALL1')];
    const can1 = [can('CNL1')];
    const baj2 = [baj('BALL2')];
    const can2 = [can('CNL2')];
    const baj3 = [baj('BALL3')];
    const can3 = [can('CNL3')];

    const m = await montar(paramsBase(baj1, can1, setBaj, setCan, tumbasRef));

    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenLastCalledWith('P1', baj1, can1);
    expect(mockLoad).toHaveBeenCalledTimes(1);

    await m.rerender(paramsBase(baj2, can2, setBaj, setCan, tumbasRef));
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(mockSave).toHaveBeenCalledTimes(2);
    expect(mockSave).toHaveBeenLastCalledWith('P1', baj2, can2);
    // Con tumbasRef estable el efecto de restauración no se reinicia en el rerender.
    expect(mockLoad).toHaveBeenCalledTimes(1);

    await m.rerender(paramsBase(baj3, can3, setBaj, setCan, tumbasRef));
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(mockSave).toHaveBeenCalledTimes(3);
    expect(mockSave).toHaveBeenLastCalledWith('P1', baj3, can3);
    expect(mockLoad).toHaveBeenCalledTimes(1);

    await m.unmount();
  });

  it('debounce: rerender antes de 600 ms reprograma el guardado y solo persiste lo último (baj2/can2)', async () => {
    vi.useFakeTimers();
    const setBaj = vi.fn();
    const setCan = vi.fn();
    // Mismo ref en ambos renders: solo la limpieza del debounce (no la del
    // efecto de restauración) puede cancelar el primer timer.
    const tumbasRef: Params['tumbasRef'] = { current: [] };
    const baj1 = [baj('BALL1')];
    const can1 = [can('CNL1')];
    const baj2 = [baj('BALL2')];
    const can2 = [can('CNL2')];

    const m = await montar(paramsBase(baj1, can1, setBaj, setCan, tumbasRef));

    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(mockSave).not.toHaveBeenCalled();

    await m.rerender(paramsBase(baj2, can2, setBaj, setCan, tumbasRef));

    // 600 ms desde el montaje pero solo 300 ms desde el rerender: aún no guarda.
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockLoad).toHaveBeenCalledTimes(1);

    // 600 ms desde el rerender: un solo guardado, con lo último.
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenCalledWith('P1', baj2, can2);
    expect(mockLoad).toHaveBeenCalledTimes(1);

    await m.unmount();
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it('flush al desmontar: rerender sucio sin avanzar 600 → un solo guardado con lo más reciente; avanzar tras desmontar no agrega llamadas', async () => {
    vi.useFakeTimers();
    const setBaj = vi.fn();
    const setCan = vi.fn();
    const tumbasRef: Params['tumbasRef'] = { current: [] };
    const baj1 = [baj('BALL1')];
    const can1 = [can('CNL1')];
    const baj2 = [baj('BALL2')];
    const can2 = [can('CNL2')];

    const m = await montar(paramsBase(baj1, can1, setBaj, setCan, tumbasRef));
    await m.rerender(paramsBase(baj2, can2, setBaj, setCan, tumbasRef));
    // Todavía no venció el debounce de ninguno de los dos montajes/rerenders.
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockLoad).toHaveBeenCalledTimes(1);

    await m.unmount();
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenCalledWith('P1', baj2, can2);

    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });
});
