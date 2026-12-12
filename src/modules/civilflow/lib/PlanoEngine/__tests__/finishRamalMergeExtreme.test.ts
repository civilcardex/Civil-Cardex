import { describe, expect, it } from 'vitest';
import {
  tryMergeExtensionPorExtremo,
  mergeExtensionPorExtremoConFallback,
} from '../finishRamalMergeExtreme';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Ramal mínimo con los pts del caso (net san, Sanitaria, por defecto; los casos rci reasignan net). */
function ramal(id: string, pts: number[][], over: Partial<PlanoRamal> = {}): PlanoRamal {
  return { id, net: 'san', tipo: 'ramal', pts, ...over } as PlanoRamal;
}

/** Motor mínimo con el trazo activo entrante ya cargado; pxToM divide px/100, así una pasada de 12 px vale 0,12 m en los casos de tolerancia. */
function motor(ramales: PlanoRamal[], incoming: number[][]) {
  const eng = {
    ramales,
    bajantes: [],
    activeRamal: { pts: incoming, net: 'san', tipo: 'ramal', padre: null, totalL: 0 },
    _ramalDefaults: { diametro: '' },
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    render: () => {},
    pxToM: (n: number) => n / 100,
  };
  return eng as unknown as IPlanoEngineCore;
}

/** El merge por extremo extiende el ramal existente (punto nuevo en su extremo libre) y
 *  consume el trazo activo; el fallback devuelve false cuando no hay merge posible. */
describe('finishRamalMergeExtremo', () => {
  it('extiende el ramal existente por llegada a extremo y consume el trazo', () => {
    const existente = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motor(
      [existente],
      [
        [100, 0],
        [140, 0],
      ],
    );
    const ok = mergeExtensionPorExtremoConFallback(eng);
    expect(ok).toBe(true);
    expect(eng.activeRamal).toBeNull();
    expect(existente.pts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
    ]);
    expect(eng.selId).toBe('RS1');
  });

  it('rci: llegada a extremo con el otro extremo libre SÍ fusiona como continuación (ped. usuario)', () => {
    const existente = ramal('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    existente.net = 'rci';
    const eng = motor(
      [existente],
      [
        [100, 0],
        [140, 0],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(existente.pts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
    ]);
  });

  it('rci: vertical LARGO que pasa por extremos de otros ramales y termina en un extremo SÍ fusiona', () => {
    /* Orig. usuario 2026-12-10: la vertical cruza las puntas de dos laterales (quedan
     * 5 px pasadas de su línea) camino a la punta libre de RRCI7 — el cruce de lateral
     * no debe bloquear el ajuste a extremo (bloqueaba: la unión no se fusionaba). */
    const target = ramal('RRCI7', [
      [0, 100],
      [140, 100],
    ]);
    const lat1 = ramal('RRCI8', [
      [0, -50],
      [145, -50],
    ]);
    const lat2 = ramal('RRCI9', [
      [0, 50],
      [145, 50],
    ]);
    for (const r of [target, lat1, lat2]) r.net = 'rci';
    const eng = motor(
      [target, lat1, lat2],
      [
        [140, -100],
        [140, 105],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(eng.activeRamal).toBeNull();
    expect(target.pts).toEqual([
      [0, 100],
      [140, 100],
      [140, -100],
    ]);
    expect(eng.selId).toBe('RRCI7');
  });

  it('rci: vertical que pasa DOS laterales pasados y termina en una punta SÍ fusiona (zoom alto)', () => {
    /* A zoom 3 la tolerancia de fusión es 10 px: los laterales quedan pasados 15 px de
     * la línea — el cruce a mitad del vertical no debe bloquear el ajuste a extremo. */
    const target = ramal('RRCI7', [
      [0, 100],
      [140, 100],
    ]);
    const lat1 = ramal('RRCI8', [
      [0, -50],
      [155, -50],
    ]);
    const lat2 = ramal('RRCI9', [
      [0, 50],
      [155, 50],
    ]);
    for (const r of [target, lat1, lat2]) r.net = 'rci';
    const eng = motor(
      [target, lat1, lat2],
      [
        [140, -100],
        [140, 105],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    (eng as unknown as { zoom: number }).zoom = 3;
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(target.pts).toEqual([
      [0, 100],
      [140, 100],
      [140, -100],
    ]);
  });

  it('rci a zoom 3: overshoot de 12 px sobre la punta destino SÍ fusiona (tolerancia en metros)', () => {
    const target = ramal('RRCI26', [
      [-100, 80],
      [140, 80],
    ]);
    const lat1 = ramal('RRCI7', [
      [0, -50],
      [155, -50],
    ]);
    const lat2 = ramal('RRCI4', [
      [0, 50],
      [155, 50],
    ]);
    for (const r of [target, lat1, lat2]) r.net = 'rci';
    const eng = motor(
      [target, lat1, lat2],
      [
        [140, -100],
        [140, 92],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    (eng as unknown as { zoom: number }).zoom = 3;
    (eng.activeRamal as unknown as { totalL: number }).totalL = 1.92; // 192 px a 100 px/m
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(target.pts).toEqual([
      [-100, 80],
      [140, 80],
      [140, -100],
    ]);
  });

  it.each([false, true])(
    'rci: el extremo exacto tiene prioridad sobre otro extremo cercano (trazo invertido=%s)',
    (invertido) => {
      const cercano = ramal(
        'RRCI5',
        [
          [0, 18],
          [140, 18],
        ],
        { net: 'rci' },
      );
      const anfitrion = ramal(
        'RRCI9',
        [
          [140, -100],
          [140, 0],
        ],
        { net: 'rci' },
      );
      const puntos = [
        [50, 0],
        [140, 0],
      ];
      const eng = motor([cercano, anfitrion], invertido ? puntos.toReversed() : puntos);
      eng.activeRamal!.net = 'rci';

      expect(tryMergeExtensionPorExtremo(eng)).toBe(true);
      expect(eng.selId).toBe('RRCI9');
      expect(eng.ramales).toHaveLength(2);
      expect(anfitrion.pts).toEqual([
        [140, -100],
        [140, 0],
        [50, 0],
      ]);
      expect(cercano.pts).toEqual([
        [0, 18],
        [140, 18],
      ]);
    },
  );

  it('rci: un aterrizaje en el cuerpo conserva los tres brazos aunque quede cerca de una punta', () => {
    const anfitrion = ramal(
      'RRCI9',
      [
        [140, -100],
        [140, 15],
      ],
      { net: 'rci' },
    );
    const eng = motor(
      [anfitrion],
      [
        [50, 0],
        [140, 0],
      ],
    );
    eng.activeRamal!.net = 'rci';

    expect(tryMergeExtensionPorExtremo(eng)).toBe(false);
    expect(anfitrion.pts).toEqual([
      [140, -100],
      [140, 15],
    ]);
  });

  it('conserva los puntos existentes si el ramal se prolonga por su inicio', () => {
    const fijo = ramal(
      'RRCI1',
      [
        [100, 100],
        [300, 100],
      ],
      { net: 'rci' },
    );
    const vecino = ramal(
      'RRCI2',
      [
        [300, 100],
        [300, 200],
      ],
      { net: 'rci' },
    );
    const eng = motor(
      [fijo, vecino],
      [
        [108, 0],
        [100, 100],
      ],
    );
    eng.activeRamal!.net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(fijo.pts.slice(1)).toEqual([
      [100, 100],
      [300, 100],
    ]);
    expect(fijo.pts[0][0]).toBeCloseTo(100);
    expect(fijo.pts.at(-1)).toEqual(vecino.pts[0]);
  });

  it('rci: conector cuyo otro extremo toca otra red SÍ fusiona como continuación (como en AF)', () => {
    /* Ped. usuario 2026-12-09: la llegada a un extremo ajeno se extiende como en AF,
     * aunque el otro extremo apoye en otro ramal (la continuación termina en tee ahí). */
    const existente = ramal('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    existente.net = 'rci';
    const otro = ramal('RRCI2', [
      [140, -40],
      [140, 40],
    ]);
    otro.net = 'rci';
    const eng = motor(
      [existente, otro],
      [
        [100, 0],
        [140, 0],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(eng.ramales).toHaveLength(2); // sin ramal nuevo: RRCI1 extendido + el otro intacto
    expect(existente.pts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
    ]);
    expect(otro.pts).toEqual([
      [140, -40],
      [140, 40],
    ]);
  });
});
