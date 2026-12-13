// @vitest-environment jsdom
import { act, createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const neighborsSpy = vi.hoisted(() => vi.fn((): PlanoRamal[] => []));

// La búsqueda de vecinos se espía de verdad: si el menú la llamara con carga cero, este mock lo delata.
vi.mock('../../../../utils/flowDirection.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../utils/flowDirection.ts')>();
  return { ...actual, directNeighborRamales: neighborsSpy };
});

import { RamalDirectionSection } from '../ramalMenuSections.tsx';
import { renderEnJsdom } from '../../../../../../test/render.tsx';
import type { PlanoRamal } from '../../../../lib/PlanoEngine/PlanoState.ts';

function mkRamal(partial: Record<string, unknown>): PlanoRamal {
  return {
    id: 'R1',
    net: 'af',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [100, 0],
    ],
    ...partial,
  } as unknown as PlanoRamal;
}

beforeEach(() => {
  neighborsSpy.mockReset();
  neighborsSpy.mockReturnValue([]);
});

/** Monta la sección de dirección con un motor falso y pulsa «Invertir dirección de flujo».
 * Ej: con 0 UC (Unidades de Consumo) el clic debe invertir sin buscar vecinos. */
async function montarYPulsar(opts: { ucTotal: number; ramal: PlanoRamal; ramales: PlanoRamal[] }) {
  const triggerAlert = vi.fn();
  const engine = {
    ramales: opts.ramales,
    bajantes: [],
    nivelActual: { label: 'P1' },
    triggerAlert,
  };
  const readUcInfo = vi.fn(() => ({ planId: '10', total: opts.ucTotal }));
  const openUcMove = vi.fn();
  const doInvert = vi.fn();
  const setContextMenuState = vi.fn();
  const ctx = {
    engineRef: { current: engine },
    contextMenuState: {},
    selElement: null,
    setSelElement: vi.fn(),
    planosCtx: { plans: [] },
    readUcInfo,
    openUcMove,
    doInvert,
    setContextMenuState,
  } as unknown as Parameters<typeof RamalDirectionSection>[0]['ctx'];

  const { container, unmount } = await renderEnJsdom(
    createElement(RamalDirectionSection, { ctx, ramal: opts.ramal }),
  );
  const boton = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === '⇄ Invertir dirección de flujo',
  ) as HTMLButtonElement | undefined;
  expect(boton, 'el botón de inversión con interconexiones debe existir').toBeTruthy();
  await act(async () => {
    boton!.click();
  });
  await unmount();
  return { triggerAlert, readUcInfo, openUcMove, doInvert, setContextMenuState };
}

describe('inversión de ramal interconectado: carga UC (Unidades de Consumo) y vecinos', () => {
  const vecino = mkRamal({
    id: 'R2',
    pts: [
      [100, 0],
      [100, 100],
    ],
  });

  it('carga 0: invierte directo UNA vez y NO busca vecinos', async () => {
    const ramal = mkRamal({});
    neighborsSpy.mockReturnValue([vecino]);
    const h = await montarYPulsar({ ucTotal: 0, ramal, ramales: [ramal, vecino] });
    expect(neighborsSpy).not.toHaveBeenCalled();
    expect(h.doInvert).toHaveBeenCalledTimes(1);
    expect(h.doInvert).toHaveBeenCalledWith(ramal, null);
    expect(h.openUcMove).not.toHaveBeenCalled();
    expect(h.triggerAlert).not.toHaveBeenCalled();
  });

  it('carga positiva sin vecinos: busca UNA vez e invierte sin modal', async () => {
    // accMed con un accesorio intermedio marca la interconexión que muestra el botón,
    // sin que ningún otro ramal toque los extremos (cero vecinos reales).
    const ramal = mkRamal({ accMed: { accMed1: 'teeDirecto' } });
    neighborsSpy.mockReturnValue([]);
    const h = await montarYPulsar({ ucTotal: 3, ramal, ramales: [ramal] });
    expect(neighborsSpy).toHaveBeenCalledTimes(1);
    expect(h.doInvert).toHaveBeenCalledTimes(1);
    expect(h.doInvert).toHaveBeenCalledWith(ramal, null);
    expect(h.openUcMove).not.toHaveBeenCalled();
  });

  it('carga positiva con vecinos: UNA búsqueda y modal, sin inversión anticipada', async () => {
    const ramal = mkRamal({});
    neighborsSpy.mockReturnValue([vecino]);
    const h = await montarYPulsar({ ucTotal: 3, ramal, ramales: [ramal, vecino] });
    expect(neighborsSpy).toHaveBeenCalledTimes(1);
    expect(h.openUcMove).toHaveBeenCalledTimes(1);
    const arg = h.openUcMove.mock.calls[0][0] as { ramalId: string; options: { id: string }[] };
    expect(arg.ramalId).toBe('R1');
    expect(arg.options.map((o) => o.id)).toEqual(['R2']);
    expect(h.doInvert).not.toHaveBeenCalled();
  });

  it('aparato inválido: alerta ANTES de leer UC, buscar vecinos o invertir', async () => {
    // El aparato queda en el extremo de salida; al invertir ese extremo pasaría a ser la entrada.
    const ramal = mkRamal({ aparatoFin: 'lv' });
    neighborsSpy.mockReturnValue([vecino]);
    const h = await montarYPulsar({ ucTotal: 0, ramal, ramales: [ramal, vecino] });
    expect(h.triggerAlert).toHaveBeenCalledTimes(1);
    expect(h.triggerAlert).toHaveBeenCalledWith('Aparato en extremo inválido', expect.any(String));
    expect(h.readUcInfo).not.toHaveBeenCalled();
    expect(neighborsSpy).not.toHaveBeenCalled();
    expect(h.doInvert).not.toHaveBeenCalled();
    expect(h.openUcMove).not.toHaveBeenCalled();
  });
});
