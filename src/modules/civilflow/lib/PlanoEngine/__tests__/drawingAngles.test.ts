import { describe, expect, it } from 'vitest';
import { segmentIntersectionPoint } from '../drawingAngles.ts';

// Cruce real vs. toque en punta (H-03 del dibujo, ped. usuario 2026-12-04): un trazo que
// termina SOBRE otro (extremo o cuerpo) es una conexión, no un cruce; el aviso «Cruce de
// líneas no permitido» solo debe salir cuando los dos tramos se atraviesan de verdad.
describe('segmentIntersectionPoint', () => {
  it('cruce de verdad (interior de ambos): devuelve el punto', () => {
    expect(segmentIntersectionPoint([0, 0], [10, 0], [5, -5], [5, 5])).toEqual([5, 0]);
  });

  it('llegar al extremo del otro (T): no es cruce', () => {
    expect(segmentIntersectionPoint([0, 0], [5, 0], [5, -5], [5, 5])).toBeNull();
  });

  it('terminar a 0,2 px del otro por redondeo del trazado: tampoco es cruce', () => {
    // Tolerancia de dibujo (0,5 px), antes 0,001 px: el contacto se contaba como cruce.
    expect(segmentIntersectionPoint([0, 0], [5.2, 0], [5, -5], [5, 5])).toBeNull();
    expect(segmentIntersectionPoint([0, 0], [5, 0], [5, -5], [5, 0.2])).toBeNull();
  });

  it('pasar de largo rozando el extremo a 0,6 px: sigue siendo cruce', () => {
    expect(segmentIntersectionPoint([0, 0], [6, 0], [5, -5], [5, 5])).toEqual([5, 0]);
  });

  it('segmentos paralelos o colineales: sin cruce', () => {
    expect(segmentIntersectionPoint([0, 0], [10, 0], [0, 5], [10, 5])).toBeNull();
    expect(segmentIntersectionPoint([0, 0], [10, 0], [5, 0], [15, 0])).toBeNull();
  });
});
