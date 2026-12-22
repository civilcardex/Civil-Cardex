import { describe, it, expect, beforeEach } from 'vitest';
import { revisarRciCierre as revisarTodo } from './closeValidation';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';
import { cmToPlanePx } from '../../lib/PlanoEngine/planoCoords.ts';
import { R, makeAlertas, makeEngine, resetStorage, setLS } from './closeValidationTestHelpers.ts';

// Estas pruebas aíslan muros y separaciones en trazos que omiten los apoyos.
const revisarRciCierre = (...args: Parameters<typeof revisarTodo>) =>
  revisarTodo(...args).filter((i) => i.regla !== 'Ramal sin soportes');

const { alertas, onAlert } = makeAlertas();

// Bloque 2.7 del plan RCI: los chequeos de muros y separaciones NO bloquean en vivo — se
// revisan todos juntos en revisarRciCierre al «Cerrar dibujo» y salen como LISTA de
// incidencias (resumen modal). Geometría de pruebas a escala 0.05 (PX(m) = px de plano para m metros).
describe('revisarRciCierre — muros y separaciones RCI al cierre', () => {
  beforeEach(() => {
    resetStorage();
    alertas.length = 0;
  });

  const SC = 0.05;
  /** px de plano que mide `m` metros a la escala de prueba (la misma conversión del motor). */
  const PX = (m: number) => cmToPlanePx(SC, m * 100);
  const planos1 = [{ id: 1, name: 'P1', nivel: 1, status: 'confirmed' }] as never;
  const muroV = (x: number): unknown => ({
    id: `gV${x}`,
    net: 'rci',
    esMuro: true,
    pts: [
      [x, 0],
      [x, 4000],
    ],
  });
  const muroH = (y: number): unknown => ({
    id: `gH${y}`,
    net: 'rci',
    esMuro: true,
    pts: [
      [0, y],
      [4000, y],
    ],
  });
  const RC = (o: Partial<PlanoRamal>): PlanoRamal =>
    R({ id: 'RRCI1', net: 'rci', label: 'RRCI1', diametro: '2"', material: 'Acero SCH 40', ...o });
  const engRci = (
    ramales: PlanoRamal[],
    o: { sRci?: number | null; dmuroRci?: number | null; guideLines?: unknown[] } = {},
  ): PlanoEngine =>
    ({
      ...makeEngine(ramales),
      scaleM: SC,
      sRci: o.sRci ?? null,
      dmuroRci: o.dmuroRci ?? null,
      guideLines: o.guideLines ?? [],
    }) as unknown as PlanoEngine;

  it('detecta el recorrido completo sin soportes incluso sin muros', () => {
    const eng = engRci([
      RC({
        pts: [
          [0, 0],
          [PX(3), 0],
          [PX(3), PX(3)],
        ],
      }),
    ]);
    const aviso = revisarTodo(eng, planos1, 1).find((i) => i.regla === 'Ramal sin soportes');
    expect(aviso?.medida).toBeCloseTo(6);
    expect(aviso?.limite).toBeCloseTo(4.57);
  });

  it('une un montante vivo con el piso guardado por cota al cerrar', () => {
    const m = { id: 'M1', tipo: 'montante', net: 'rci', x: 0, y: 0 };
    const ramal = RC({
      pts: [
        [0, 0],
        [PX(2), 0],
      ],
      accesorioInicio: 'riostra4v',
      accesorioFin: 'colgante',
    });
    setLS('civilflow_trazos_2', { bajantes: [m], ramales: [ramal] });
    setLS('civilflow_rci_estado_vivo', {
      local: { reqSismo: 'Sí' },
      pisos: {
        rows: [
          { planId: '1', npt: 0 },
          { planId: '2', npt: 8 },
        ],
      },
    });
    const eng = Object.assign(engRci([ramal]), { bajantes: [m] });
    const planes = [
      { id: 1, nivel: 1, status: 'confirmed' },
      { id: 2, nivel: 2, status: 'confirmed' },
    ] as never;
    expect(revisarTodo(eng, planes, 1)).toContainEqual(
      expect.objectContaining({ elemento: 'M1', medida: 8, limite: 7.6 }),
    );
  });

  it('ramal en L junto a dos muros: 2 incidencias (mín + DMR)', () => {
    // Cabeza pegada al muro horizontal (60 px = 0,08 m < 0,10) y el tramo vertical del quiebre
    // a 2 100 px (2,78 m) del muro vertical, por encima de la DMR 2,3 m. El muro vertical queda
    // en x=100, DETRÁS del inicio del ramal (x=200): ningún tramo lo cruza. El rociador del
    // extremo final es el que atiende ese muro (la DMR se mide por rociador).
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', S: 4, L: 3 }] } });
    const eng = engRci(
      [
        RC({
          pts: [
            [200, 60],
            [2200, 60],
            [2200, 800],
          ],
          accesorioInicio: 'rociador',
          accesorioFin: 'rociador',
        }),
      ],
      { sRci: 4, guideLines: [muroH(0), muroV(100)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(2);
    expect(inc[0].regla).toBe('Distancia mínima a muro');
    expect(inc[0].elemento).toBe('RRCI1 · rociador');
    expect(inc[0].medida).toBeCloseTo(0.08, 5);
    expect(inc[0].limite).toBeCloseTo(0.1, 5);
    expect(inc[1].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[1].elemento).toBe('RRCI1');
    expect(inc[1].medida).toBeCloseTo(2.78, 5);
    expect(inc[1].limite).toBeCloseTo(2.3, 5);
  });

  it('sin S la DMR del riesgo se verifica igual (ya no depende de S)', () => {
    // Riesgo sin declarar → leve, DMR 2,3 m. El ramal está a 2,70 m del muro
    // horizontal (único muro): viola la DMR aunque no haya S digitada. Antes se pedía «Define S…».
    const eng = engRci(
      [
        RC({
          pts: [
            [600, PX(2.7)],
            [1200, PX(2.7)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: null, guideLines: [muroH(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].medida).toBeCloseTo(2.7, 5);
    expect(inc[0].limite).toBeCloseTo(2.3, 5);
  });

  it('Dmuro adoptado más restrictivo manda sobre la mitad de S máx.', () => {
    // Riesgo leve (DMR normativa 2,3 m) pero el piso adoptó Dmuro 1,5 m: el ramal a 1 500 px
    // (1,98 m) del muro pasa la normativa y NO el valor adoptado.
    setLS('civilflow_rci_estado_vivo', {
      pisos: { rows: [{ planId: '1', S: 4, L: 3, Dmuro: 1.5 }] },
    });
    const eng = engRci(
      [
        RC({
          pts: [
            [600, 1500],
            [1200, 1500],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: 4, guideLines: [muroH(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].medida).toBeCloseTo(1.98, 5);
    expect(inc[0].limite).toBeCloseTo(1.5, 5);
  });

  it('ramal multisegmento con quiebre que viola la DMR (sin violar el mínimo)', () => {
    // El brazo vertical queda a 2 100 px (2,78 m) del muro vertical: por encima del límite
    // 2,3 m + 10 % de margen, aunque todo el trazo está lejos (> 0,10 m) de ambos muros.
    const eng = engRci(
      [
        RC({
          pts: [
            [500, 500],
            [2100, 500],
            [2100, 2500],
          ],
        }),
      ],
      { sRci: 4, guideLines: [muroV(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].elemento).toBe('RRCI1');
    expect(inc[0].medida).toBeCloseTo(2.78, 2);
    expect(inc[0].limite).toBeCloseTo(2.3, 5);
  });

  it.each([
    { distancia: 3, incumple: true },
    { distancia: 2, incumple: false },
  ])(
    'elige el muro real más cercano a $distancia m, no la prolongación de otro',
    ({ distancia, incumple }) => {
      const eng = engRci(
        [
          RC({
            pts: [
              [0, PX(1)],
              [PX(3), PX(1)],
            ],
          }),
        ],
        {
          dmuroRci: 2.3,
          guideLines: [
            {
              esMuro: true,
              pts: [
                [PX(3), PX(8)],
                [PX(3), PX(10)],
              ],
            },
            muroH(PX(1 + distancia)),
          ],
        },
      );

      const dmr = revisarRciCierre(eng, planos1, 1).filter(
        (i) => i.regla === 'Distancia máxima a muro (DMR)',
      );
      expect(dmr).toEqual(
        incumple ? [expect.objectContaining({ elemento: 'RRCI1', medida: 3, limite: 2.3 })] : [],
      );
    },
  );

  it('otro ramal pegado a la prolongación del muro no oculta un incumplimiento de DMR', () => {
    const eng = engRci(
      [
        RC({
          pts: [
            [0, PX(1)],
            [PX(3), PX(1)],
          ],
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [0, PX(8)],
            [PX(6), PX(8)],
          ],
        }),
      ],
      {
        dmuroRci: 2.3,
        guideLines: [
          {
            esMuro: true,
            pts: [
              [PX(6), 0],
              [PX(6), PX(2)],
            ],
          },
        ],
      },
    );

    expect(revisarRciCierre(eng, planos1, 1)).toContainEqual(
      expect.objectContaining({
        elemento: 'RRCI1',
        regla: 'Distancia máxima a muro (DMR)',
        medida: 3,
        limite: 2.3,
      }),
    );
  });

  it('todo cumple (mínimo, DMR, S exacta del siembre, sin pares L) → lista vacía', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', S: 2, L: 3 }] } });
    const eng = engRci(
      [
        RC({
          pts: [
            [400, 400],
            [400 + PX(2), 400],
          ],
          accesorioInicio: 'rociador',
          accMed: { accMed1: 'rociador' },
        }),
      ],
      { sRci: 2, dmuroRci: 1, guideLines: [muroH(0), muroV(0)] },
    );
    expect(revisarRciCierre(eng, planos1, 1, onAlert)).toEqual([]);
  });

  it('hueco entre rociadores vecinos > S (S como MÁXIMO): incidencia con medida y límite', () => {
    const eng = engRci(
      [
        RC({
          pts: [
            [400, 400],
            [400 + PX(3), 400],
          ],
          accesorioInicio: 'rociador',
          accMed: { accMed1: 'rociador' },
        }),
      ],
      { sRci: 2 },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación entre rociadores (S)');
    expect(inc[0].medida).toBeCloseTo(3, 5);
    expect(inc[0].limite).toBeCloseTo(2, 5);
  });

  it('tres ramales paralelos: solo el de arriba responde por el muro superior (blindaje al cerrar)', () => {
    // Muro horizontal arriba (y=0). A a 1,89 m (cumple), B a +3,53 m, C a +7,06 m: B y C no
    // deben marcar DMR contra el muro superior porque A (y B) quedan entre ellos y el muro
    // (ped. usuario 2026-12-17: «de arriba de ROC-5 hay otro ramal»).
    const brazo = (id: string, yM: number) =>
      RC({
        id,
        label: id,
        pts: [
          [400, PX(yM)],
          [400 + PX(6), PX(yM)],
        ],
        accesorioInicio: 'rociador',
      });
    const eng = engRci([brazo('RRCI1', 1.89), brazo('RRCI2', 5.42), brazo('RRCI3', 8.95)], {
      sRci: null,
      dmuroRci: 2.3,
      guideLines: [muroH(0)],
    });
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc.filter((i) => i.regla.includes('DMR'))).toEqual([]);
  });

  it('margen de error 10 % en S: hueco 2,1 m con S=2 no reporta; 2,3 m sí (ped. usuario)', () => {
    const mk = (huecoM: number) =>
      engRci(
        [
          RC({
            pts: [
              [400, 400],
              [400 + PX(huecoM), 400],
            ],
            accesorioInicio: 'rociador',
            accMed: { accMed1: 'rociador' },
          }),
        ],
        { sRci: 2 },
      );
    expect(revisarRciCierre(mk(2.1), planos1, 1, onAlert)).toEqual([]);
    const sobre = revisarRciCierre(mk(2.3), planos1, 1, onAlert);
    expect(sobre).toHaveLength(1);
    expect(sobre[0].regla).toBe('Separación entre rociadores (S)');
  });

  it('dos ramales con rociadores más lejos que L: incidencia de separación entre ramales', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', S: 2, L: 3 }] } });
    const eng = engRci(
      [
        RC({
          id: 'RRCI1',
          label: 'RRCI1',
          pts: [
            [400, 400],
            [400 + PX(2), 400],
          ],
          accesorioInicio: 'rociador',
          accMed: { accMed1: 'rociador' },
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400, 400 + PX(4)],
            [400 + PX(2), 400 + PX(4)],
          ],
          accesorioInicio: 'rociador',
          accMed: { accMed1: 'rociador' },
        }),
      ],
      { sRci: 2 },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación entre ramales (L)');
    expect(inc[0].elemento).toBe('RRCI1 ↔ RRCI2');
    expect(inc[0].medida).toBeCloseTo(4, 5);
    expect(inc[0].limite).toBeCloseTo(3, 5);
  });

  it('reporta al vecino intermedio sin rociadores cuando su separación supera L', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', L: 3 }] } });
    const eng = engRci(
      [0, 4, 8].map((y, i) =>
        RC({
          id: `RRCI${i}`,
          pts: [
            [400, 400 + PX(y)],
            [400 + PX(10), 400 + PX(y)],
          ],
          ...(i !== 1 ? { accesorioInicio: 'rociador' } : {}),
        }),
      ),
      {},
    );
    const incidencias = revisarRciCierre(eng, planos1, 1, onAlert).filter(
      (i) => i.regla === 'Separación entre ramales (L)',
    );
    expect(incidencias).toHaveLength(2);
    for (const i of incidencias) expect(i.medida).toBeCloseTo(4);
  });

  it('detalle de muro en la DMR: muro vertical a la derecha de ROC-2', () => {
    // Ramal horizontal con ROC-1 y ROC-2; muro vertical a 3 m del ROC-2 (DMR del riesgo 2,3).
    const paredX = 400 + PX(5);
    const eng = engRci(
      [
        RC({
          pts: [
            [400, 400],
            [400 + PX(2), 400],
          ],
          accesorioInicio: 'rociador#1',
          accMed: { accMed1: 'rociador#2' },
        }),
      ],
      { sRci: null, guideLines: [muroV(paredX)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].medida).toBeCloseTo(3, 5);
    expect(inc[0].detalle).toBe('muro vertical a la derecha de ROC-2');
  });

  it('detalle de muro en el mínimo: muro horizontal arriba de ROC-1', () => {
    // Cabeza a 0,08 m del muro horizontal → mínimo; el detalle ubica el muro respecto del rociador.
    const eng = engRci(
      [
        RC({
          pts: [
            [200, 60],
            [2200, 60],
          ],
          accesorioInicio: 'rociador#1',
        }),
      ],
      {
        sRci: 4,
        guideLines: [muroH(0)],
      },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    const min = inc.find((i) => i.regla === 'Distancia mínima a muro');
    expect(min).toBeTruthy();
    expect(min?.detalle).toBe('muro horizontal arriba de ROC-1');
  });

  it('ramal rci tipo tributario también entra al chequeo de muros', () => {
    const eng = engRci(
      [
        RC({
          tipo: 'tributario',
          pts: [
            [600, PX(3)],
            [1200, PX(3)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: null, dmuroRci: 2.3, guideLines: [muroH(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].medida).toBeCloseTo(3, 5);
  });

  it('soportes: un intervalo sobre el límite de su Ø se reporta al cerrar', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', S: 4, L: 3 }] } });
    const eng = engRci([
      RC({
        diametro: '1"',
        material: 'Acero SCH 40',
        pts: [
          [0, 0],
          [PX(2), 0],
          [PX(6), 0],
        ],
        accMed: { accMed1: 'colgante', accMed2: 'colgante' },
      }),
    ]);
    const inc = revisarRciCierre(eng, planos1, 1, onAlert).filter(
      (i) => i.regla === 'Separación entre colgantes',
    );
    expect(inc).toHaveLength(1);
    expect(inc[0].medida).toBeCloseTo(4, 5);
    expect(inc[0].limite).toBeCloseTo(3.66, 5);
  });

  it.each([
    ['Sí', 1],
    ['No', 0],
  ])('riostras sísmicas al cerrar: reqSismo=%s → %i incidencia(s)', (req, n) => {
    setLS('civilflow_rci_estado_vivo', {
      local: { reqSismo: req },
      pisos: { rows: [{ planId: '1', S: 4, L: 3 }] },
    });
    const eng = engRci([
      RC({
        pts: [
          [0, 0],
          [PX(2), 0],
          [PX(16), 0],
        ],
        accMed: { accMed1: 'riostraLat', accMed2: 'riostraLat' },
      }),
    ]);
    const inc = revisarRciCierre(eng, planos1, 1, onAlert).filter(
      (i) => i.regla === 'Separación de soportes sísmicos y riostras',
    );
    expect(inc).toHaveLength(n);
  });
});
