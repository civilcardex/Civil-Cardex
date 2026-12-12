import { describe, expect, it } from 'vitest';
import {
  engineDeDoc,
  evaluarPisoRci,
  type IncidenciaRci,
  type PisoRciCtx,
  type RamalRciIn,
} from './closeValidationRciFloor.ts';
import { cmToPlanePx } from '../../lib/PlanoEngine/planoCoords.ts';

// H-07 (auditoría 2026-12-11): la evaluación de UN piso se prueba con geometría, escala y
// límites como entradas — sin estado vivo (localStorage) ni documentos de planos. La
// integración completa sigue viviendo en closeValidation.test (revisarRciCierre).

// Escala de prueba: 0,05 m por px de plano. PX(m) convierte metros a px de plano con
// cmToPlanePx (la conversión del motor); muroH/muroV son muros de 4000 px y ctxDe trae
// dmM en 2,3 m (el tope de distancia máxima a muro de los casos), con sM/lM en null.
const SC = 0.05;
const PX = (m: number) => cmToPlanePx(SC, m * 100);
const muroH = (y: number) => ({
  esMuro: true,
  pts: [
    [0, y],
    [4000, y],
  ],
});
const muroV = (x: number) => ({
  esMuro: true,
  pts: [
    [x, 0],
    [x, 4000],
  ],
});

function ctxDe(over: Partial<PisoRciCtx> & { ramales: RamalRciIn[] }): PisoRciCtx {
  return {
    piso: 'P1',
    muros: [],
    ramalesPlano: over.ramales,
    scaleM: SC,
    sM: null,
    dmM: 2.3,
    lM: null,
    engineDe: (muros) => engineDeDoc(muros, over.ramales, SC),
    ...over,
  };
}

describe('evaluarPisoRci (directo, sin visor)', () => {
  it('ramal en L junto a dos muros: mínimo + DMR con piso, regla, medida y límite', () => {
    const ramal: RamalRciIn = {
      id: 'RRCI1',
      label: 'RRCI1',
      net: 'rci',
      pts: [
        [200, 60],
        [2200, 60],
        [2200, 800],
      ],
      accesorioInicio: 'rociador',
      accesorioFin: 'rociador',
    };
    const out: IncidenciaRci[] = [];
    evaluarPisoRci(ctxDe({ ramales: [ramal], muros: [muroH(0), muroV(100)], sM: 4, lM: 3 }), out);
    expect(out).toHaveLength(2);
    expect(out[0].piso).toBe('P1');
    expect(out[0].regla).toBe('Distancia mínima a muro');
    expect(out[0].elemento).toBe('RRCI1 · rociador');
    expect(out[0].medida).toBeCloseTo(0.08, 5);
    expect(out[0].limite).toBeCloseTo(0.1, 5);
    expect(out[0].detalle).toContain('muro');
    expect(out[1].regla).toBe('Distancia máxima a muro (DMR)');
    expect(out[1].medida).toBeCloseTo(2.78, 5);
    expect(out[1].limite).toBeCloseTo(2.3, 5);
  });

  it('sin violaciones: ramal alejado de muros y rociadores cumplidos → cero incidencias', () => {
    const ramal: RamalRciIn = {
      id: 'RRCI1',
      label: 'RRCI1',
      net: 'rci',
      pts: [
        [PX(1), PX(1)],
        [PX(3), PX(1)],
      ],
      accesorioInicio: 'rociador',
      accesorioFin: 'rociador',
    };
    const out: IncidenciaRci[] = [];
    evaluarPisoRci(ctxDe({ ramales: [ramal], muros: [muroH(0)] }), out);
    expect(out).toEqual([]);
  });

  it('S mínimo entre centros de ramales distintos: pareja por debajo de 1,80 m', () => {
    const a: RamalRciIn = {
      id: 'RRCI1',
      label: 'RRCI1',
      net: 'rci',
      pts: [
        [PX(1), PX(2)],
        [PX(3), PX(2)],
      ],
      accesorioInicio: 'rociador',
      accesorioFin: 'rociador',
    };
    const b: RamalRciIn = {
      id: 'RRCI2',
      label: 'RRCI2',
      net: 'rci',
      pts: [
        [PX(1), PX(2) + PX(1.7)],
        [PX(3), PX(2) + PX(1.7)],
      ],
      accesorioInicio: 'rociador',
      accesorioFin: 'rociador',
    };
    const out: IncidenciaRci[] = [];
    evaluarPisoRci(ctxDe({ ramales: [a, b] }), out);
    const minimos = out.filter((i) => i.regla === 'Separación mínima entre rociadores');
    expect(minimos.length).toBeGreaterThan(0);
    expect(minimos[0].medida).toBeCloseTo(1.7, 5);
    expect(minimos[0].limite).toBe(1.8);
  });
});
