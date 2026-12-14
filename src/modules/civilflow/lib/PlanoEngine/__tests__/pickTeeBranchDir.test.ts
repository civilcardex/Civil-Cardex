import { describe, it, expect } from 'vitest';
import { pickTeeBranchDir } from '../renderers/renderRamales.ts';
import type { PlanoRamal } from '../PlanoState.ts';
import { makeStubEngine } from './engineTestKit.ts';
import { ramalConDefaults } from './ramalFixtures.ts';

// pickTeeBranchDir debe elegir el lado de la rama hacia el ramal que cruza PERPENDICULARMENTE
// real, y NO debe dejarse engañar por segmentos colineales (stubs de división) que también tocan
// la unión.

const makeEngine = (ramales: PlanoRamal[]) =>
  makeStubEngine(ramales, {
    activeNet: 'af',
    extra: { _netCounts: { af: { ramal: 0, tributario: 0 } } },
  });

const baseR = ramalConDefaults({ net: 'af', pendiente: 0, bloqueado: true });
function makeRamal(id: string, pts: number[][], opts: Partial<PlanoRamal> = {}): PlanoRamal {
  return baseR({ id, label: id, pts, ...opts });
}

describe('pickTeeBranchDir — horizontal through ramal, vertical tributario', () => {
  it('points the branch DOWN when the tributario goes down (y+)', () => {
    // Ramal de paso: horizontal [0,0]->[20,0] (ownId). El tributario cruza la unión yendo hacia ABAJO.
    const engine = makeEngine([
      makeRamal('THROUGH', [
        [0, 0],
        [20, 0],
      ]),
      makeRamal('TRIB', [
        [20, 0],
        [20, 30],
      ]),
    ]);
    const { px, py } = pickTeeBranchDir(engine, 'THROUGH', 'af', [20, 0], 1, 0, 0, 1);
    // La rama debe alinearse con el tributario: (0,1) = ABAJO
    expect(Math.abs(px)).toBeLessThan(0.01);
    expect(py).toBeGreaterThan(0.99);
  });

  it('points the branch UP when the tributario goes up (y-)', () => {
    const engine = makeEngine([
      makeRamal('THROUGH', [
        [0, 0],
        [20, 0],
      ]),
      makeRamal('TRIB', [
        [20, 0],
        [20, -30],
      ]),
    ]);
    const { px, py } = pickTeeBranchDir(engine, 'THROUGH', 'af', [20, 0], 1, 0, 0, 1);
    expect(Math.abs(px)).toBeLessThan(0.01);
    expect(py).toBeLessThan(-0.99);
  });

  it('ignores a COLLINEAR split stub and still picks the tributario side', () => {
    // El stub de división continúa la línea horizontal desde la unión — toca el punto pero es
    // colineal con la dirección de paso, así que NO debe ganarle al tributario perpendicular.
    const engine = makeEngine([
      makeRamal('THROUGH', [
        [0, 0],
        [20, 0],
      ]),
      makeRamal('STUB', [
        [20, 0],
        [40, 0],
      ]),
      makeRamal('TRIB', [
        [20, 0],
        [20, -30],
      ]),
    ]);
    const { px, py } = pickTeeBranchDir(engine, 'THROUGH', 'af', [20, 0], 1, 0, 0, 1);
    expect(Math.abs(px)).toBeLessThan(0.01);
    expect(py).toBeLessThan(-0.99);
  });

  it('falls back to screen-up convention when no crossing ramal exists', () => {
    const engine = makeEngine([
      makeRamal('THROUGH', [
        [0, 0],
        [20, 0],
      ]),
    ]);
    const { px, py } = pickTeeBranchDir(engine, 'THROUGH', 'af', [10, 0], 1, 0, 0, 1);
    // Respaldo: arriba en pantalla = (0,-1)
    expect(Math.abs(px)).toBeLessThan(0.01);
    expect(py).toBeLessThan(-0.99);
  });
});
