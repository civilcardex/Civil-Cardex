import { describe, expect, it } from 'vitest';
import { computeDesignRow } from '../waterRows/rowPhysics.ts';
import type { Tramo } from '../../context/tramosReducer';

// Spec: curva de Hunter (NTC 1500) y física de fila de la tabla de diseño AF/AC.
// La curva de Hunter y sus valores de referencia viven en hunterCurve.test.ts (sin duplicar).

describe('computeDesignRow — velocidad y pérdida de la fila', () => {
  const opts = [{ pulg: 0.75, nominal: '3/4"', dInt: 21 }];
  const params = {
    qprob: 0.346,
    diamOpts: opts,
    diamNomMap: {},
    diamIntMap: {},
    lookupFn: () => 0,
  };
  const t = {
    id: 't1',
    totalL: 10,
    diamDisPulg: 0.75,
    material: 'PVC-PR',
    accesorios: {},
  } as unknown as Tramo;

  it('V ≈ 1000 mm/s con 0.346 L/s en 21 mm', () => {
    const r = computeDesignRow(t, params);
    expect(r.Vmms).toBeGreaterThan(990);
    expect(r.Vmms).toBeLessThan(1010);
  });

  it('hfM en METROS (hfPct es m/km): 3/4" @1 m/s, 10 m → ≈0.58 m', () => {
    const r = computeDesignRow(t, params);
    expect(r.hfPct).toBeGreaterThan(55);
    expect(r.hfPct).toBeLessThan(60);
    expect(r.hfM).toBeGreaterThan(0.5);
    expect(r.hfM).toBeLessThan(0.65);
  });

  it('Lt = horizontal + vertical (+ Le de accesorios, vacíos aquí)', () => {
    const r = computeDesignRow({ ...t, Lv: 3 } as Tramo, params);
    expect(r.Lt).toBe(13);
  });
});
