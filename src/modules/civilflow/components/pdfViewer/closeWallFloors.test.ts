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
describe('revisarRciCierre por piso — herencia de nivel tipo y separaciones al cierre', () => {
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
            [2600, 600],
            [3200, 600],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: null, guideLines: [muroV(300)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    // El riesgo heredado (leve → S máx 4,6 → DMR 2,3) también sale por tipología: el ramal
    // queda a ~3,04 m del único muro vertical → viola la DMR heredada de 2,3 m.
    const dmr = inc.find((i) => i.regla === 'Distancia máxima a muro (DMR)');
    expect(dmr).toBeTruthy();
    expect(dmr?.limite).toBeCloseTo(2.3, 5);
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
    /* Rótulo del nivel del panel derecho («Piso 1»), no el nombre del archivo del plano. */
    expect(inc[0].piso).toBe('Piso 1');
    expect(inc[0].regla).toBe('Distancia mínima a muro');
    expect(inc[0].elemento).toBe('RRCI9 · rociador');
    expect(inc[0].medida).toBeCloseTo(0.03, 5);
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

  it('ramales intercalados a 3,5 m: sí reporta 3,50 m de separación perpendicular', () => {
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
            [400 + PX(2), 400 + PX(3.5)],
            [400 + PX(8), 400 + PX(3.5)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      {},
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación entre ramales (L)');
    expect(inc[0].medida).toBeCloseTo(3.5, 5);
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

  it('margen 10 % en L: 3,60 sobre 3,53 NO reporta; 3,95 sí (ped. usuario)', () => {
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
    /* 3,60 ≤ 3,53 × 1,10 = 3,883: dentro del margen, no reporta. */
    expect(revisarRciCierre(engRci(dosRamales(3.6), {}), planos1, 1, onAlert)).toHaveLength(0);
    const inc = revisarRciCierre(engRci(dosRamales(3.95), {}), planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Separación entre ramales (L)');
    expect(inc[0].medida).toBeCloseTo(3.95, 2);
  });

  it('sin fila del piso en el espejo, la DMR del MOTOR manda (no cae a riesgo leve)', () => {
    // El espejo solo tiene otro piso: sin fila propia la DMR inyectada al motor (1,85 m de
    // riesgo extra) debe usarse, no el fallback leve de 2,30 m. El ramal está a 2,2 m del muro.
    setLS('civilflow_rci_estado_vivo', { pisos: { rows: [{ planId: '9', S: 4 }] } });
    const eng = engRci(
      [
        RC({
          pts: [
            [600, PX(2.2)],
            [1200, PX(2.2)],
          ],
          accesorioInicio: 'rociador',
        }),
      ],
      { sRci: 4, dmuroRci: 1.85, guideLines: [muroH(0)] },
    );
    const inc = revisarRciCierre(eng, planos1, 1, onAlert);
    expect(inc).toHaveLength(1);
    expect(inc[0].regla).toBe('Distancia máxima a muro (DMR)');
    expect(inc[0].medida).toBeCloseTo(2.2, 5);
    expect(inc[0].limite).toBeCloseTo(1.85, 5);
  });
});
