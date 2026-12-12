import { makeEngine, capturarAlertas, terminarTrazo } from './rciJunctionFixtures.ts';
import { mkRamal } from './ramalFixtures.ts';
import { describe, it, expect } from 'vitest';

describe('rechazo posterior: los ajustes de punta se DESHACEN', () => {
  it('trazo con ángulo inválido: se rechaza sin dejar ajustes en la geometría', () => {
    const vertical = mkRamal(
      'RRCI1',
      'rci',
      [
        [50, 100],
        [50, 2],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([vertical]);
    const alerts = capturarAlertas(engine);
    // El segundo tramo gira 53° → rechazo por ángulo.
    terminarTrazo(engine, [
      [0, 0],
      [100, 0],
      [130, 40],
    ]);

    expect(alerts.some((a) => a.includes('Ángulo no recomendado'))).toBe(true);
    expect(engine.ramales).toHaveLength(1); // el trazo se retiró
    expect(vertical.pts).toEqual([
      [50, 100],
      [50, 2],
    ]);
  });
});
