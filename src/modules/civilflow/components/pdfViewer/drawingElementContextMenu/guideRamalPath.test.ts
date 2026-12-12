import { describe, it, expect } from 'vitest';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoGuideLine, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import { barrerCrucesUltimoSegmento } from '../../../lib/PlanoEngine/lineCrossings.ts';
import { aplicarSentidoRamalDesdeGuia, prepararRutaRamalDesdeGuia } from './guideRamalPath.ts';

// Caracterización de la preparación extraída de guideLineMenu (A-GUIDE): mismos valores
// que el bloque original, comparada por secuencia de contactos y resultado visible contra
// el barrido manual del último segmento (barrerCrucesUltimoSegmento, A-LINE).

function mkRamal(id: string, net: string, pts: [number, number][], piso = '1'): PlanoRamal {
  return {
    id,
    net,
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    piso,
  } as unknown as PlanoRamal;
}

function mkGuide(pts: [number, number][], net = 'af'): PlanoGuideLine {
  return { id: 'GL1', net, pts } as PlanoGuideLine;
}

function mkEngine(ramales: PlanoRamal[]): PlanoEngine {
  return {
    ramales,
    bajantes: [],
    zoom: 1,
    pxToM: (px: number) => px,
    nivelActual: { n: 1, label: 'P1', npt: 0 },
  } as unknown as PlanoEngine;
}

describe('prepararRutaRamalDesdeGuia', () => {
  it('cruce simple: el cruce queda al final, con su anfitrión y ángulo', () => {
    const eng = mkEngine([
      mkRamal('RAF1', 'af', [
        [0, 100],
        [200, 100],
      ]),
    ]);
    const prep = prepararRutaRamalDesdeGuia(
      eng,
      mkGuide([
        [50, 20],
        [50, 180],
      ]),
      'af',
      '1',
    );
    expect(prep.cruceEstricto?.ramalId).toBe('RAF1');
    expect(prep.cruceEstricto?.point).toEqual([50, 100]);
    expect(prep.host?.id).toBe('RAF1');
    expect(prep.hostAng).toBe(0);
    expect(prep.recorteInvalido).toBe(false);
    expect(prep.pts.at(-1)).toEqual([50, 100]);
  });

  it('roce vs llegada: sin cruce estricto, la punta a 12 px del cuerpo cuenta como llegada', () => {
    const eng = mkEngine([
      mkRamal('RAF1', 'af', [
        [140, -100],
        [140, 100],
      ]),
    ]);
    const prep = prepararRutaRamalDesdeGuia(
      eng,
      mkGuide([
        [0, 0],
        [128, 0],
      ]),
      'af',
      '1',
    );
    expect(prep.cruceEstricto).toBeNull();
    expect(prep.crossing?.point).toEqual([140, 0]);
    expect(prep.pts.at(-1)).toEqual([140, 0]);
  });

  it('la preparación no muta la guía viva ni los ramales (un rechazo posterior conserva el estado)', () => {
    const ramales = [
      mkRamal('RAF2', 'af', [
        [0, 50],
        [200, 50],
      ]),
      mkRamal('RAF1', 'af', [
        [0, 100],
        [200, 100],
      ]),
    ];
    const eng = mkEngine(ramales);
    const guide = mkGuide([
      [50, 20],
      [50, 180],
    ]);
    const antes = JSON.stringify({ pts: guide.pts, ramales });
    const prep = prepararRutaRamalDesdeGuia(eng, guide, 'af', '1');
    expect(JSON.stringify({ pts: guide.pts, ramales })).toBe(antes);
    // Los puntos devueltos son copia: tocarlos no toca la guía viva.
    expect(prep.pts[0]).not.toBe(guide.pts[0]);
    prep.pts[0][0] = 999;
    expect(guide.pts[0][0]).toBe(50);
  });

  it('divergencia guía vs manual (documentada, NO unificada): manual rechaza, guía recorta', () => {
    // Misma geometría por las dos rutas. Secuencia manual = orden candidatos × tramo
    // (motivo de detección 'cruce'); resultado guía = recorte en el primer cruce del
    // trazo orientado. Unificar ambas reglas es un cambio funcional aparte.
    const ramales = [
      mkRamal('RAF2', 'af', [
        [0, 50],
        [200, 50],
      ]),
      mkRamal('RAF1', 'af', [
        [0, 100],
        [200, 100],
      ]),
    ];
    const eng = mkEngine(ramales);
    const manual = barrerCrucesUltimoSegmento({
      segStart: [50, 20],
      segEnd: [50, 180],
      net: 'af',
      piso: '1',
      ramales,
    });
    expect(manual.motivoRechazo).toBe('cruce');
    expect(manual.contactos.map((c) => [c.ramal.id, c.punto])).toEqual([
      ['RAF2', [50, 50]],
      ['RAF1', [50, 100]],
    ]);

    const prep = prepararRutaRamalDesdeGuia(
      eng,
      mkGuide([
        [50, 20],
        [50, 180],
      ]),
      'af',
      '1',
    );
    // El cruce elegido es el más cercano a la punta (RAF1)…
    expect(prep.crossing?.ramalId).toBe('RAF1');
    // …pero el recorte corta en el primer cruce del trazo orientado (RAF2) y el ramal
    // nace ahí: la guía nunca se rechaza por el cruce intermedio.
    expect(prep.host?.id).toBe('RAF2');
    expect(prep.pts).toEqual([
      [50, 20],
      [50, 50],
    ]);
  });

  it('red rci: el roce previo desplaza el trazo a las puntas laterales (x=140 → x=148)', () => {
    const ramales = [
      mkRamal(
        'RRCI9',
        'rci',
        [
          [20, 0],
          [148, 0],
        ],
        '2',
      ),
      mkRamal(
        'RRCI8',
        'rci',
        [
          [20, 90],
          [148, 90],
        ],
        '2',
      ),
    ];
    const eng = mkEngine(ramales);
    const guide = mkGuide(
      [
        [140, -80],
        [140, 180],
      ],
      'rci',
    );
    const prep = prepararRutaRamalDesdeGuia(eng, guide, 'rci', '2');
    expect(prep.recorteInvalido).toBe(false);
    expect(prep.pts.some(([x]) => x === 148)).toBe(true);
    expect(guide.pts).toEqual([
      [140, -80],
      [140, 180],
    ]);
  });
});

describe('aplicarSentidoRamalDesdeGuia', () => {
  it('presión (af): voltea para salir de la unión y no vuelve a voltear', () => {
    const eng = mkEngine([
      mkRamal('RAF1', 'af', [
        [0, 100],
        [200, 100],
      ]),
    ]);
    const ramal = mkRamal('RAF2', 'af', [
      [50, 20],
      [50, 100],
    ]);
    aplicarSentidoRamalDesdeGuia(eng, ramal, 'af');
    expect(ramal.pts).toEqual([
      [50, 100],
      [50, 20],
    ]);
    aplicarSentidoRamalDesdeGuia(eng, ramal, 'af');
    expect(ramal.pts).toEqual([
      [50, 100],
      [50, 20],
    ]);
  });

  it('guía invertida en san (montante al final): voltea para drenar hacia la conexión', () => {
    const eng = mkEngine([
      mkRamal('RS1', 'san', [
        [0, 100],
        [200, 100],
      ]),
    ]);
    const ramal = mkRamal('RS2', 'san', [
      [50, 100],
      [50, 20],
    ]);
    aplicarSentidoRamalDesdeGuia(eng, ramal, 'san');
    expect(ramal.pts).toEqual([
      [50, 20],
      [50, 100],
    ]);
  });
});
