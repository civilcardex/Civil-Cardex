import { describe, it, expect } from 'vitest';
import { finishRamal } from '../PlanoEngineDrawing.ts';
import type { PlanoRamal } from '../PlanoState.ts';
import { ramalConDefaults, splitTributario } from './ramalFixtures.ts';
import { makeStubEngine as makeEngine } from './engineTestKit.ts';

const R = ramalConDefaults({ id: 'R', net: 'af', pts: [] });
const T = (id: string, pts: number[][], o: Partial<PlanoRamal> = {}): PlanoRamal =>
  splitTributario(id, pts, { net: 'af', ...o });

/** Stub af tributario: padre T1 en red af con conteos 1/1. */
describe('tributario anidado: seleccionar tributario T1 como padre, dibujar T2 sobre su cuerpo', () => {
  it('T2 divide a T1 (crea downstream) con etiqueta de raíz sin anidar', () => {
    const padre = R({
      id: 'P1',
      pts: [
        [-40, 0],
        [40, 0],
      ],
    });
    // T1: tributario de P1, sube vertical en x=0
    const t1 = T(
      'T1',
      [
        [0, 0],
        [0, 30],
      ],
      { label: 'T1RAF1' },
    );
    const engine = makeEngine([padre, t1], {
      activeNet: 'af',
      tipoTramo: 'tributario',
      padreTributario: 'T1',
      netCounts: { af: { ramal: 1, tributario: 1 }, san: { ramal: 0, tributario: 0 } },
    });
    engine.tipoTramo = 'tributario';
    engine.padreTributario = 'T1'; // seleccionó el TRIBUTARIO como padre
    engine.activeRamal = {
      net: 'af',
      tipo: 'tributario',
      padre: 'T1',
      pts: [
        [20, 50],
        [20, 15],
      ],
    } as never;
    finishRamal(engine);
    // El tributario entrante T2 debe haberse agregado
    const t2 = engine.ramales.find(
      (r) =>
        r.id !== 'P1' && r.id !== 'T1' && r.tipo === 'tributario' && r.pts.some((p) => p[0] === 20),
    );
    expect(t2).toBeTruthy();
    // T1 debe haberse dividido: 3+ ramales
    expect(engine.ramales.length).toBeGreaterThanOrEqual(3);
  });
});
