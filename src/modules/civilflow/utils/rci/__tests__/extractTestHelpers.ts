/**
 * Fábricas compartidas de los tests del extractor RCI (Red Contra Incendio)
 * (extract.test.ts y hermanos). Sin estado mutable: cada llamada construye documentos
 * nuevos, así que ningún test contamina a otro a través de estos helpers.
 * `docConector` no vive aquí: solo lo usa el bloque de conectores, que se movió
 * completo a extractGeometryNodes.test.ts.
 */
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import type { PisoRciFuente } from '../extract.ts';

/** Un trazo rci (pts en metros) con `n` rociadores dibujados en sus primeros n vértices.
 *  Ej: `ramalRci('r1', [[0, -22.2], [0, 0]], 22.2, 5)` dibuja 5 rociadores en 22,20 m. */
export function ramalRci(
  id: string,
  pts: number[][],
  totalL: number,
  rociadores: number,
  extra: Partial<RawElement> = {},
): RawElement {
  const accMed: Record<string, string> = {};
  for (let i = 0; i < rociadores; i++) accMed[`accMed${i}`] = 'rociador';
  return { id, net: 'rci', tipo: 'ramal', pts, totalL, accMed, ...extra };
}

/** El montante rci de la planta, en el pie de la bajada (x en m; sin altDeriv: aplica el 2,5 m por defecto). */
export function montanteRci(extra: Partial<RawElement> = {}): RawElement {
  return { id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 5.79, y: 0, ...extra };
}

/** Planta del ejemplo de un piso (longitudes en m): T1 (A→B, 3.87 m) + T2 (B→montante, 1.92 m
 *  de planta), R2 colineal en A (18.67 m, 5 rociadores), R1 perpendicular en A (22.20 m, 5),
 *  R3 perpendicular en B (26.07 m, 6). Es la base geométrica de casi todo el extractor. */
export function docP1(): DrawingData {
  return {
    ramales: [
      {
        id: 't1',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [3.87, 0],
        ],
        totalL: 3.87,
      },
      {
        id: 't2',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [3.87, 0],
          [5.79, 0],
        ],
        totalL: 1.92,
      },
      ramalRci(
        'r2',
        [
          [-18.67, 0],
          [-14.936, 0],
          [-11.202, 0],
          [-7.468, 0],
          [-3.734, 0],
          [0, 0],
        ],
        18.67,
        5,
      ),
      ramalRci(
        'r1',
        [
          [0, -22.2],
          [0, -17.76],
          [0, -13.32],
          [0, -8.88],
          [0, -4.44],
          [0, 0],
        ],
        22.2,
        5,
      ),
      ramalRci(
        'r3',
        [
          [3.87, -26.07],
          [3.87, -21.725],
          [3.87, -17.38],
          [3.87, -13.035],
          [3.87, -8.69],
          [3.87, -4.345],
          [3.87, 0],
        ],
        26.07,
        6,
      ),
    ],
    bajantes: [montanteRci()],
  };
}

/** Los 3 pisos del ejemplo (P1 0,00 m / P2 6,10 m / P3 12,20 m, desordenados a propósito);
 *  solo P1 tiene trazos. El desorden prueba que el extractor ordena por cota, no por lista. */
export function pisosEjemplo(doc: DrawingData | null = docP1()): PisoRciFuente[] {
  return [
    { planId: 'p3', label: 'P3', npt: 12.2, doc: null },
    { planId: 'p1', label: 'P1', npt: 0, doc },
    { planId: 'p2', label: 'P2', npt: 6.1, doc: null },
  ];
}
