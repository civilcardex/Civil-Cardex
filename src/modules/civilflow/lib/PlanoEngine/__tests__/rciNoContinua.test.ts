import { describe, it, expect } from 'vitest';
import { handleLineDown } from '../PlanoEngineDrawing.ts';
import type { PlanoRamal } from '../PlanoState.ts';
import { mkRamal } from './ramalFixtures.ts';
import { makeStubEngine } from './engineTestKit.ts';

// rci NO continúa ramales al clicar sobre su extremo (ped. usuario): el trazo que conecta
// ramales paralelos debe nacer como RAMAL NUEVO (tramo propio del extractor), no como
// prolongación del primero. En las demás redes la continuación sigue igual.

const makeEngine = (net: string, ramales: PlanoRamal[]) =>
  makeStubEngine(ramales, {
    activeNet: net,
    conversores: true,
    snapToExisting: true,
    extra: {
      snapMode: true,
      snapAngle: (_x, _y, px, py) => ({ x: px, y: py }),
      _snapToSegment: () => null,
      _ventFirstSegDir: null,
      _netCounts: { [net]: { ramal: 1, tributario: 0 } },
    },
  });

describe('clic sobre el extremo de un ramal rci', () => {
  const base = mkRamal(
    'RRCI1',
    'rci',
    [
      [0, 0],
      [100, 0],
    ],
    { showLength: true, showName: true, showGuide: true },
  );

  it('en rci NO continúa: el trazo nace como ramal NUEVO (id indefinido)', () => {
    const engine = makeEngine('rci', [base]);
    handleLineDown(engine, 100, 0); // exactamente el extremo de RRCI1
    expect(engine.activeRamal).toBeTruthy();
    expect(engine.activeRamal!.id).toBeUndefined(); // si continuara, sería 'RRCI1'
    expect(engine.activeRamal!.pts[0]).toEqual([100, 0]);
    expect(base.pts).toHaveLength(2); // sin extensión del existente
  });

  it('en san SÍ continúa (comportamiento de las demás redes intacto)', () => {
    const san = mkRamal(
      'RS1',
      'san',
      [
        [0, 0],
        [100, 0],
      ],
      { showLength: true, showName: true, showGuide: true },
    );
    const engine = makeEngine('san', [san]);
    handleLineDown(engine, 100, 0);
    expect(engine.activeRamal!.id).toBe('RS1'); // continúa el existente (id heredado)
  });
});
