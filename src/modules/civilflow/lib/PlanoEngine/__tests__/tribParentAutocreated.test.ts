import { describe, it, expect } from 'vitest';
import { finishRamal } from '../PlanoEngineDrawing.ts';
import type { PlanoRamal } from '../PlanoState.ts';
import { ramalConDefaults } from './ramalFixtures.ts';
import { makeStubEngine } from './engineTestKit.ts';

// Ítem 3: al dividir un ramal creando un tributario, el tributario toma como padre el ramal
// AUTOCREADO (aguas abajo), no el original — por dibujo manual (split a mitad de cuerpo y
// unión extremo-con-extremo) en cualquier red.
const makeEngine = (ramales: PlanoRamal[]) =>
  makeStubEngine(ramales, {
    tipoTramo: 'tributario',
    extra: {
      _ramalDefaults: { material: '', diametro: '', pendiente: 2 },
      nivelActual: { label: 'P2', n: 2, npt: 0 },
      _netCounts: {
        san: { ramal: 3, tributario: 0 },
        ll: { ramal: 0, tributario: 0 },
        af: { ramal: 0, tributario: 0 },
        ac: { ramal: 0, tributario: 0 },
        gas: { ramal: 0, tributario: 0 },
        vent: { ramal: 0, tributario: 0 },
        rci: { ramal: 0, tributario: 0 },
      },
    },
  });

const R = ramalConDefaults({
  id: 'RS1',
  label: 'RS1',
  pts: [
    [0, 0],
    [40, 0],
  ],
});

describe('ítem 3 — tributario toma como padre el ramal autocreado', () => {
  it('split a mitad de cuerpo: RS1 → RS1+RS2, padre del tributario es RS2', () => {
    const eng = makeEngine([
      R({
        id: 'RS1',
        label: 'RS1',
        pts: [
          [0, 0],
          [80, 0],
        ],
      }),
    ]);
    eng.activeRamal = {
      net: 'san',
      tipo: 'tributario',
      padre: null,
      pts: [
        [40, 40],
        [40, 0],
      ],
      diametro: '',
    } as never;
    finishRamal(eng);
    const trib = eng.ramales.find((r) => r.tipo === 'tributario');
    const downstream = eng.ramales.find((r) => r.mergesFrom && r.mergesFrom[1] === trib?.id);
    expect(downstream).toBeDefined();
    expect(trib?.padre).toBe(downstream!.id);
    expect(trib?.label).toContain(downstream!.label || downstream!.id);
  });

  it('unión extremo-con-extremo: padre es el ramal que NACE en la junta (RS8, no RS7)', () => {
    const eng = makeEngine([
      R({
        id: 'RS7',
        label: 'RS7',
        pts: [
          [0, 0],
          [40, 0],
        ],
      }),
      R({
        id: 'RS8',
        label: 'RS8',
        pts: [
          [40, 0],
          [80, 0],
        ],
      }),
    ]);
    eng.activeRamal = {
      net: 'san',
      tipo: 'tributario',
      padre: null,
      pts: [
        [40, 40],
        [40, 0],
      ],
      diametro: '',
    } as never;
    finishRamal(eng);
    const trib = eng.ramales.find((r) => r.tipo === 'tributario');
    expect(trib?.padre).toBe('RS8');
    expect(trib?.label).toContain('RS8');
  });
});
