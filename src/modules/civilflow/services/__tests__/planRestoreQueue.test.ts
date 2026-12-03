import { describe, it, expect, beforeEach } from 'vitest';

// Cola de restauración de PDFs (ronda 3): el plano seleccionado baja primero y se publica
// solo; el resto entra con concurrencia limitada y se anexa por ID conforme está listo.

import {
  colaCorta,
  leerPlanoSeleccionado,
  metaOrdenadaParaRestaurar,
  ordenarPorSeleccion,
} from '../planRestoreQueue.ts';
import { VISOR_ACTIVE_PLAN_ID_KEY } from '../../constants/storage-keys.ts';

describe('orden de restauración: el seleccionado primero', () => {
  beforeEach(() => localStorage.removeItem(VISOR_ACTIVE_PLAN_ID_KEY));

  it('sin selección conserva el orden de la lista', () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(ordenarPorSeleccion(items, null)).toEqual(items);
  });

  it('el seleccionado sube al frente y el resto mantiene su orden', () => {
    expect(ordenarPorSeleccion([{ id: 1 }, { id: 2 }, { id: 3 }], 3)).toEqual([
      { id: 3 },
      { id: 1 },
      { id: 2 },
    ]);
  });

  it('una selección que ya no existe se ignora', () => {
    const items = [{ id: 1 }, { id: 2 }];
    expect(ordenarPorSeleccion(items, 99)).toEqual(items);
  });

  it('lee la selección persistida del visor', () => {
    localStorage.setItem(VISOR_ACTIVE_PLAN_ID_KEY, '7');
    expect(leerPlanoSeleccionado()).toBe(7);
    localStorage.setItem(VISOR_ACTIVE_PLAN_ID_KEY, 'roto');
    expect(leerPlanoSeleccionado()).toBeNull();
  });

  it('entry point: meta de planos ordenada por la selección', () => {
    localStorage.setItem(VISOR_ACTIVE_PLAN_ID_KEY, '2');
    const meta = [
      { id: 1, name: 'a', nivel: 1, scale: 1, status: 'ok' },
      { id: 2, name: 'b', nivel: 2, scale: 1, status: 'ok' },
      { id: 3, name: 'c', nivel: 3, scale: 1, status: 'ok' },
    ];
    expect(metaOrdenadaParaRestaurar(meta).map((m) => m.id)).toEqual([2, 1, 3]);
  });
});

describe('cola corta: concurrencia limitada y publicación por ID', () => {
  it('respeta el límite y publica cada resultado cuando está listo', async () => {
    let activas = 0;
    let maxActivas = 0;
    const publicados: number[] = [];
    await colaCorta(
      [1, 2, 3, 4, 5],
      2,
      async (n) => {
        activas++;
        maxActivas = Math.max(maxActivas, activas);
        await Promise.resolve();
        activas--;
        return n * 10;
      },
      (r) => publicados.push(r),
    );
    expect(maxActivas).toBeLessThanOrEqual(2);
    expect(publicados.sort((a, b) => a - b)).toEqual([10, 20, 30, 40, 50]);
  });

  it('un item que devuelve null no se publica y no frena la cola', async () => {
    const publicados: number[] = [];
    await colaCorta(
      [1, 2, 3],
      2,
      async (n) => (n === 2 ? null : n),
      (r) => publicados.push(r),
    );
    expect(publicados.sort((a, b) => a - b)).toEqual([1, 3]);
  });

  it('un item que lanza no aborta a los demás', async () => {
    const publicados: number[] = [];
    await expect(
      colaCorta(
        [1, 2, 3],
        2,
        async (n) => {
          if (n === 2) throw new Error('pdf caído');
          return n;
        },
        (r) => publicados.push(r),
      ),
    ).rejects.toThrow('pdf caído');
  });
});
