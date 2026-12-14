import { describe, it, expect } from 'vitest';
import { handleLineDown } from '../PlanoEngineDrawing.ts';
import type { PlanoBajante, PlanoRamal } from '../PlanoState.ts';
import { mkRamal } from './ramalFixtures.ts';
import { makeStubEngine } from './engineTestKit.ts';

/** Bajante con fantasma entrepisos: el LD_ (ramal desvio entrepisos) nace en él y termina
 *  en el anillo. El host del LD_ (id LD_<bajanteId>) vive en engine.bajantes (proyección). */
const makeEngine = (ramales: PlanoRamal[], bajantes: unknown[]) =>
  makeStubEngine(ramales, {
    bajantes: bajantes as PlanoBajante[],
    conversores: true,
    snapToExisting: true,
    extra: {
      snapMode: true,
      snapAngle: (_x, _y, px, py) => ({ x: px, y: py }),
      _snapToSegment: () => null,
      _ventFirstSegDir: null,
      _netCounts: { san: { ramal: 1, tributario: 1 } },
    },
  });

describe('clic sobre el extremo del LDesvio', () => {
  const host = { id: 'BAN1', code: 'BAN1', net: 'san', x: 50, y: 0, tipo: 'bajante' };
  // LD_: nace en el bajante [50,0], anillo en [80,30].
  const ld = mkRamal(
    'LD_BAN1',
    'san',
    [
      [50, 0],
      [80, 30],
    ],
    { showLength: true, showName: true, showGuide: true },
  );

  it('en el extremo del bajante NO continúa el LD: inicia un ramal nuevo (etiqueta propia)', () => {
    const engine = makeEngine([ld], [host]);
    handleLineDown(engine, 50, 0);
    expect(engine.activeRamal).toBeTruthy();
    // Sin id = trazo NUEVO (si continuara, activeRamal.id === 'LD_BAN1').
    expect(engine.activeRamal!.id).toBeUndefined();
    expect(engine.activeRamal!.pts[0]).toEqual([50, 0]);
  });

  it('en el extremo del anillo SÍ continúa el LD', () => {
    const engine = makeEngine([ld], [host]);
    handleLineDown(engine, 80, 30);
    expect(engine.activeRamal!.id).toBe('LD_BAN1');
  });

  it('LD huérfano (sin host en el piso) sigue continuable por su extremo libre', () => {
    const engine = makeEngine([ld], []);
    handleLineDown(engine, 80, 30);
    expect(engine.activeRamal!.id).toBe('LD_BAN1');
  });
});
