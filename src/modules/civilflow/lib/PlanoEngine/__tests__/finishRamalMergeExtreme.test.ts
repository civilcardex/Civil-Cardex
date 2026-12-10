import { describe, expect, it, vi } from 'vitest';
import {
  tryMergeExtensionPorExtremo,
  mergeExtensionPorExtremoConFallback,
} from '../finishRamalMergeExtreme';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Ramal san horizontal. */
function ramal(id: string, pts: number[][], over: Partial<PlanoRamal> = {}): PlanoRamal {
  return { id, net: 'san', tipo: 'ramal', pts, ...over } as PlanoRamal;
}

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

  it('rci: entrante con desviaciones previas de pocos grados fusiona sin revertir por ángulo', () => {
    /* La guía/dibujo libre deja segmentos a 96° (desviación de 6°): el quiebre se
     * acomoda a 90° y la fusión se acepta — antes el chequeo completo revertía con
     * «Ángulo no recomendado» y el ramal nacía separado (orig. usuario). */
    const target = ramal('RRCI26', [
      [-100, 80],
      [140, 80],
    ]);
    target.net = 'rci';
    const eng = motor(
      [target],
      [
        [146, -100],
        [139, -38],
        [146, 24],
        [146, 80],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    (eng.activeRamal as unknown as { totalL: number }).totalL = 1.92;
    const alerta = vi.fn();
    (eng as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = alerta;
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(alerta).not.toHaveBeenCalledWith('Ángulo no recomendado', expect.any(String));
    expect(target.pts[1]).toEqual([140, 80]);
  });

  it('rci: el quiebre se acomoda a 90° exacto (la vertical torcida se endereza al fusionar)', () => {
    /* Horizontal RRCI2 hasta [100,0]; llega la vertical torcida [100,0]→[104,40] (~84°):
     * al fusionar como continuación, el lado saliente gira rígido a 90° exacto. */
    const existente = ramal('RRCI2', [
      [0, 0],
      [100, 0],
    ]);
    existente.net = 'rci';
    const eng = motor(
      [existente],
      [
        [100, 0],
        [104, 40],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(existente.pts).toHaveLength(3);
    expect(existente.pts[2][0]).toBeCloseTo(100, 6);
    expect(existente.pts[2][1]).toBeCloseTo(Math.hypot(4, 40), 6);
  });

  it('rci: llegada a unos px de la punta y torcida — fusiona, empalma exacto y acomoda a 90°', () => {
    /* Como en el dibujo real (RRCI13): la vertical llega a 4 px del extremo del horizontal
     * y torcida (~87°): con la tolerancia de snap de AF (30/zoom) fusiona, el empalme queda
     * en el extremo exacto del anfitrión y el lado saliente gira a 90° exacto. */
    const existente = ramal('RRCI1', [
      [0, 0],
      [200, 0],
    ]);
    existente.net = 'rci';
    const eng = motor(
      [existente],
      [
        [208, 150],
        [204, 0],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(eng.ramales).toHaveLength(1);
    expect(existente.pts).toHaveLength(3);
    expect(existente.pts[1]).toEqual([200, 0]);
    expect(existente.pts[2][0]).toBeCloseTo(200, 6);
    expect(existente.pts[2][1]).toBeCloseTo(Math.hypot(8, 150), 6);
    expect(existente.accMed?.accMed1).toBe('codo90rc');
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

  it('extremo sobre un bajante: NO mergea (laterales separados del Y doble)', () => {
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
    (eng as unknown as { bajantes: unknown[] }).bajantes = [
      { id: 'BAN1', code: 'BAN1', x: 100, y: 0 },
    ];
    const ok = tryMergeExtensionPorExtremo(eng);
    expect(ok).toBe(false);
    expect(existente.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
  });

  it('trazo con id (edición de existente) no entra al merge', () => {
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
    (eng.activeRamal as { id?: string }).id = 'RS9';
    const ok = tryMergeExtensionPorExtremo(eng);
    expect(ok).toBe(false);
  });

  it('excepción dentro del merge cae al fallback (false, sin lanzar)', () => {
    const eng = motor(
      [
        ramal('RS1', [
          [0, 0],
          [100, 0],
        ]),
      ],
      [
        [100, 0],
        [140, 0],
      ],
    );
    // ramales sin pts rompe el camino interno — el catch del wrapper lo absorbe.
    (eng as unknown as { ramales: unknown[] }).ramales = [{}];
    expect(() => mergeExtensionPorExtremoConFallback(eng)).not.toThrow();
  });

  it('rci nStart-eEnd: el extremo lejano del entrante pasa al fin del anfitrión y el de unión a accMed', () => {
    /* Un rociador guardado en accesorioFin del entrante (no en accMed) desaparecía
     * al fusionar: ahora el extremo superviviente se construye desde su origen. */
    const host = ramal(
      'RRCI1',
      [
        [0, 0],
        [100, 0],
      ],
      { net: 'rci' },
    );
    const eng = motor(
      [host],
      [
        [100, 0],
        [180, 0],
      ],
    );
    eng.activeRamal!.net = 'rci';
    Object.assign(eng.activeRamal as object, {
      accesorioFin: 'rociador',
      diametroFin: '3/4"',
      aparatoFin: 'ROC-1',
      sifonLabelFin: [5, 6],
      extremosEtiquetas: { fin: [7, 8] },
      accesorioInicio: 'junAcc',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(host.accesorioFin).toBe('rociador');
    expect(host.diametroFin).toBe('3/4"');
    expect(host.aparatoFin).toBe('ROC-1');
    expect(host.sifonLabelFin).toEqual([5, 6]);
    expect(host.extremosEtiquetas?.fin).toEqual([7, 8]);
    expect(host.accMed?.accMed1).toBe('junAcc');
  });

  it('rci nEnd-eStart: el extremo lejano del entrante pasa al inicio del anfitrión', () => {
    const host = ramal(
      'RRCI1',
      [
        [100, 0],
        [300, 0],
      ],
      { net: 'rci' },
    );
    const eng = motor(
      [host],
      [
        [20, 0],
        [100, 0],
      ],
    );
    eng.activeRamal!.net = 'rci';
    Object.assign(eng.activeRamal as object, {
      accesorioInicio: 'rociadorIni',
      diametroInicio: '1"',
      aparatoInicio: 'ROC-2',
      sifonLabelIni: [9, 10],
      extremosEtiquetas: { ini: [13, 14] },
      accesorioFin: 'junFin',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(host.pts).toEqual([
      [20, 0],
      [100, 0],
      [300, 0],
    ]);
    expect(host.accesorioInicio).toBe('rociadorIni');
    expect(host.diametroInicio).toBe('1"');
    expect(host.aparatoInicio).toBe('ROC-2');
    expect(host.sifonLabelIni).toEqual([9, 10]);
    expect(host.extremosEtiquetas?.ini).toEqual([13, 14]);
    expect(host.accMed?.accMed1).toBe('junFin');
  });

  it('san con quiebre inválido: la reversión restaura también los extremos transferidos', () => {
    const host = ramal(
      'RS1',
      [
        [0, 0],
        [100, 0],
      ],
      {
        accesorioFin: 'anfitrionFin',
        diametroFin: '2"',
      },
    );
    const eng = motor(
      [host],
      [
        [100, 0],
        [140, 80],
      ],
    );
    Object.assign(eng.activeRamal as object, {
      accesorioFin: 'rociador',
      diametroFin: '3/4"',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(false);
    expect(host.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
    expect(host.accesorioFin).toBe('anfitrionFin');
    expect(host.diametroFin).toBe('2"');
  });
});
