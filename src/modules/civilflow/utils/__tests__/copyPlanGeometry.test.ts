import { describe, it, expect } from 'vitest';
import { transformarGeometria } from '../copyPlan/geometry.ts';
import type { CopyElement, ExtendedEngine } from '../copyPlan/types.ts';

// Regresión H-05 (auditoría 2026-12-04): la copia entre planos reescala pts y labelX/labelY con
// la calibración, pero las posiciones arrastradas de las etiquetas Inicio/Fin quedaban fuera y
// se corrían al copiar a un plano con otra escala u origen.

describe('transformarGeometria — etiquetas de extremo', () => {
  it('reescala extremosEtiquetas con el mismo factor y offsets que pts', () => {
    const ramal = {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [10, 20],
        [30, 40],
      ],
      labelX: 10,
      labelY: 20,
      extremosEtiquetas: { ini: [10, 20], fin: [30, 40] },
    } as unknown as CopyElement;
    transformarGeometria([ramal], [], 2, 5, -3, { scaleM: 0.5 } as ExtendedEngine);
    expect(ramal.pts).toEqual([
      [25, 37],
      [65, 77],
    ]);
    expect(ramal.extremosEtiquetas).toEqual({ ini: [25, 37], fin: [65, 77] });
  });

  it('sin calibración (factor 1, offsets 0) las etiquetas viajan bit-exactas', () => {
    const ramal = {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [10, 20],
        [30, 40],
      ],
      extremosEtiquetas: { fin: [12.5, 18.25] },
    } as unknown as CopyElement;
    transformarGeometria([ramal], [], 1, 0, 0, { scaleM: 0.5 } as ExtendedEngine);
    expect(ramal.extremosEtiquetas).toEqual({ fin: [12.5, 18.25] });
  });
});
