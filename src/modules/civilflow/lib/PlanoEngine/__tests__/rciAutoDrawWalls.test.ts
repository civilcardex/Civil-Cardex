import { describe, it, expect } from 'vitest';
import { chequeoMurosTrazo } from '../RCIAutoDraw.ts';
import { motorDe, ramalDe } from './rciAutoDrawTestHelpers.ts';
import { guiaSinMuroHorizontal, muroHorizontal, muroVertical } from './rciWallFixtures.ts';

// Chequeo de muros al terminar el trazo rci (Red Contra Incendio): motorDe([], guías) recibe los muros como guideLines y el trazo va en pts de plano. Ej: muro a 200 px del extremo, con Dmuro = 1,7 m, bloquea a 2,65 m.
// Aquí quedan distancias perpendiculares y recorridos multisegmento; los muros en ángulo
// y de esquina (L y salón) viven en rciWallCorners.test.ts. Datos en rciWallFixtures.ts.
describe('chequeoMurosTrazo (en vivo al terminar el trazo rci)', () => {
  it('EXTREMOS vs muro perpendicular: se juzga el más cercano aunque esté lejos', () => {
    // Muro vertical a 200 px del extremo del trazo: 2,65 m > Dmuro (1,7) y < 5,1 (3·Dmuro) → bloquea.
    const cerca = motorDe([], [muroVertical('GL-V', 600, 0, 500)]);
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
    const lejos = motorDe([], [muroVertical('GL-V', 1200, 0, 500)]);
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
    const eng2 = motorDe([], [muroHorizontal('GL-H', 1000, 0, 800)]);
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
    const eng = motorDe([ramal], [muroVertical('GL-V', 200, 100, 300)]);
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
    const eng = motorDe([ramal], [muroHorizontal('GL-H', 0, 0, 2000)]);
    expect(chequeoMurosTrazo(eng, pts, 3)).toContain('3,97 m');
  });

  it('DMR: entre dos muros del medio se juzga el MÁS CERCANO, no el más lejano', () => {
    // Ramal horizontal [0,0]→[1000,0]; dos muros verticales al costado (proyección ENMEDIO del
    // recorrido). El de x=300 está a 300 px (3,97 m) y el de x=450 a 450 px (5,95 m) del extremo
    // más cercano. Con DMR 2,3 m ambos violan, pero solo se reporta el inmediatamente más
    // cercano: antes se juzgaban todos los muros del medio y ganaba el máximo (5,95).
    const eng = motorDe(
      [],
      [muroVertical('GL-V1', 300, 100, 300), muroVertical('GL-V2', 450, 100, 300)],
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
    const eng = motorDe([], [muroVertical('GL-V', 620, 0, 500)]);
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

  it('muro sin ramal cerca → mensaje con la distancia y el Dmuro', () => {
    // Escala 0.5: 1 m = 75,59 px. Muro en y=0; trazo nuevo en y=200 px (2,65 m). El trazado
    // NO está en engine.ramales: finishRamal corre ANTES del push (como en producción).
    const eng = motorDe([], [muroHorizontal('GL1', 0, 0, 400)]);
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

  it('MURO MÁS LARGO que la cobertura: el extremo descubierto bloquea aunque el punto más cercano cumpla', () => {
    // Caso del muro inferior (ped. usuario): el trazo solo cubre la MITAD izquierda (x≤200);
    // el punto (400,0) queda a 215 px ≈ 2,85 m del trazo > Dmuro 1,7 → alerta (antes la
    // distancia MÍNIMA 0,84 m validaba el muro entero).
    const eng = motorDe([], [muroHorizontal('GL1', 0, 0, 400)]);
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
        muroHorizontal('GL1', 0, 0, 400), // 200 px del trazo
        muroHorizontal('GL2', 800, 0, 400), // ~10,58 m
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
        muroHorizontal('GL1', 0, 0, 400), // 80 px = 1,06 m ≤ 1,7 ✓
        muroHorizontal('GL2', 800, 0, 400), // lejos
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
      [muroHorizontal('GL-CERCA', 0, 0, 400), muroHorizontal('GL-OTRA-ZONA', 300, 0, 400)],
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

  it('RED EXISTENTE lejana: el trazo pegado queda BLINDADO por el ramal de arriba; el de arriba sí marca', () => {
    // Muro en y=0 y ramal rci existente en y=300 (a 3,97 m del muro). El trazo nuevo pegado
    // AL RAMAL (y=310) queda a 4,10 m del muro, pero ya hay un ramal paralelo entre él y el
    // muro: BLINDAJE (ped. usuario 2026-12-17, reemplaza la doctrina 2026-11-27 «la red
    // cercana no excusa»). El existente sí sigue marcando contra ese muro.
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 300],
          [400, 300],
        ]),
      ],
      [muroHorizontal('GL1', 0, 0, 400)],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 310],
          [400, 310],
        ],
        1.7,
      ),
    ).toBeNull();
    const engSolo = motorDe([], [muroHorizontal('GL1', 0, 0, 400)]);
    expect(
      chequeoMurosTrazo(
        engSolo,
        [
          [0, 300],
          [400, 300],
        ],
        1.7,
      ),
    ).toContain('3,97 m del muro más cercano');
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
      [muroHorizontal('GL-INF', 0, 0, 1000), muroVertical('GL-VER', 620, 0, 500)],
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
    const eng = motorDe([], [muroHorizontal('GL1', 0, 0, 400)]);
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

  it('CRUCE permitido: trazo que cruza el muro (dist 0) → sin alerta', () => {
    // El ramal puede cruzar muros (ped. usuario 2026-12-17): el par que cruza no cuenta ni como
    // pegado (mínimo) ni como alejado (DMR). El mínimo 0,10 m sigue aplicando fuera del cruce.
    const eng = motorDe([], [muroHorizontal('GL1', 0, 0, 400)]);
    const err = chequeoMurosTrazo(
      eng,
      [
        [150, -200],
        [150, 200],
      ],
      1.7,
    );
    expect(err).toBeNull();
  });

  it('BLINDAJE: con un ramal paralelo intermedio, el de abajo no responde por el muro superior', () => {
    // Muro y=0. Intermedio a 200 px (2,65 m > Dmuro 2,3: él sí viola); el evaluado va a 400 px
    // (5,30 m) pero ya hay un ramal paralelo entre él y el muro → sin alerta para el de abajo.
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 200],
          [400, 200],
        ]),
      ],
      [muroHorizontal('GL1', 0, 0, 400)],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 400],
          [400, 400],
        ],
        2.3,
      ),
    ).toBeNull();
    // El intermedio, evaluado sin el de arriba, SÍ sigue marcando.
    const engSolo = motorDe([], [muroHorizontal('GL1', 0, 0, 400)]);
    expect(
      chequeoMurosTrazo(
        engSolo,
        [
          [0, 200],
          [400, 200],
        ],
        2.3,
      ),
    ).toContain('2,65 m');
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
    const eng2 = motorDe([], [guiaSinMuroHorizontal('GL1', 0, 0, 400)]); // guía sin esMuro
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
