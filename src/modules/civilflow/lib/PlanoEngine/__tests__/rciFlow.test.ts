/**
 * Tests de la flecha de flujo rci (rciFlow): flechaAlInicio dice si la flecha apunta al
 * extremo donde empieza la siembra de rociadores (pts[0]). Cubre los tres estados: flecha al
 * inicio, flecha al fin y sin flujo resuelto (manda el rociador del extremo inicial).
 */
import { describe, expect, it } from 'vitest';
import { flechaAlInicio } from '../renderers/rciFlow.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Ramal rci (Red Contra Incendio) recto con los campos obligatorios; `extra` pisa accesorios u otros datos. */
function ramalDe(id: string, pts: number[][], extra: Partial<PlanoRamal> = {}): PlanoRamal {
  return {
    id,
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 10,
    label: id,
    ini: '',
    fin: '',
    piso: '1',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '',
    pendiente: 2,
    ...extra,
  } as PlanoRamal;
}

/** Engine mínimo que consume flujoRciDelPlano: ramales, bajantes y fantasmas entrepisos. */
function motorDe(ramales: PlanoRamal[], bajantes: unknown[] = []): IPlanoEngineCore {
  return {
    _loadedPlanId: 'p1',
    _revRciFlujo: 1,
    ramales,
    bajantes,
    crossFloorGhosts: [],
  } as unknown as IPlanoEngineCore;
}

/** Montante rci (Red Contra Incendio) dibujado en (x, y): su presencia fija el extremo de derivación del tronco. */
function montanteEn(x: number, y: number): unknown {
  return { id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x, y };
}

describe('flechaAlInicio', () => {
  it('flecha al inicio: la derivación llega por el extremo FINAL del trazo', () => {
    // Montante en pts[1] → el tronco fluye del fin al inicio → la flecha mira a pts[0].
    const r = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    expect(flechaAlInicio(motorDe([r], [montanteEn(100, 0)]), r)).toBe(true);
  });

  it('flecha al fin: la derivación llega por el extremo INICIAL del trazo', () => {
    // Montante en pts[0] → el agua entra por el inicio y la flecha mira al otro extremo.
    const r = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    expect(flechaAlInicio(motorDe([r], [montanteEn(0, 0)]), r)).toBe(false);
  });

  it('sin flujo resuelto: manda el rociador del extremo inicial', () => {
    // Sin montante y con rociador en pts[0], el ramal queda fuera del tronco (sin sentido
    // calculado) y el fallback orienta la flecha hacia el rociador del inicio.
    const r = ramalDe(
      'RRCI1',
      [
        [0, 0],
        [100, 0],
      ],
      { accesorioInicio: 'rociadorNF#1' },
    );
    expect(flechaAlInicio(motorDe([r]), r)).toBe(true);
  });

  it('sin flujo resuelto y rociador solo en el fin: la flecha NO apunta al inicio', () => {
    const r = ramalDe(
      'RRCI1',
      [
        [0, 0],
        [100, 0],
      ],
      { accesorioFin: 'rociadorNF#2' },
    );
    expect(flechaAlInicio(motorDe([r]), r)).toBe(false);
  });
});
