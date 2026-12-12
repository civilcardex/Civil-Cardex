import { describe, expect, it } from 'vitest';
import {
  cuerpoAtraviesaPunta,
  evaluarElegibilidadUnionExtremo,
  esPuntaLibre,
  terminaEnCuerpo,
  type ElegibilidadUnionExtremoEntrada,
} from '../mergeExtremeEligibility';
import type { PlanoRamal } from '../PlanoState.ts';

/** Elegibilidad pura de unión por extremo (sin motor): decide si el trazo entrante puede fusionarse con la punta libre de un anfitrión. Ej: entrante que termina en [100,0] contra anfitrión hasta [100,0] elige distancia 0. */

/** Ramal mínimo para la evaluación (solo lectura: la función no debe mutarlo). */
function ramal(id: string, pts: number[][], over: Partial<PlanoRamal> = {}): PlanoRamal {
  return { id, net: 'san', tipo: 'ramal', pts, ...over } as PlanoRamal;
}

/** Entrada base san (Sanitaria): entrante [100,0]→[140,0], piso '1' y zoom 1; cada caso sobrescribe solo lo que ejercita. */
function entrada(over: Partial<ElegibilidadUnionExtremoEntrada>): ElegibilidadUnionExtremoEntrada {
  return {
    ramales: [],
    bajantes: [],
    ptsEntrantes: [
      [100, 0],
      [140, 0],
    ],
    redEntrante: 'san',
    tipoEntrante: 'ramal',
    totalLEntrante: 0,
    zoom: 1,
    piso: '1',
    ...over,
  };
}

describe('evaluarElegibilidadUnionExtremo', () => {
  it('elige el extremo exacto y no muta la geometría original', () => {
    const host = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const eco = entrada({ ramales: [host] });
    const foto = JSON.stringify(eco.ramales);
    const r = evaluarElegibilidadUnionExtremo(eco);
    expect(r.candidato?.ramalAnfitrion.id).toBe('RS1');
    expect(r.candidato?.modo).toBe('nStart-eEnd');
    expect(r.candidato?.distancia).toBe(0);
    expect(r.candidato?.destinoLibre).toBe(true);
    expect(r.candidato?.puntaEntrante).toEqual([100, 0]);
    expect(r.candidato?.puntaAnfitrion).toEqual([100, 0]);
    expect(JSON.stringify(eco.ramales)).toBe(foto);
  });

  const casos: [string, number[][], number[][]][] = [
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
    ],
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
    ],
  ];
  it.each(casos)('cuatro orientaciones: %s se elige con distancia 0', (modo, hostPts, incPts) => {
    const host = ramal('RS1', hostPts);
    const r = evaluarElegibilidadUnionExtremo(entrada({ ramales: [host], ptsEntrantes: incPts }));
    expect(r.candidato?.modo).toBe(modo);
    expect(r.candidato?.distancia).toBe(0);
  });

  it('punta entrante sobre un bajante: sin candidato (laterales separados)', () => {
    const host = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const r = evaluarElegibilidadUnionExtremo(
      entrada({
        ramales: [host],
        bajantes: [{ id: 'BAN1', code: 'BAN1', x: 100, y: 0 }],
      }),
    );
    expect(r.candidato).toBeNull();
  });

  it('extremo anfitrión referenciado a un bajante: ese empalme no es admisible', () => {
    const host = ramal(
      'RS1',
      [
        [100, 0],
        [300, 0],
      ],
      { ini: 'BAN1' },
    );
    const r = evaluarElegibilidadUnionExtremo(
      entrada({
        ramales: [host],
        bajantes: [{ id: 'BAN1', code: 'BAN1', x: 999, y: 999 }],
      }),
    );
    expect(r.candidato).toBeNull();
  });

  // Preparación: el cercano queda a 18 px de la línea del entrante; RRCI9 toca justo su punta [140,0]. Debe ganar distancia 0, no el primero de la lista.
  it('rci: el extremo exacto gana sobre otro cercano aunque el trazo llegue invertido', () => {
    const cercano = ramal(
      'RRCI5',
      [
        [0, 18],
        [140, 18],
      ],
      { net: 'rci', piso: '1' },
    );
    const anfitrion = ramal(
      'RRCI9',
      [
        [140, -100],
        [140, 0],
      ],
      { net: 'rci', piso: '1' },
    );
    const r = evaluarElegibilidadUnionExtremo(
      entrada({
        ramales: [cercano, anfitrion],
        ptsEntrantes: [
          [50, 0],
          [140, 0],
        ],
        redEntrante: 'rci',
      }),
    );
    expect(r.esRci).toBe(true);
    expect(r.candidato?.ramalAnfitrion.id).toBe('RRCI9');
    expect(r.candidato?.modo).toBe('nEnd-eEnd');
    expect(r.candidato?.distancia).toBe(0);
  });

  it('rci: aterrizaje en el cuerpo junto a la punta no produce candidato', () => {
    const host = ramal(
      'RRCI9',
      [
        [140, -100],
        [140, 15],
      ],
      { net: 'rci', piso: '1' },
    );
    const r = evaluarElegibilidadUnionExtremo(
      entrada({
        ramales: [host],
        ptsEntrantes: [
          [50, 0],
          [140, 0],
        ],
        redEntrante: 'rci',
      }),
    );
    expect(r.candidato).toBeNull();
  });
});

describe('esPuntaLibre y cuerpoAtraviesaPunta', () => {
  it('punta compartida con el extremo de otro ramal no está libre', () => {
    const host = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const otro = ramal('RS2', [
      [100, 0],
      [100, 50],
    ]);
    expect(
      esPuntaLibre({
        ramales: [host, otro],
        ramal: host,
        punta: [100, 0],
        esRci: false,
        piso: '1',
      }),
    ).toBe(false);
    expect(
      esPuntaLibre({ ramales: [host, otro], ramal: host, punta: [0, 0], esRci: false, piso: '1' }),
    ).toBe(true);
    // Un EXTREMO coincidente no es un cuerpo atravesado.
    expect(
      cuerpoAtraviesaPunta({
        ramales: [host, otro],
        ramalDestino: host,
        punta: [100, 0],
        esRci: false,
        piso: '1',
      }),
    ).toBe(false);
  });

  it('cuerpo ajeno atravesando la punta por su interior: no libre y sí atraviesa', () => {
    const host = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const cruzado = ramal('RS2', [
      [100, -50],
      [100, 50],
    ]);
    expect(
      esPuntaLibre({
        ramales: [host, cruzado],
        ramal: host,
        punta: [100, 0],
        esRci: false,
        piso: '1',
      }),
    ).toBe(false);
    expect(
      cuerpoAtraviesaPunta({
        ramales: [host, cruzado],
        ramalDestino: host,
        punta: [100, 0],
        esRci: false,
        piso: '1',
      }),
    ).toBe(true);
  });
});

describe('terminaEnCuerpo', () => {
  it('sin cruce ni ancla en cuerpo: false', () => {
    const host = ramal(
      'RRCI1',
      [
        [0, 0],
        [100, 0],
      ],
      { net: 'rci', piso: '1' },
    );
    expect(
      terminaEnCuerpo({
        punta: [200, 0],
        anterior: [150, 0],
        ramales: [host],
        piso: '1',
        tolFin: 30,
      }),
    ).toBe(false);
  });

  it('lateral intermedio cruzado camino a la punta no bloquea (false)', () => {
    /* Vertical que pasa junto a la punta de un lateral (cruce a 5 px de su extremo) y
     * termina 5 px pasada la punta destino: el cruce intermedio no es llegada en tee. */
    const destino = ramal(
      'RRCI7',
      [
        [0, 100],
        [140, 100],
      ],
      { net: 'rci', piso: '1' },
    );
    const lateral = ramal(
      'RRCI9',
      [
        [0, 50],
        [145, 50],
      ],
      { net: 'rci', piso: '1' },
    );
    expect(
      terminaEnCuerpo({
        punta: [140, 105],
        anterior: [140, -100],
        ramales: [destino, lateral],
        piso: '1',
        tolFin: 30,
      }),
    ).toBe(false);
  });
});
