/** Cola de guardado de aparatos: serializa envíos, lee revisión y lista AL ENVIAR y solo
 *  actualiza la revisión cuando el guardado respondió. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  guardarConReintento: vi.fn(
    async (_etiqueta: string, fn: () => Promise<unknown>): Promise<unknown> => fn(),
  ),
  devError: vi.fn(),
}));

vi.mock('../../../../utils/saveToCloud.ts', () => ({
  guardaConReintento: mocks.guardarConReintento,
}));
vi.mock('../../../../utils/devError.ts', () => ({ devError: mocks.devError }));

import { crearColaGuardadoAparatos } from '../apparatusSaveQueue.ts';
import type { ApsItem } from '../ApparatusContext.tsx';

const ap = (id: string, ud: number): ApsItem => ({
  id,
  s: id,
  n: id,
  g: '',
  ucaf: 0,
  ucac: 0,
  ud,
  pmin: 0,
  pmax: 0,
  qg: 0,
  ctrl: '',
  _blkUd: false,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guardarConReintento.mockImplementation(
    async (_etiqueta: string, fn: () => Promise<unknown>): Promise<unknown> => fn(),
  );
});

describe('crearColaGuardadoAparatos', () => {
  it('serializa envíos y el segundo lee revisión y lista actualizadas al enviar', async () => {
    let revision: string | null | undefined = 'r1';
    let lista = [ap('A', 2)];
    const llamadas: Array<{ pid: string; aps: ApsItem[]; revision: string | null }> = [];
    const respuestas: Array<(rev: string | null) => void> = [];
    const guardar = vi.fn(
      (pid: string, aps: ApsItem[], rev: string | null): Promise<string | null> => {
        llamadas.push({ pid, aps, revision: rev });
        return new Promise((res) => respuestas.push(res));
      },
    );
    const cola = crearColaGuardadoAparatos({
      leerRevision: () => revision,
      escribirRevision: (rev) => {
        revision = rev;
      },
      leerLista: () => lista,
      guardar,
    });

    const p1 = cola.encolar('P1');
    // Edición posterior mientras el primer envío sigue en vuelo.
    lista = [ap('A', 10), ap('B', 20)];
    const p2 = cola.encolar('P1');

    await vi.waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    expect(llamadas[0]).toMatchObject({ pid: 'P1', revision: 'r1' });

    respuestas[0]('r2');
    await p1;
    await vi.waitFor(() => expect(llamadas).toHaveLength(2));
    expect(llamadas[1].pid).toBe('P1');
    expect(llamadas[1].revision).toBe('r2');
    expect(llamadas[1].aps.map((a) => [a.id, a.ud])).toEqual([
      ['A', 10],
      ['B', 20],
    ]);

    respuestas[1]('r3');
    await p2;
    expect(revision).toBe('r3');
  });

  it('sin respuesta del guardado no toca la revisión y la cola sigue usable', async () => {
    // guardaConReintento real atrapa el error y devuelve null: `nueva` queda undefined.
    mocks.guardarConReintento.mockImplementation(async (_etiqueta, fn) => {
      try {
        return await fn();
      } catch {
        return null;
      }
    });
    let revision: string | null | undefined = 'r1';
    const guardar = vi
      .fn<(pid: string, aps: ApsItem[], rev: string | null) => Promise<string | null>>()
      .mockRejectedValueOnce(new Error('red caída'))
      .mockResolvedValueOnce('r2');
    const cola = crearColaGuardadoAparatos({
      leerRevision: () => revision,
      escribirRevision: (rev) => {
        revision = rev;
      },
      leerLista: () => [ap('A', 1)],
      guardar,
    });

    await cola.encolar('P1');
    expect(revision).toBe('r1');
    expect(mocks.devError).not.toHaveBeenCalled();

    await cola.encolar('P1');
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(guardar.mock.calls[1][2]).toBe('r1');
    expect(revision).toBe('r2');
  });

  it('con revisión undefined no envía; con null guarda LWW y acepta null como nueva revisión', async () => {
    let revision: string | null | undefined = undefined;
    const guardar = vi.fn(
      async (_pid: string, _aps: ApsItem[], _rev: string | null): Promise<string | null> => null,
    );
    const cola = crearColaGuardadoAparatos({
      leerRevision: () => revision,
      escribirRevision: (rev) => {
        revision = rev;
      },
      leerLista: () => [ap('A', 1)],
      guardar,
    });

    await cola.encolar('P1');
    expect(guardar).not.toHaveBeenCalled();
    expect(revision).toBeUndefined();

    revision = null;
    await cola.encolar('P1');
    expect(guardar).toHaveBeenCalledWith('P1', [ap('A', 1)], null);
    expect(revision).toBeNull();
  });

  it('si guardaConReintento lanza, registra el error y el siguiente encolado sigue funcionando', async () => {
    mocks.guardarConReintento
      .mockRejectedValueOnce(new Error('falla inesperada'))
      .mockImplementationOnce(async (_etiqueta, fn) => fn());
    let revision: string | null | undefined = 'r1';
    const guardar = vi.fn(async () => 'r2');
    const cola = crearColaGuardadoAparatos({
      leerRevision: () => revision,
      escribirRevision: (rev) => {
        revision = rev;
      },
      leerLista: () => [ap('A', 1)],
      guardar,
    });

    await cola.encolar('P1');
    expect(mocks.devError).toHaveBeenCalledWith(
      'ApparatusContext save (por proyecto):',
      expect.any(Error),
    );
    expect(revision).toBe('r1');
    expect(guardar).not.toHaveBeenCalled();

    await cola.encolar('P1');
    expect(revision).toBe('r2');
  });
});
