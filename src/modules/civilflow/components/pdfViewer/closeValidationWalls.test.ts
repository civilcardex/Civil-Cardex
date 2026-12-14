import { describe, it, expect, beforeEach } from 'vitest';
import { peoresParejasBajoMinimo, revisarRciCierre } from './closeValidation';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';
import { cmToPlanePx } from '../../lib/PlanoEngine/planoCoords.ts';
import { R, makeAlertas, makeEngine, resetStorage, setLS } from './closeValidationTestHelpers.ts';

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
    // Riesgo sin declarar → leve, DMR 2,3 m. El ramal está a 1 890 px (2,50 m) del muro
    // horizontal (único muro): viola la DMR aunque no haya S digitada. Antes se pedía «Define S…».
    const eng = engRci(
      [
        RC({
          pts: [
            [600, 1890],
            [1200, 1890],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: null, guideLines: [muroH(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].medida).toBeCloseTo(2.5, 5);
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

  it('heredero de «Nivel tipo»: el riesgo de la fila BASE resuelve la DMR (ped. 2026-12-04)', () => {
    // Piso activo con celda S vacía (hereda del tipo OFICINAS; el ★ es otro piso): el cierre
    // resuelve riesgo y S por tipología, sin reabrir el visor.
    setLS('civilflow_rci_estado_vivo', {
      pisos: {
        rows: [
          { planId: '1', S: '', L: '', pisoTipo: 'OFICINAS', riesgo: 'Riesgo leve' },
          { planId: '9', S: 4, L: 3, pisoTipo: 'OFICINAS', riesgo: 'Riesgo leve' },
        ],
      },
    });
    const eng = engRci(
      [
        RC({
          pts: [
            [2200, 600],
            [2800, 600],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: null, guideLines: [muroV(300)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    // El riesgo heredado (leve → S máx 4,6 → DMR 2,3) también sale por tipología: el ramal
    // queda a ~2,52 m del único muro vertical → viola la DMR heredada de 2,3 m.
    const dmr = inc.find((i) => i.regla === 'Distancia máxima a muro (DMR)');
    expect(dmr).toBeTruthy();
    expect(dmr?.limite).toBeCloseTo(2.3, 5);
  });

  it('ramal multisegmento con quiebre que viola la DMR (sin violar el mínimo)', () => {
    // El brazo vertical queda a 1 800 px (2,38 m) del muro vertical: por encima de la DMR 2,3 m,
    // aunque todo el trazo está lejos (> 0,10 m) de ambos muros.
    const eng = engRci(
      [
        RC({
          pts: [
            [500, 500],
            [1800, 500],
            [1800, 2500],
          ],
        }),
      ],
      { sRci: 4, guideLines: [muroV(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].elemento).toBe('RRCI1');
    expect(inc[0].medida).toBeCloseTo(2.38, 5);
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

  it('otro piso guardado con rociador a < 0,10 m: incidencia con el nombre de ESE piso', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '2', S: 4, L: 3 }] } });
    setLS('civilflow_trazos_2', {
      ramales: [
        {
          id: 'RRCI9',
          net: 'rci',
          tipo: 'ramal',
          label: 'RRCI9',
          diametro: '2"',
          material: 'Acero SCH 40',
          pts: [
            [20, 100],
            [1000, 100],
          ],
          accesorioInicio: 'rociador',
        },
      ],
      guideLines: [
        {
          id: 'gV0',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [0, 4000],
          ],
        },
      ],
      scaleM: SC,
    });
    const eng = engRci([], {});
    const planos = [
      { id: 1, name: 'P2', nivel: 2, status: 'confirmed' },
      { id: 2, name: 'P1', nivel: 1, status: 'confirmed' },
    ] as never;
    const inc = revisarRciCierre(eng, planos, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].piso).toBe('P1');
    expect(inc[0].regla).toBe('Distancia mínima a muro');
    expect(inc[0].elemento).toBe('RRCI9 · rociador');
    expect(inc[0].medida).toBeCloseTo(0.03, 5);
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

  it('S MÍNIMO entre rociadores intercalados de ramales distintos (no solo vecinos del ramal)', () => {
    // Rociadores de dos ramales a 0,5 m en x y 1 m en y → 1,12 m < 1,80 m: el mínimo de NFPA 13
    // es entre CUALQUIER pareja, aunque no compartan ramal.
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
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400 + PX(0.5), 400 + PX(1)],
            [400 + PX(2.5), 400 + PX(1)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación mínima entre rociadores');
    expect(inc[0].medida).toBeCloseTo(Math.hypot(0.5, 1), 1);
    expect(inc[0].limite).toBeCloseTo(1.8, 5);
  });

  it('L con ramal INTERMEDIO entre los dos: el vecino que cuenta es el del medio, no el lejano', () => {
    // A (y=0) y B (y=4) con L=2 darían 4,00 m, pero C (y=2, corto: x 0..5) está en mitad:
    // la separación perpendicular A↔C es 2 y A↔B no es de ramales adyacentes. Antes la
    // proyección del rociador de A (x=10) caía fuera de C y el chequeo saltaba a B.
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', L: 2 }] } });
    const eng = engRci(
      [
        RC({
          id: 'RRCI3',
          label: 'RRCI3',
          pts: [
            [400, 400],
            [400 + PX(2), 400],
            [400 + PX(10), 400],
          ],
          accesorioInicio: 'rociador',
          accMed: { accMed1: 'rociador' },
        }),
        RC({
          id: 'RRCI4',
          label: 'RRCI4',
          pts: [
            [400, 400 + PX(2)],
            [400 + PX(5), 400 + PX(2)],
          ],
          accesorioInicio: 'rociador',
        }),
        RC({
          id: 'RRCI5',
          label: 'RRCI5',
          pts: [
            [400, 400 + PX(4)],
            [400 + PX(10), 400 + PX(4)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc.find((i) => i.regla === 'Separación entre ramales (L)')).toBeUndefined();
    expect(inc).toHaveLength(0);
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

  it('rociador compartido entre ramal y tributario: no reporta S mínimo a 0,00 m', () => {
    // El split en el vértice deja el MISMO rociador en el ramal y en su tributario: no es una
    // pareja de separación mínima (antes salía «RRCI1 ROC ↔ T1RRCI1 ROC» a 0,00 m).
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
        }),
        RC({
          id: 'T1RRCI1',
          label: 'T1RRCI1',
          tipo: 'tributario',
          padre: 'RRCI1',
          pts: [
            [400, 400],
            [400, 400 + PX(2)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    expect(revisarRciCierre(eng, planos1, 1, onAlert)).toHaveLength(0);
  });

  it('S mínimo: 1,75 m no cumple 1,80 (fuera de la tolerancia 0,02)', () => {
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
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400, 400 + PX(1.75)],
            [400 + PX(2), 400 + PX(1.75)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert).filter(
      (i) => i.regla === 'Separación mínima entre rociadores',
    );
    expect(inc).toHaveLength(1);
    expect(inc[0].medida).toBeCloseTo(1.75, 2);
  });

  it('S mínimo: 1,801 m sí cumple 1,80', () => {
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
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400, 400 + PX(1.801)],
            [400 + PX(2), 400 + PX(1.801)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    expect(
      revisarRciCierre(eng, planos1, 1, onAlert).some(
        (i) => i.regla === 'Separación mínima entre rociadores',
      ),
    ).toBe(false);
  });

  it('L usa el peor hueco a lo largo del ramal, no la distancia mínima entre polilíneas', () => {
    // Ramales que convergen: al final quedan a 2 m (cumple L 3) pero al inicio a 4 m (no cumple).
    // La distancia mínima entre polilíneas sería 2 y dejaría pasar el hueco de 4.
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', L: 3 }] } });
    const eng = engRci(
      [
        RC({
          id: 'RRCI1',
          label: 'RRCI1',
          pts: [
            [400, 400],
            [400 + PX(10), 400],
          ],
          accesorioInicio: 'rociador',
          accMed: { accMed1: 'rociador' },
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400, 400 + PX(4)],
            [400 + PX(10), 400 + PX(2)],
          ],
          accesorioInicio: 'rociador',
          accMed: { accMed1: 'rociador' },
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación entre ramales (L)');
    // Distancia PERPENDICULAR punto-a-recta del vecino en el arranque (4,00 m en vertical
    // entra 3,92 m al medirla normal al ramal diagonal que converge).
    expect(inc[0].medida).toBeCloseTo(3.92, 2);
    expect(inc[0].limite).toBeCloseTo(3, 5);
  });

  it('ramales intercalados: la punta del vecino no cuenta como diagonal de L', () => {
    // A va de x=0 a 10 en y=0 con rociador en x=0; B de x=2 a 8 en y=3. La separación real es
    // 3 m (= L), pero la proyección del rociador cae FUERA de B y la punta queda a 3,61 m:
    // antes bloqueaba el cierre con un falso «Separación entre ramales (L)».
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', L: 3 }] } });
    const eng = engRci(
      [
        RC({
          id: 'RRCI1',
          label: 'RRCI1',
          pts: [
            [400, 400],
            [400 + PX(10), 400],
          ],
          accesorioInicio: 'rociador',
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400 + PX(2), 400 + PX(3)],
            [400 + PX(8), 400 + PX(3)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(0);
  });

  it('ramales intercalados a 3,2 m: sí reporta 3,20 m de separación perpendicular', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', L: 3 }] } });
    const eng = engRci(
      [
        RC({
          id: 'RRCI1',
          label: 'RRCI1',
          pts: [
            [400, 400],
            [400 + PX(10), 400],
          ],
          accesorioInicio: 'rociador',
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400 + PX(2), 400 + PX(3.2)],
            [400 + PX(8), 400 + PX(3.2)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación entre ramales (L)');
    expect(inc[0].medida).toBeCloseTo(3.2, 5);
  });

  it('L igual al límite (3,53 medido vs 3,53) NO reporta: lo que se lee igual cumple', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', L: 3.53 }] } });
    const dosRamales = (sep: number): PlanoRamal[] => [
      RC({
        id: 'RRCI1',
        label: 'RRCI1',
        pts: [
          [400, 400],
          [400 + PX(10), 400],
        ],
        accesorioInicio: 'rociador',
      }),
      RC({
        id: 'RRCI2',
        label: 'RRCI2',
        pts: [
          [400, 400 + PX(sep)],
          [400 + PX(10), 400 + PX(sep)],
        ],
        accesorioInicio: 'rociador',
      }),
    ];
    expect(revisarRciCierre(engRci(dosRamales(3.53), {}), planos1, 1, onAlert)).toHaveLength(0);
  });

  it('L 3,60 sobre el límite 3,53 SÍ reporta con la medida real', () => {
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '1', L: 3.53 }] } });
    const eng = engRci(
      [
        RC({
          id: 'RRCI1',
          label: 'RRCI1',
          pts: [
            [400, 400],
            [400 + PX(10), 400],
          ],
          accesorioInicio: 'rociador',
        }),
        RC({
          id: 'RRCI2',
          label: 'RRCI2',
          pts: [
            [400, 400 + PX(3.6)],
            [400 + PX(10), 400 + PX(3.6)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación entre ramales (L)');
    expect(inc[0].medida).toBeCloseTo(3.6, 2);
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

  it('sin fila del piso en el espejo, la DMR del MOTOR manda (no cae a riesgo leve)', () => {
    // El espejo solo tiene otro piso: sin fila propia la DMR inyectada al motor (1,85 m de
    // riesgo extra) debe usarse, no el fallback leve de 2,30 m. El ramal está a 2 m del muro.
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '9', S: 4 }] } });
    const eng = engRci(
      [
        RC({
          pts: [
            [600, PX(2)],
            [1200, PX(2)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: 4, dmuroRci: 1.85, guideLines: [muroH(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].medida).toBeCloseTo(2, 5);
    expect(inc[0].limite).toBeCloseTo(1.85, 5);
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
});

describe('peoresParejasBajoMinimo · grilla espacial con paridad exacta', () => {
  /** Referencia: el doble bucle original. */
  const ingenuo = (
    centros: Array<{ pt: number[]; ramal: string; lbl: string }>,
    minPx: number,
    tolPx = 0,
  ) => {
    const peor = new Map<string, { d: number; a: string; b: string }>();
    const nom = (x: (typeof centros)[number]) => (x.ramal ? `${x.ramal} ${x.lbl}` : x.lbl);
    for (let i = 0; i < centros.length; i++) {
      for (let j = i + 1; j < centros.length; j++) {
        const a = centros[i];
        const b = centros[j];
        const d = Math.hypot(a.pt[0] - b.pt[0], a.pt[1] - b.pt[1]);
        if (d < 0.5 || d >= minPx - tolPx) continue;
        const clave = [a.ramal, b.ramal].sort().join('|') || `${i}|${j}`;
        const prev = peor.get(clave);
        if (!prev || d < prev.d) peor.set(clave, { d, a: nom(a), b: nom(b) });
      }
    }
    return [...peor.values()];
  };

  it('mismo resultado que el doble bucle en un set determinista', () => {
    let s = 7;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const centros = Array.from({ length: 120 }, (_, i) => ({
      pt: [rnd() * 500, rnd() * 500],
      ramal: 'R' + (i % 9),
      lbl: 'ROC-' + i,
    }));
    expect(peoresParejasBajoMinimo(centros, 90, 0.01)).toEqual(ingenuo(centros, 90, 0.01));
  });

  it('todos los centros en la misma celda: no se pierde ninguna pareja', () => {
    const centros = Array.from({ length: 30 }, (_, i) => ({
      pt: [i * 0.1, 0],
      ramal: 'R' + i,
      lbl: 'ROC-' + i,
    }));
    expect(peoresParejasBajoMinimo(centros, 5)).toEqual(ingenuo(centros, 5));
  });
});
