import { describe, expect, it } from 'vitest';
import {
  construirUnionExtremo,
  type ConstruccionUnionExtremoEntrada,
} from '../mergeExtremeOrientation';
import type { ModoUnionExtremo } from '../mergeExtremeEligibility';

/** Orientación pura de la unión por extremo (sin motor): ordena pts de anfitrión y entrante y reparte accesorios sin mutar la entrada. Ej: en mismo-extremo el entrante se revierte en copia. */

/** Entrada base nStart-eEnd: anfitrión [0,0]→[100,0] y entrante [100,0]→[180,0]; cada caso cambia modo y pts. */
function entrada(over: Partial<ConstruccionUnionExtremoEntrada>): ConstruccionUnionExtremoEntrada {
  return {
    modo: 'nStart-eEnd',
    ptsEntrantes: [
      [100, 0],
      [180, 0],
    ],
    ptsAnfitrion: [
      [0, 0],
      [100, 0],
    ],
    entrante: {},
    esRci: false,
    ...over,
  };
}

describe('construirUnionExtremo: orientación de puntos', () => {
  const casos: [ModoUnionExtremo, number[][], number[][], string, number[][]][] = [
    [
      'nStart-eEnd',
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [180, 0],
      ],
      'nStart-eEnd',
      [
        [0, 0],
        [100, 0],
        [180, 0],
      ],
    ],
    [
      'nEnd-eStart',
      [
        [100, 0],
        [300, 0],
      ],
      [
        [20, 0],
        [100, 0],
      ],
      'nEnd-eStart',
      [
        [20, 0],
        [100, 0],
        [300, 0],
      ],
    ],
    [
      'nStart-eStart',
      [
        [100, 0],
        [300, 0],
      ],
      [
        [100, 0],
        [20, 0],
      ],
      'nEnd-eStart',
      [
        [20, 0],
        [100, 0],
        [300, 0],
      ],
    ],
    [
      'nEnd-eEnd',
      [
        [0, 0],
        [100, 0],
      ],
      [
        [180, 0],
        [100, 0],
      ],
      'nStart-eEnd',
      [
        [0, 0],
        [100, 0],
        [180, 0],
      ],
    ],
  ];
  for (const [modo, host, inc, eff, merged] of casos)
    it(modo + ' → efectivo ' + eff + ' con el flujo del anfitrión intacto', () => {
      const plan = construirUnionExtremo(entrada({ modo, ptsAnfitrion: host, ptsEntrantes: inc }));
      expect(plan?.effMode).toBe(eff);
      expect(plan?.mergedPts).toEqual(merged);
      expect(plan?.junctionIdx).toBe(1);
    });

  it('mismo-extremo: effInc es copia revertida, el entrante original queda igual', () => {
    const inc = [
      [100, 0],
      [20, 0],
    ];
    const plan = construirUnionExtremo(
      entrada({
        modo: 'nStart-eStart',
        ptsAnfitrion: [
          [100, 0],
          [300, 0],
        ],
        ptsEntrantes: inc,
      }),
    );
    expect(plan?.effInc).toEqual([
      [20, 0],
      [100, 0],
    ]);
    expect(plan?.effInc).not.toBe(inc);
    expect(inc).toEqual([
      [100, 0],
      [20, 0],
    ]);
  });

  it('trazado resultante con menos de 2 puntos: null', () => {
    expect(
      construirUnionExtremo(entrada({ ptsAnfitrion: [[0, 0]], ptsEntrantes: [[0, 0]] })),
    ).toBeNull();
  });
});

describe('construirUnionExtremo: mapa de accesorios', () => {
  it('nEnd-eStart: el accMed del anfitrión se reindexa y su accesorioInicio va a la unión', () => {
    const accHost = { accMed1: 'valvula' };
    const plan = construirUnionExtremo(
      entrada({
        modo: 'nEnd-eStart',
        ptsEntrantes: [
          [20, 0],
          [100, 0],
        ],
        ptsAnfitrion: [
          [100, 0],
          [200, 0],
          [300, 0],
        ],
        accMedAnfitrion: accHost,
        accesorioInicioAnfitrion: 'junHost',
        entrante: { accesorioFin: 'junEntrante' },
      }),
    );
    expect(plan?.accMedNuevo).toEqual({ accMed1: 'junHost', accMed2: 'valvula' });
    expect(plan?.limpiarLado).toBe('ini');
    // El mapa original del anfitrión no se muta al construir el plan.
    expect(accHost).toEqual({ accMed1: 'valvula' });
    expect(plan?.extremoLejano.lado).toBe('ini');
    expect(plan?.extremoLejano.accesorio).toBeUndefined();
  });

  it('nStart-eEnd: accesorioFin del anfitrión va a la unión y limpiarLado es fin', () => {
    const plan = construirUnionExtremo(
      entrada({ accesorioFinAnfitrion: 'teeHost', entrante: { accesorioInicio: 'junEntrante' } }),
    );
    // La unión ya quedó ocupada por el del anfitrión: el del entrante no la pisa.
    expect(plan?.accMedNuevo.accMed1).toBe('teeHost');
    expect(plan?.limpiarLado).toBe('fin');
  });

  it('accesorio del entrante en la unión ocupa el vértice si está libre', () => {
    const plan = construirUnionExtremo(entrada({ entrante: { accesorioInicio: 'junEntrante' } }));
    expect(plan?.accMedNuevo.accMed1).toBe('junEntrante');
    expect(plan?.limpiarLado).toBeNull();
  });

  it('accMed del entrante viaja a su vértice en modo directo y en modo revertido', () => {
    const directo = construirUnionExtremo(
      entrada({
        ptsEntrantes: [
          [100, 0],
          [140, 0],
          [180, 0],
        ],
        entrante: { accMed: { accMed1: 'rocMed' } },
      }),
    );
    expect(directo?.mergedPts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
      [180, 0],
    ]);
    expect(directo?.accMedNuevo.accMed2).toBe('rocMed');

    const revertido = construirUnionExtremo(
      entrada({
        modo: 'nEnd-eEnd',
        ptsEntrantes: [
          [180, 0],
          [140, 0],
          [100, 0],
        ],
        entrante: { accMed: { accMed1: 'rocMed' } },
      }),
    );
    expect(revertido?.mergedPts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
      [180, 0],
    ]);
    expect(revertido?.accMedNuevo.accMed2).toBe('rocMed');
  });

  it.each([
    // [modo, lado destino en el anfitrión, accesorio origen en el entrante, diámetro origen]
    // En los modos revertidos el lado destino (por el modo efectivo) y el origen difieren:
    // nEnd-eEnd trae el accesorioInicio del entrante al fin del anfitrión (caso H-02 de dragUpT).
    ['nStart-eEnd', 'fin', 'accFin', 'dFin'],
    ['nEnd-eStart', 'ini', 'accIni', 'dIni'],
    ['nStart-eStart', 'ini', 'accFin', 'dFin'],
    ['nEnd-eEnd', 'fin', 'accIni', 'dIni'],
  ] as const)('extremo lejano en %s: lado %s con sus campos de origen', (modo, lado, acc, diam) => {
    const host = modo.endsWith('eStart')
      ? [
          [100, 0],
          [300, 0],
        ]
      : [
          [0, 0],
          [100, 0],
        ];
    const incPorModo: Record<string, number[][]> = {
      'nStart-eEnd': [
        [100, 0],
        [180, 0],
      ],
      'nEnd-eStart': [
        [20, 0],
        [100, 0],
      ],
      'nStart-eStart': [
        [100, 0],
        [20, 0],
      ],
      'nEnd-eEnd': [
        [180, 0],
        [100, 0],
      ],
    };
    const plan = construirUnionExtremo(
      entrada({
        modo,
        ptsAnfitrion: host,
        ptsEntrantes: incPorModo[modo],
        entrante: {
          accesorioInicio: 'accIni',
          accesorioFin: 'accFin',
          diametroInicio: 'dIni',
          diametroFin: 'dFin',
        },
      }),
    );
    expect(plan?.extremoLejano.lado).toBe(lado);
    expect(plan?.extremoLejano.accesorio).toBe(acc);
    expect(plan?.extremoLejano.diametro).toBe(diam);
  });
});

describe('construirUnionExtremo: quiebre rci', () => {
  it('en rci el lado saliente se acomoda a 90° exacto; fuera de rci no se toca', () => {
    const base = entrada({
      ptsEntrantes: [
        [100, 0],
        [104, 40],
      ],
    });
    const rci = construirUnionExtremo({ ...base, esRci: true });
    expect(rci?.objetivoBend).toBe(90);
    expect(rci?.mergedPts[2][0]).toBeCloseTo(100, 6);
    expect(rci?.mergedPts[2][1]).toBeCloseTo(Math.hypot(4, 40), 6);

    const san = construirUnionExtremo(base);
    expect(san?.objetivoBend).toBe(0);
    expect(san?.mergedPts[2]).toEqual([104, 40]);
  });
});
