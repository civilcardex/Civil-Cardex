// @vitest-environment jsdom
/** Regresión del cambio rápido de piso: una edición pendiente se guarda con el id del piso de
 *  origen, una carga vieja no baja el velo y el raster en curso retiene la carga vigente. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useEffect, useRef, useState } from 'react';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { usePlanLoadSwitch } from '../usePlanLoadSwitch.ts';
import { persistTrazosSnapshot } from '../persistStrokes.ts';
import { markPlanContentLoaded } from '../../../utils/drawingSync.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';

vi.mock('../persistStrokes.ts', () => ({ persistTrazosSnapshot: vi.fn() }));
vi.mock('../../../utils/drawingSync.ts', () => ({ markPlanContentLoaded: vi.fn() }));
vi.mock('../../../utils/planScale.ts', () => ({
  paginaDeDoc: vi.fn(() => ({ w: 842, h: 595 })),
  escalaDeLamina: vi.fn(() => 1),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
    window.setTimeout(() => cb(0), 0),
  );
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('guarda el piso origen y solo cierra la carga vigente cuando terminó su raster', async () => {
  const engine = {
    _loadedPlanId: 1,
    _dirty: true,
    _frozen: false,
    scaleM: 0.5,
    activeNet: 'af',
    ramales: [{ id: 'R-origen' }],
    bajantes: [],
    areas: [],
    dims: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
    setPageSize: vi.fn(),
    reEncuadrarContenido: vi.fn(),
    render: vi.fn(),
    setActiveNet: vi.fn(),
  } as unknown as PlanoEngine;
  const cargas = new Map<string, () => void>();
  const loadTrazosForPlan = vi.fn(
    (_eng: PlanoEngine, id: string | number) =>
      new Promise<boolean>((resolve) => {
        cargas.set(String(id), () => resolve(true));
      }),
  );
  let rasterEnVuelo = true;
  const hayRasterEnVuelo = (): boolean => rasterEnVuelo;
  const onCambioPiso = vi.fn();
  const syncDrawings = vi.fn();
  const setActiveNet = vi.fn();
  const setScaleM = vi.fn();
  const loadingPlanRef = { current: false };

  function Probe() {
    const [currentId, setCurrentId] = useState(2);
    const currentIdRef = useRef(currentId);
    useEffect(() => {
      currentIdRef.current = currentId;
    }, [currentId]);
    const engineRef = useRef<PlanoEngine | null>(engine);
    const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const activeNetRef = useRef('af');
    const activeNetworksRef = useRef(new Set(['af']));
    usePlanLoadSwitch({
      engineRef,
      engineReady: true,
      currentId,
      currentIdRef,
      loadTrazosForPlan,
      syncDrawings,
      autoSaveTimerRef,
      loadingPlanRef,
      onCambioPiso,
      hayRasterEnVuelo,
      activeNetRef,
      activeNetworksRef,
      setActiveNet,
      setScaleM,
    });
    return <button type="button" aria-label="piso3" onClick={() => setCurrentId(3)} />;
  }

  const r = await renderEnJsdom(<Probe />);
  try {
    // La edición pendiente se escribió con el id saliente, nunca con el piso entrante.
    expect(persistTrazosSnapshot).toHaveBeenCalledTimes(1);
    expect(persistTrazosSnapshot).toHaveBeenCalledWith(engine, 1);
    expect(engine._loadedPlanId).toBe(2);
    expect(loadingPlanRef.current).toBe(true);

    // Cambio rápido 2 → 3 antes de que termine la carga del piso 2.
    r.container.querySelector('button')!.click();
    await r.flush();
    expect(loadTrazosForPlan.mock.calls.map((c) => c[1])).toEqual([2, 3]);
    expect(engine._loadedPlanId).toBe(3);

    // La respuesta vieja queda descartada: no marca contenido ni reencuadra el motor vigente.
    cargas.get('2')!();
    await r.flush();
    expect(markPlanContentLoaded).not.toHaveBeenCalled();
    expect(engine.reEncuadrarContenido).not.toHaveBeenCalled();
    expect(loadingPlanRef.current).toBe(true);

    // La carga vigente termina, pero el velo espera al raster que sigue en vuelo.
    cargas.get('3')!();
    await r.flush();
    expect(markPlanContentLoaded).toHaveBeenCalledWith(3);
    expect(engine.reEncuadrarContenido).toHaveBeenCalledTimes(1);
    expect(setScaleM).toHaveBeenCalledWith('0.5');
    await vi.advanceTimersByTimeAsync(0);
    expect(loadingPlanRef.current).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(loadingPlanRef.current).toBe(true);

    rasterEnVuelo = false;
    await vi.advanceTimersByTimeAsync(100);
    expect(loadingPlanRef.current).toBe(false);
    expect(onCambioPiso).toHaveBeenLastCalledWith(false);
    expect(persistTrazosSnapshot).toHaveBeenCalledTimes(1);
  } finally {
    await r.unmount();
  }
});
