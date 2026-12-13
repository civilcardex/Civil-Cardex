import { describe, it, expect } from 'vitest';
import { autoSplitJunctionAndSumFlow } from '../PlanoEngineDrawing.ts';
import type { PlanoRamal } from '../PlanoState.ts';
import { mkRamal as mkRamalBase } from './ramalFixtures.ts';
import { makeStubEngineConAlertas as makeEngine } from './engineTestKit.ts';

const mkRamal = (id: string, net: string, pts: number[][], tipo = 'ramal'): PlanoRamal =>
  mkRamalBase(id, net, pts, {
    tipo: tipo as PlanoRamal['tipo'],
    showLength: true,
    showName: true,
    showGuide: true,
  });

describe('extender ramal cuyo extremo comparte vértice con un tributario', () => {
  it('no alerta cuando el punto es vértice de un ramal normal Y de un tributario', () => {
    // R1 ramal san [0,0]-[40,0]; T1 tributario que aterrizó en su extremo [40,0].
    const r1 = mkRamal('RS1', 'san', [
      [0, 0],
      [40, 0],
    ]);
    const t1 = mkRamal(
      'T1',
      'san',
      [
        [40, 0],
        [40, 30],
      ],
      'tributario',
    );
    const { engine, alerts } = makeEngine([r1, t1]);
    // Extender R1 desde [40,0]: el trazo nuevo es tipo ramal y su vértice coincide
    // con el vértice de T1 — la conexión real es ramal-a-ramal, no debe alertar.
    const incoming = mkRamal('RS9', 'san', [
      [40, 0],
      [80, 0],
    ]);
    autoSplitJunctionAndSumFlow(engine, incoming);
    expect(alerts.some((a) => /tributarios/i.test(a))).toBe(false);
  });

  it('SÍ alerta cuando el único ramal en el punto es un tributario', () => {
    const t1 = mkRamal(
      'T1',
      'san',
      [
        [0, 0],
        [40, 0],
      ],
      'tributario',
    );
    const { engine, alerts } = makeEngine([t1]);
    const incoming = mkRamal('RS9', 'san', [
      [40, 0],
      [40, 40],
    ]);
    autoSplitJunctionAndSumFlow(engine, incoming);
    expect(alerts.some((a) => /tributarios/i.test(a))).toBe(true);
  });
});
