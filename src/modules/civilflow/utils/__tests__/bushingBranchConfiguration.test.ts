import { describe, it, expect } from 'vitest';
import { calcularBushing } from '../accessoriesTable/bushing.ts';
import { registrar, veces, ramal, bajante } from './bushingTestHelpers.ts';

describe('calcularBushing · configuración de ramales conectados al bajante', () => {
  it('dos ramales del mismo Ø: Y doble + 2 codos 45° + UN bushing por la especificación', () => {
    const { calls, addAcc } = registrar();
    const r1 = ramal({
      id: 'RS1',
      pts: [
        [0, 0],
        [-50, 0],
      ],
    });
    const r2 = ramal({
      id: 'RS2',
      pts: [
        [0, 0],
        [50, 0],
      ],
    });
    const { bajanteBushing } = calcularBushing(
      'san',
      [bajante()],
      [r1, r2],
      [],
      [],
      [],
      {},
      {},
      [],
      {},
      addAcc,
    );
    expect(veces(calls, '2"×4"', 'codo45rc')).toBe(2);
    // dato: compactYeeDiam deduplica brazos iguales → la Y doble sale "2"×4"" (no "2"×2"×4"")
    expect(veces(calls, '2"×4"', 'yeeDoble')).toBe(1);
    expect(bajanteBushing).toEqual({ '4_2': 1 });
  });

  it('3 o más ramales conectados: el bajante se salta (no hay pieza que lo resuelva)', () => {
    const { calls, addAcc } = registrar();
    const r1 = ramal({
      id: 'RS1',
      pts: [
        [0, 0],
        [-50, 0],
      ],
    });
    const r2 = ramal({
      id: 'RS2',
      pts: [
        [0, 0],
        [50, 0],
      ],
    });
    const r3 = ramal({
      id: 'RS3',
      pts: [
        [0, 0],
        [0, -50],
      ],
    });
    const res = calcularBushing(
      'san',
      [bajante()],
      [r1, r2, r3],
      [],
      [],
      [],
      {},
      {},
      [],
      {},
      addAcc,
    );
    expect(res.bajanteAutoPts).toEqual([]);
    expect(calls).toEqual([]);
  });
});
