import { makeEngine, capturarAlertas, terminarTrazo } from './rciJunctionFixtures.ts';
import { mkRamal } from './ramalFixtures.ts';
import { describe, it, expect } from 'vitest';
import { handleLineDown } from '../PlanoEngineDrawing.ts';

describe('cruce en vivo rci cerca de una punta', () => {
  it('cruza a 2 px de la punta final: NO alerta y el punto se agrega', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 198, 50);
    handleLineDown(engine, 198, -50); // cruza el cuerpo en [198,0], a 2 px de la punta [200,0]

    expect(alerts).toEqual([]);
    expect(engine.activeRamal!.pts).toHaveLength(2);
  });

  it('cruza a 2 px de la punta inicial: tampoco alerta', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 2, 50);
    handleLineDown(engine, 2, -50);

    expect(alerts).toEqual([]);
    expect(engine.activeRamal!.pts).toHaveLength(2);
  });

  it('cruza a 5 px de la punta: SIGUE alertando y no agrega el tramo', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 195, 50);
    handleLineDown(engine, 195, -50); // a 5 px de la punta: fuera de la tolerancia de 3
    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(true);
    expect(engine.activeRamal!.pts).toHaveLength(1);
  });
});

describe('punta ajena junto al cuerpo: el trazo nuevo se desplaza, la ajena no se mueve', () => {
  it('a 2 px del cuerpo: la punta ajena queda donde estaba y el nuevo la roza y se parte', () => {
    const vertical = mkRamal(
      'RRCI1',
      'rci',
      [
        [150, 100],
        [150, 2],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([vertical]);
    const alerts = capturarAlertas(engine);
    terminarTrazo(engine, [
      [0, 0],
      [300, 0],
    ]);

    expect(alerts).toEqual([]);
    // La punta ajena NO se movió en silencio...
    expect(vertical.pts).toEqual([
      [150, 100],
      [150, 2],
    ]);
    // ...pero el trazo nuevo sí se desplazó para pasar por ella: ganó el vértice ahí y
    // autoSplit lo partió (la tee se forma y se dibuja).
    expect(engine.ramales.length).toBe(3);
    expect(engine.ramales.some((r) => r.mergesFrom)).toBe(true);
    expect(engine.ramales.some((r) => r.pts.some((p) => p[0] === 150 && p[1] === 2))).toBe(true);
  });
});
