import { splitRamal as R, splitTributario as T } from './ramalFixtures.ts';
import { describe, it, expect } from 'vitest';
import { finishRamal } from '../PlanoEngineDrawing.ts';
import { deleteSelected } from '../deleteSelected.ts';
import { makeStubEngine as makeEngine } from './engineTestKit.ts';

describe('#3 borrar división completa con tecla Delete (selId)', () => {
  it('seleccionar una mitad de división y borrar elimina TODA la división', () => {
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
    });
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
    const before = engine.ramales.length;
    expect(before).toBeGreaterThanOrEqual(3);
    // Seleccionar la mitad del tributario T1 (el upstream original) y borrar
    engine.selId = 'T1';
    deleteSelected(engine);
    // Debe quedar solo el ramal padre (P1) — la división completa se borró
    expect(engine.ramales.filter((r) => r.tipo === 'tributario')).toHaveLength(0);
  });
});
