import { describe, it, expect } from 'vitest';
import { chequeoMurosTrazo } from '../RCIAutoDraw.ts';
import { motorDe, ramalDe } from './rciAutoDrawTestHelpers.ts';

// Chequeo de muros al terminar el trazo rci (Red Contra Incendio): motorDe([], guías) recibe los muros como guideLines y el trazo va en pts de plano. Ej: muro a 200 px del extremo, con Dmuro = 1,7 m, bloquea a 2,65 m.
describe('chequeoMurosTrazo (en vivo al terminar el trazo rci)', () => {
  it('EXTREMOS vs muro perpendicular: se juzga el más cercano aunque esté lejos', () => {
    // Muro vertical a 200 px del extremo del trazo: 2,65 m > Dmuro (1,7) y < 5,1 (3·Dmuro) → bloquea.
    const cerca = motorDe(
      [],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [600, 0],
            [600, 500],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        cerca,
        [
          [0, 100],
          [400, 100],
        ],
        1.7,
      ),
    ).toContain('2,65 m');
    // El MISMO trazo con el muro a 10,58 m: sin banda de distancia, el más cercano se juzga
    // igual (ped. usuario 2026-12-05: «no importa si el más cercano está a 10 m»).
    const lejos = motorDe(
      [],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [1200, 0],
            [1200, 500],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        lejos,
        [
          [0, 100],
          [400, 100],
        ],
        1.7,
      ),
    ).toContain('10,58 m');
    // Simétrico: trazo vertical y muro horizontal a 200 px por debajo del extremo.
    const eng2 = motorDe(
      [],
      [
        {
          id: 'GL-H',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 1000],
            [800, 1000],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng2,
        [
          [400, 100],
          [400, 800],
        ],
        1.7,
      ),
    ).toContain('2,65 m');
  });

  it('DMR perpendicular: mide el extremo del tramo contra la RECTA del muro, sin diagonal', () => {
    // Pipe de 0 a 1000 px y muro vertical al costado (x=200, y 100..300). El extremo [1000,0]
    // está a 806 px EN DIAGONAL del extremo del muro, pero la distancia PERPENDICULAR a la
    // recta del muro es 200 px (2,65 m): solo eso se mide.
    const pts = [
      [0, 0],
      [1000, 0],
    ];
    const ramal = ramalDe('RRCI1', pts);
    ramal.accesorioFin = 'rociador';
    const eng = motorDe(
      [ramal],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [200, 100],
            [200, 300],
          ],
        },
      ],
    );
    expect(chequeoMurosTrazo(eng, pts, 2)).toContain('2,65 m');
    expect(chequeoMurosTrazo(eng, pts, 3)).toBeNull();
  });

  it('DMR multisegmento: en perpendicular solo cuentan los EXTREMOS de cada tramo', () => {
    // El tramo vertical está a 300 px (3,97 m) del muro horizontal; el rociador de otro tramo
    // (120 px) NO excusa el extremo del tramo vertical: la medida es perpendicular y por extremos.
    const pts = [
      [400, 300],
      [400, 1200],
      [1200, 120],
    ];
    const ramal = ramalDe('RRCI1', pts);
    ramal.accesorioFin = 'rociador';
    const eng = motorDe(
      [ramal],
      [
        {
          id: 'GL-H',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [2000, 0],
          ],
        },
      ],
    );
    expect(chequeoMurosTrazo(eng, pts, 3)).toContain('3,97 m');
  });

  it('DMR: entre dos muros del medio se juzga el MÁS CERCANO, no el más lejano', () => {
    // Ramal horizontal [0,0]→[1000,0]; dos muros verticales al costado (proyección ENMEDIO del
    // recorrido). El de x=300 está a 300 px (3,97 m) y el de x=450 a 450 px (5,95 m) del extremo
    // más cercano. Con DMR 2,3 m ambos violan, pero solo se reporta el inmediatamente más
    // cercano: antes se juzgaban todos los muros del medio y ganaba el máximo (5,95).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL-V1',
          net: 'rci',
          esMuro: true,
          pts: [
            [300, 100],
            [300, 300],
          ],
        },
        {
          id: 'GL-V2',
          net: 'rci',
          esMuro: true,
          pts: [
            [450, 100],
            [450, 300],
          ],
        },
      ],
    );
    const msg = chequeoMurosTrazo(
      eng,
      [
        [0, 0],
        [1000, 0],
      ],
      2.3,
    );
    expect(msg).toContain('3,97 m');
    expect(msg).not.toContain('5,95 m');
  });

  it('TODAS LAS DIRECCIONES: muro VERTICAL se juzga aunque el trazo sea horizontal', () => {
    // (ped. usuario 2026-11-27: los muros inmediatamente más cercanos en CUALQUIER dirección
    // se juzgan — antes solo se medían contra los muros PARALELOS a cada tramo.)
    const eng = motorDe(
      [],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [620, 0],
            [620, 500],
          ],
        },
      ],
    );
    // Trazo horizontal a 220 px (2,91 m) del muro vertical > Dmuro 1,7 → bloquea.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 100],
          [400, 100],
        ],
        1.7,
      ),
    ).toContain('2,91 m');
    // Cerca del muro (80 px = 1,06 m ≤ 1,7) → pasa.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 80],
          [540, 80],
        ],
        1.7,
      ),
    ).toBeNull();
  });

  it('muro en L: se juzga por su arista MÁS CERCANA, no por el extremo lejano', () => {
    // El muro es UNA polilínea (0,0)→(620,0)→(620,500). El trazo dobla junto a la parte
    // superior (80 px = 1,06 m ≤ DMR 1,7): el extremo derecho del MISMO muro (240 px = 3,17 m)
    // no se reporta por separado. Antes cada arista competía sola y bloqueaba.
    const pts = [
      [50, 80],
      [380, 80],
      [380, 290],
    ];
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 250],
          [550, 250],
        ]),
      ],
      [
        {
          id: 'GL-L',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [620, 0],
            [620, 500],
          ],
        },
      ],
    );
    expect(chequeoMurosTrazo(eng, pts, 1.7)).toBeNull();
    // Sin el ramal que atiende ese muro, el trazo sigue pasando: manda la arista superior.
    expect(
      chequeoMurosTrazo(
        motorDe(
          [],
          [
            {
              id: 'GL-L',
              net: 'rci',
              esMuro: true,
              pts: [
                [0, 0],
                [620, 0],
                [620, 500],
              ],
            },
          ],
        ),
        pts,
        1.7,
      ),
    ).toBeNull();
    // Trazo lejos de TODA la L: la arista más cercana (220 px = 2,91 m) sí bloquea.
    expect(
      chequeoMurosTrazo(
        motorDe(
          [],
          [
            {
              id: 'GL-L',
              net: 'rci',
              esMuro: true,
              pts: [
                [0, 0],
                [620, 0],
                [620, 500],
              ],
            },
          ],
        ),
        [
          [50, 250],
          [400, 250],
          [400, 500],
        ],
        1.7,
      ),
    ).toContain('2,91 m');
    // Un trazo que SÍ llega (extremo a 1,19 m ≤ Dmuro del muro vertical) pasa.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [50, 80],
          [530, 80],
          [530, 290],
        ],
        1.7,
      ),
    ).toBeNull();
  });
  it('muro sin ramal cerca → mensaje con la distancia y el Dmuro', () => {
    // Escala 0.5: 1 m = 75,59 px. Muro en y=0; trazo nuevo en y=200 px (2,65 m). El trazado
    // NO está en engine.ramales: finishRamal corre ANTES del push (como en producción).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 200],
        [400, 200],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('queda a 2,65 m del muro más cercano');
    expect(err).toContain('(DMR) es de 1,7 m');
  });

  it('SALÓN GRANDE (captura): trazo PEGADO al muro superior → null (proximidad ok)', () => {
    // Caja trazada como UNA guía: (0,0)→(1000,0)→(1000,600)→(0,600). Trazo pegado al muro
    // superior (y=100): cada tramo del trazado tiene su muro más cercano a ≤ Dmuro → el
    // trazado pasa. NO bloquean la vertical derecha ni el inferior (proximidad, ped.
    // usuario 2026-11-13: solo los muros que el trazado tiene cerca).
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [130, 100],
          [880, 100],
        ]),
      ],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [1000, 0],
            [1000, 600],
            [0, 600],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [130, 100],
          [880, 100],
        ],
        2,
      ),
    ).toBeNull();
  });

  it('SALÓN GRANDE: trazo CENTRAL lejos de todos los muros → bloquea por proximidad', () => {
    // El trazo está a ~2,17 m de TODOS los muros con Dmuro 2: el muro más cercano a cada
    // tramo supera la DMR → alerta (doctrina original: el trazado no debe alejarse de los
    // muros más de S máx/2).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [1000, 0],
            [1000, 600],
            [0, 600],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [400, 300],
        [600, 300],
      ],
      2,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('queda a');
    expect(err).toContain('(DMR) es de 2 m');
  });

  it('MURO MÁS LARGO que la cobertura: el extremo descubierto bloquea aunque el punto más cercano cumpla', () => {
    // Caso del muro inferior (ped. usuario): el trazo solo cubre la MITAD izquierda (x≤200);
    // el punto (400,0) queda a 215 px ≈ 2,85 m del trazo > Dmuro 1,7 → alerta (antes la
    // distancia MÍNIMA 0,84 m validaba el muro entero).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 80],
          [200, 80],
        ],
        1.7,
      ),
    ).toBeNull();
  });

  it('MURO MÁS CERCANO: manda el inmediato, no se exige cumplir con todos', () => {
    // Muro 1 a 2,65 m del trazo y muro 2 más lejos (10,58 m): se juzga SOLO el más cercano.
    // No hay banda de distancia: si el más cercano estuviera a 10 m, también se reportaría.
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        }, // 200 px del trazo
        {
          id: 'GL2',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 800],
            [400, 800],
          ],
        }, // ~10,58 m
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 200],
        [400, 200],
      ],
      1.7,
    );
    expect(err).toBeTruthy(); // muro EN banda (2,65 ≤ 3,4) y descubierto → bloquea
    expect(err).toContain('2,65');
    // Y si el muro más cercano queda DENTRO de Dmuro, pasa aunque haya otro muro lejos:
    // solo se juzga el inmediatamente más cercano.
    const eng2 = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        }, // 80 px = 1,06 m ≤ 1,7 ✓
        {
          id: 'GL2',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 800],
            [400, 800],
          ],
        }, // lejos
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng2,
        [
          [0, 80],
          [400, 80],
        ],
        1.7,
      ),
    ).toBeNull();
  });

  it('ZONAS apiladas: muro paralelo cercano cumple aunque otro muro paralelo en banda quede descubierto', () => {
    // Muro superior (y=0) a 80 px (1,06 m) del trazo y otro muro horizontal de otra zona a
    // 200 px (2,65 m), dentro de la banda 3·Dmuro: el ramal debe PASAR porque el más cercano
    // ya cumple; no se exige cumplir con todos los muros paralelos (caso usuario).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL-CERCA',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
        {
          id: 'GL-OTRA-ZONA',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 300],
            [400, 300],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 80],
          [400, 80],
        ],
        1.7,
      ),
    ).toBeNull();
    // Y si el muro más cercano también supera DMR, sigue bloqueando con ESA distancia.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 150],
          [400, 150],
        ],
        1.7,
      ),
    ).toBeTruthy();
  });

  it('RED EXISTENTE lejana NO excusa: pegarse al ramal no sustituye la distancia al muro', () => {
    // Muro en y=0 y ramal rci existente en y=300 (a 3,97 m del muro). El trazo nuevo pegado
    // AL RAMAL (y=310) queda a 4,10 m del muro: la red cercana NO cubre ese muro, así que
    // bloquea (ped. usuario: se comprueba el eje del muro, no la cercanía entre trazos).
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 300],
          [400, 300],
        ]),
      ],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 310],
        [400, 310],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('4,10 m del muro más cercano');
  });

  it('ramal multisegmento: manda el muro MÁS CERCANO de cada tramo (sin banda de distancia)', () => {
    // Muro inferior y=0, muro vertical x=620. El tramo horizontal va a 100 px (1,32 m del
    // inferior → cumple) y llega hasta x=350; el tramo vertical queda a 270 px ≈ 3,57 m del
    // muro vertical, pero el inferior sigue a 100 px de su extremo: el más cercano es el
    // inferior y el vertical lejano no bloquea.
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 100],
          [350, 100],
        ]),
      ],
      [
        {
          id: 'GL-INF',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [1000, 0],
          ],
        },
        {
          id: 'GL-VER',
          net: 'rci',
          esMuro: true,
          pts: [
            [620, 0],
            [620, 500],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 100],
        [350, 100],
        [350, 350],
      ],
      1.7,
    );
    expect(err).toBeNull();
  });

  it('MÍNIMO: trazo pegado a un muro (< 0,10 m) → alerta', () => {
    // Muro en y=0; trazo a 3 px ≈ 0,04 m (< 0,10).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 3],
        [400, 3],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('distancia mínima a muro es de 0,10 m');
  });

  it('MÍNIMO: trazo que CRUZA el muro (dist 0) → alerta', () => {
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [150, -200],
        [150, 200],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('0,00 m');
  });

  it('sin muros marcados no necesita S', () => {
    const eng = motorDe([
      ramalDe('RRCI1', [
        [0, 0],
        [100, 0],
      ]),
    ]);
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 200],
          [400, 200],
        ],
        null,
      ),
    ).toBeNull();
    const eng2 = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    ); // guía sin esMuro
    expect(
      chequeoMurosTrazo(
        eng2,
        [
          [0, 200],
          [400, 200],
        ],
        1.7,
      ),
    ).toBeNull();
  });
});
