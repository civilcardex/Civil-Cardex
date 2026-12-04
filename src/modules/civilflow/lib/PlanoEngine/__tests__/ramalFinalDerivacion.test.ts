import { describe, expect, it } from 'vitest';
import { applyWorkData, serializeWork } from '../PlanoPersistence.ts';
import type { PlanoWorkData } from '../PlanoPersistence.ts';
import { motivoDerivFinal } from '../ramalDerivacionFinal.ts';
import type { PlanoBajante, PlanoRamal } from '../PlanoState.ts';

// El flag «ramal final de derivación» (rci) sobrevive al viaje ida/vuelta del doc: el ramal
// viaja ENTERO por serializeWork → applyWorkData (sin lista blanca), así que la marca debe
// conservarse igual que la geometría — si se perdiera, los glifos provisionales y la fila R
// garantizada del extractor desaparecían al recargar el plano.

const baseEngine = {
  scaleM: 0.5,
  definedScaleM: 0.5,
  activeNet: 'rci',
  lineWidthScale: 1,
  dims: [],
  textAnnots: [],
  areas: [],
  nptLevels: [],
  crossFloorGhosts: [],
  guideLines: [],
};

/** Motor mínimo para applyWorkData: solo lo que la carga toca (colecciones + render noop). */
function motorVacio() {
  return {
    scaleM: 0.5,
    definedScaleM: 0,
    activeNet: 'rci',
    lineWidthScale: 1,
    ramales: [] as unknown[],
    dims: [] as unknown[],
    textAnnots: [] as unknown[],
    bajantes: [] as unknown[],
    areas: [] as unknown[],
    nptLevels: [] as unknown[],
    crossFloorGhosts: [] as unknown[],
    guideLines: [] as unknown[],
    selId: null as string | null,
    activeRamal: null,
    activeArea: null,
    _netCounts: {},
    _dirty: true,
    render: () => {},
  };
}

describe('ramalFinalDerivacion sobrevive a serializeWork → applyWorkData', () => {
  it('ramal marcado: la marca viaja el roundtrip completo (JSON incluido)', () => {
    const marcado = {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [0, 0],
        [10, 0],
      ],
      totalL: 10,
      ramalFinalDerivacion: true,
    };
    const normal = {
      id: 'RRCI2',
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [10, 0],
        [20, 0],
      ],
      totalL: 10,
    };
    const work = serializeWork({ ...baseEngine, ramales: [marcado, normal], bajantes: [] });
    // serializeWork no elimina campos del ramal: el flag sale en el JSON del doc.
    expect(JSON.stringify(work)).toContain('ramalFinalDerivacion');

    const motor = motorVacio();
    applyWorkData(motor, JSON.parse(JSON.stringify(work)) as PlanoWorkData);
    const [r1, r2] = motor.ramales as Array<{ id: string; ramalFinalDerivacion?: boolean }>;
    expect(r1.ramalFinalDerivacion).toBe(true);
    // El ramal sin marca no la gana (ausente = undefined, nunca false fantasma).
    expect(r2.ramalFinalDerivacion).toBeUndefined();
    expect(motor._dirty).toBe(false);
  });

  it('al quitar la marca, la recarga del doc la deja fuera (roundtrip sin el flag)', () => {
    const sinMarca = {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [0, 0],
        [10, 0],
      ],
      totalL: 10,
    };
    const work = serializeWork({ ...baseEngine, ramales: [sinMarca], bajantes: [] });
    const motor = motorVacio();
    applyWorkData(motor, JSON.parse(JSON.stringify(work)) as PlanoWorkData);
    expect(JSON.stringify(work)).not.toContain('ramalFinalDerivacion');
    expect(
      (motor.ramales[0] as { ramalFinalDerivacion?: boolean }).ramalFinalDerivacion,
    ).toBeUndefined();
  });
});

// El botón «Definir como ramal final de derivación» se deshabilita cuando motivoDerivFinal
// devuelve un motivo. Un montante DESPLAZADO en el piso (fantasma entrepisos) se dibuja en
// x + desplazamientos[nivel].dx: comparar x,y crudos lo hacía invisible desde el hito.
describe('motivoDerivFinal: posición dibujada del montante', () => {
  const ramal = {
    id: 'RRCI1',
    net: 'rci',
    tipo: 'ramal',
    pts: [
      [40, 30],
      [100, 30],
    ],
  } as unknown as PlanoRamal;
  const otro = {
    id: 'RRCI2',
    net: 'rci',
    tipo: 'ramal',
    pts: [
      [100, 30],
      [100, 80],
    ],
  } as unknown as PlanoRamal;
  const montante = {
    id: 'MRCI1',
    code: 'MRCI1',
    net: 'rci',
    tipo: 'montante',
    x: 0,
    y: 0,
    desplazamientos: { P1: { dx: 40, dy: 30 } },
  } as unknown as PlanoBajante;

  it('un extremo toca el montante desplazado y el otro otro ramal → se puede marcar', () => {
    expect(
      motivoDerivFinal(
        { ramales: [ramal, otro], bajantes: [montante], nivelActual: { label: 'P1' } },
        ramal,
      ),
    ).toBeNull();
  });

  it('en otro piso (sin desplazamiento) el mismo montante no se toca', () => {
    expect(
      motivoDerivFinal(
        { ramales: [ramal, otro], bajantes: [montante], nivelActual: { label: 'P2' } },
        ramal,
      ),
    ).toContain('Ningún extremo toca');
  });

  it('el otro extremo debe tocar otro ramal rci', () => {
    expect(
      motivoDerivFinal(
        { ramales: [ramal], bajantes: [montante], nivelActual: { label: 'P1' } },
        ramal,
      ),
    ).toContain('otro extremo');
  });
});
