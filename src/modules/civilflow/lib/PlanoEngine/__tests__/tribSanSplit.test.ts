import { splitRamal as R, splitTributario as T } from './ramalFixtures.ts';
import { describe, it, expect } from 'vitest';
import { finishRamal } from '../PlanoEngineDrawing.ts';
import { makeStubEngine as makeEngine } from './engineTestKit.ts';

describe('san trib-trib split (ya no se bloquea por flujo)', () => {
  it('un tributario san que cae sobre otro tributario san lo parte sin alerta de flujo', () => {
    const padre = R({
      id: 'P1',
      pts: [
        [-40, 0],
        [40, 0],
      ],
    });
    const t1 = T(
      'T1',
      [
        [0, 0],
        [0, 30],
      ],
      { label: 'T1RS1' },
    );
    const engine = makeEngine([padre, t1], {
      tipoTramo: 'tributario',
      padreTributario: 'T1',
      netCounts: { san: { ramal: 1, tributario: 1 } },
      captureCalls: true,
    });
    const calls = (engine as unknown as { calls: string[] }).calls;
    engine.tipoTramo = 'tributario';
    engine.padreTributario = 'T1';
    engine.activeRamal = {
      net: 'san',
      tipo: 'tributario',
      padre: 'T1',
      pts: [
        [20, 50],
        [20, 15],
      ],
    } as never;
    finishRamal(engine);
    // No debe haber alerta de dirección de flujo incorrecta
    expect(calls.some((c) => c.startsWith('alert:') && c.includes('Dirección'))).toBe(false);
    // T1 debe haberse dividido: 3+ ramales
    expect(engine.ramales.length).toBeGreaterThanOrEqual(3);
  });
});
