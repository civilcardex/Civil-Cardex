import { describe, it, expect } from 'vitest';
import { finishRamal } from '../PlanoEngineDrawing.ts';
import { deleteSelected } from '../deleteSelected.ts';
import { ramalConDefaults } from './ramalFixtures.ts';
import { makeStubEngine as makeEngine } from './engineTestKit.ts';

// Regresión (spec usuario): RS1 → RS1+RS2 (tributario A) → RS1+RS2+RS3 (tributario B sobre RS1).
// Borrar el primer tributario (A) debe conservar la partición posterior (B) — NO colapsar todo a RS1.

const R = ramalConDefaults({
  id: 'RS1',
  pts: [
    [0, 0],
    [40, 0],
  ],
});

describe('spec split múltiple con tributarios — borrar primer tributario conserva partición posterior', () => {
  it('RS1 + RS2 + RS3 → borrar tributario A deja 2 segmentos con partición B en x=10', () => {
    const engine = makeEngine([R({ id: 'RS1' })], {
      tipoTramo: 'tributario',
      padreTributario: 'RS1',
    });
    // Tributario A en x=20 → divide RS1 en RS1[0,20] + RS2[20,40]
    engine.activeRamal = {
      net: 'san',
      tipo: 'tributario',
      padre: 'RS1',
      pts: [
        [20, 40],
        [20, 0],
      ],
    } as never;
    finishRamal(engine);
    // Tributario B en x=10 sobre RS1[0,20] → RS1[0,10] + RS3[10,20]
    engine.activeRamal = {
      net: 'san',
      tipo: 'tributario',
      padre: 'RS1',
      pts: [
        [10, 40],
        [10, 0],
      ],
    } as never;
    finishRamal(engine);

    // Ramales (no tributarios): RS1, RS3, RS2
    const ramalesSan = engine.ramales.filter((r) => r.net === 'san' && r.tipo !== 'tributario');
    expect(ramalesSan.length).toBe(3);

    const divisorA = engine.ramales.find(
      (r) => r.tipo === 'tributario' && Math.abs(r.pts[1][0] - 20) < 0.5 && r.pts[0][1] === 40,
    );
    expect(divisorA).toBeDefined();

    deleteSelected(engine, [divisorA!.id]);

    const restantes = engine.ramales.filter((r) => r.net === 'san' && r.tipo !== 'tributario');
    // Debe quedar RS1[0,10] + (RS3+RS2)[10,40] → 2 segmentos, partición B (x=10) conservada
    expect(restantes.length).toBe(2);

    const starts = restantes.map((r) => r.pts[0]);
    const ends = restantes.map((r) => r.pts[r.pts.length - 1]);
    const hasTenBoundary =
      ends.some((p) => Math.abs(p[0] - 10) < 0.5) && starts.some((p) => Math.abs(p[0] - 10) < 0.5);
    expect(hasTenBoundary).toBe(true);

    // Ningún ramal único abarcando todo [0,40] (no re-colapsado a un solo RS1)
    const spansWhole = restantes.some(
      (r) => Math.abs(r.pts[0][0] - 0) < 0.5 && Math.abs(r.pts[r.pts.length - 1][0] - 40) < 0.5,
    );
    expect(spansWhole).toBe(false);

    // El tributario B sigue vivo
    const tribB = engine.ramales.find(
      (r) => r.tipo === 'tributario' && Math.abs(r.pts[1][0] - 10) < 0.5,
    );
    expect(tribB).toBeDefined();
  });

  it('borrar el SEGUNDO tributario (B) fusiona RS1+RS3 y conserva la partición A en x=20', () => {
    const engine = makeEngine([R({ id: 'RS1' })], {
      tipoTramo: 'tributario',
      padreTributario: 'RS1',
    });
    engine.activeRamal = {
      net: 'san',
      tipo: 'tributario',
      padre: 'RS1',
      pts: [
        [20, 40],
        [20, 0],
      ],
    } as never;
    finishRamal(engine);
    engine.activeRamal = {
      net: 'san',
      tipo: 'tributario',
      padre: 'RS1',
      pts: [
        [10, 40],
        [10, 0],
      ],
    } as never;
    finishRamal(engine);

    const divisorB = engine.ramales.find(
      (r) => r.tipo === 'tributario' && Math.abs(r.pts[1][0] - 10) < 0.5 && r.pts[0][1] === 40,
    );
    expect(divisorB).toBeDefined();
    deleteSelected(engine, [divisorB!.id]);

    const restantes = engine.ramales.filter((r) => r.net === 'san' && r.tipo !== 'tributario');
    // RS1+RS3 → [0,20], RS2 [20,40] → 2 segmentos, partición A (x=20) conservada
    expect(restantes.length).toBe(2);
    const starts = restantes.map((r) => r.pts[0]);
    const ends = restantes.map((r) => r.pts[r.pts.length - 1]);
    const hasTwentyBoundary =
      ends.some((p) => Math.abs(p[0] - 20) < 0.5) && starts.some((p) => Math.abs(p[0] - 20) < 0.5);
    expect(hasTwentyBoundary).toBe(true);
    const spansWhole = restantes.some(
      (r) => Math.abs(r.pts[0][0] - 0) < 0.5 && Math.abs(r.pts[r.pts.length - 1][0] - 40) < 0.5,
    );
    expect(spansWhole).toBe(false);
    // El tributario A sigue vivo
    const tribA = engine.ramales.find(
      (r) => r.tipo === 'tributario' && Math.abs(r.pts[1][0] - 20) < 0.5,
    );
    expect(tribA).toBeDefined();
  });
});
