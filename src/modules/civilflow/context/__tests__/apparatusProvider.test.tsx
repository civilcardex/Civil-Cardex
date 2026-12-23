// @vitest-environment jsdom
/** Concurrencia de aparatos (#2 y #3 de la auditoría): una edición hecha mientras carga
 *  el proyecto se concilia sobre la copia remota (no se pierde), y dos guardados
 *  consecutivos se serializan en cola: el segundo usa la revisión confirmada por el
 *  primero y la lista más reciente. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { aplicarStubsDom } from '../../../../test/domStubs.ts';

const mocks = vi.hoisted(() => ({
  loadFromStorage: vi.fn((_k: string, fallback: unknown) => fallback),
  saveToStorage: vi.fn(() => true),
  loadAparatosUsuario: vi.fn(async () => null),
  loadAparatosProyecto: vi.fn(),
  saveAparatosProyecto: vi.fn(),
  getActiveProyectoId: vi.fn(() => 'P1'),
}));

vi.mock('../../services/storageService.ts', () => ({
  loadFromStorage: mocks.loadFromStorage,
  saveToStorage: mocks.saveToStorage,
}));
vi.mock('../../services/apparatusService.ts', () => ({
  loadAparatosUsuario: mocks.loadAparatosUsuario,
}));
vi.mock('../../services/projectApparatusService.ts', () => ({
  loadAparatosProyecto: mocks.loadAparatosProyecto,
  saveAparatosProyecto: mocks.saveAparatosProyecto,
}));
vi.mock('../../services/storage/localStorage.ts', () => ({
  getActiveProyectoId: mocks.getActiveProyectoId,
}));
vi.mock('../../../../utils/saveToCloud.ts', () => ({
  guardaConReintento: async (_etiqueta: string, fn: () => Promise<unknown>) => fn(),
}));

import { ApparatusProvider, useApparatus, type ApsItem } from '../ApparatusContext.tsx';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

const ap = (id: string, ud: number): ApsItem => ({
  id,
  s: id,
  n: `Aparato ${id}`,
  g: 'h',
  ucaf: 0,
  ucac: 0,
  ud,
  pmin: 0,
  pmax: 0,
  qg: 0,
  ctrl: '',
  _blkUd: false,
});

let vista: { aps: ApsItem[]; setAps: React.Dispatch<React.SetStateAction<ApsItem[]>> } | null =
  null;

function Probe() {
  const { aps, setAps } = useApparatus();
  // En efecto (no durante el render): expone el último valor tras cada commit.
  useEffect(() => {
    vista = { aps, setAps };
  });
  return null;
}

async function flushMicro(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
}

async function montar(): Promise<{ unmount: () => Promise<void> }> {
  aplicarStubsDom();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <ApparatusProvider>
        <Probe />
      </ApparatusProvider>,
    );
  });
  return {
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

beforeEach(() => {
  vista = null;
  vi.clearAllMocks();
  vi.useFakeTimers();
  mocks.getActiveProyectoId.mockReturnValue('P1');
  mocks.loadFromStorage.mockImplementation((_k: string, fb: unknown) => fb);
  mocks.saveToStorage.mockReturnValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ApparatusProvider · concurrencia carga/edición y cola de guardado', () => {
  it('#2: editar mientras carga el proyecto concilia: la edición sobrevive y se guarda', async () => {
    let resolverCarga: (v: unknown) => void = () => {};
    mocks.loadAparatosProyecto.mockImplementation(
      () =>
        new Promise((res) => {
          resolverCarga = res;
        }),
    );
    mocks.saveAparatosProyecto.mockResolvedValue('r1');

    const m = await montar();
    expect(mocks.loadAparatosProyecto).toHaveBeenCalledWith('P1');

    // El usuario edita antes de que llegue la respuesta remota.
    await act(async () => {
      vista!.setAps((p) => p.map((a) => (a.id === 'A' ? { ...a, ud: 99 } : a)));
    });
    // Llega la copia del servidor: se concilia con la edición pendiente.
    resolverCarga({ estado: 'ok', aps: [ap('A', 2), ap('B', 3)], revision: 'r1' });
    await flushMicro();

    const a = vista!.aps.find((x) => x.id === 'A');
    expect(a?.ud).toBe(99); // la edición local NO se perdió
    expect(vista!.aps.find((x) => x.id === 'B')?.ud).toBe(3); // y lo remoto se conserva

    // El guardado debounced usa la revisión confirmada y la lista conciliada.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(mocks.saveAparatosProyecto).toHaveBeenCalledTimes(1);
    const [pid, lista, rev] = mocks.saveAparatosProyecto.mock.calls[0];
    expect(pid).toBe('P1');
    expect(rev).toBe('r1');
    expect((lista as ApsItem[]).find((x) => x.id === 'A')?.ud).toBe(99);
    await m.unmount();
  });

  it('tras cargar, 500 ediciones seguidas guardan solo el último estado', async () => {
    mocks.loadAparatosProyecto.mockResolvedValue({
      estado: 'ok',
      aps: [ap('A', 2)],
      revision: 'r1',
    });
    mocks.saveAparatosProyecto.mockResolvedValue('r2');
    const m = await montar();
    await flushMicro();
    await act(async () => {
      for (let i = 0; i < 500; i++) {
        vista!.setAps((p) => p.map((a) => ({ ...a, ud: a.ud + 1 })));
      }
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(mocks.saveAparatosProyecto).toHaveBeenCalledTimes(1);
    expect(mocks.saveAparatosProyecto).toHaveBeenCalledWith('P1', [ap('A', 502)], 'r1');
    await m.unmount();
  });

  it('#3: dos guardados consecutivos se serializan y el segundo lee la revisión nueva', async () => {
    mocks.loadAparatosProyecto.mockResolvedValue({
      estado: 'ok',
      aps: [ap('A', 2), ap('B', 3)],
      revision: 'r1',
    });
    let resolverPrimero: (rev: string) => void = () => {};
    mocks.saveAparatosProyecto
      .mockImplementationOnce(
        () =>
          new Promise<string>((res) => {
            resolverPrimero = res;
          }),
      )
      .mockResolvedValueOnce('r3');

    const m = await montar();
    await flushMicro();
    expect(vista!.aps.map((x) => [x.id, x.ud])).toEqual([
      ['A', 2],
      ['B', 3],
    ]);

    // Edición 1 → dispara el primer guardado (queda en vuelo).
    await act(async () => {
      vista!.setAps((p) => p.map((a) => (a.id === 'A' ? { ...a, ud: 10 } : a)));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(mocks.saveAparatosProyecto).toHaveBeenCalledTimes(1);
    expect(mocks.saveAparatosProyecto.mock.calls[0][2]).toBe('r1');

    // Edición 2 mientras el primero está en vuelo: su timer vence, pero NO se envía aún.
    await act(async () => {
      vista!.setAps((p) => p.map((a) => (a.id === 'B' ? { ...a, ud: 20 } : a)));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(mocks.saveAparatosProyecto).toHaveBeenCalledTimes(1);

    // Al confirmar el primero (revisión r2), se envía el segundo con r2 y la lista más reciente.
    resolverPrimero('r2');
    await flushMicro();
    expect(mocks.saveAparatosProyecto).toHaveBeenCalledTimes(2);
    const [, lista2, rev2] = mocks.saveAparatosProyecto.mock.calls[1];
    expect(rev2).toBe('r2');
    expect((lista2 as ApsItem[]).map((x) => [x.id, x.ud])).toEqual([
      ['A', 10],
      ['B', 20],
    ]);
    await m.unmount();
  });
});
