/**
 * Entradas literales compartidas por las suites del modelo de filas RCI
 * (Red Contra Incendio): solo datos de entrada, sin resultados precalculados
 * ni expectativas derivadas del código bajo prueba. Cada llamada construye
 * objetos nuevos, así una prueba puede mutar su entrada sin contaminar a otra.
 * Ej: `const st = crearEstadoEjemplo(); st.local.exigeSP = 'No';`
 */
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import type { RciState } from '../../../lib/rci/types.ts';

/** Estado de entrada del ejemplo de verificación (edificio de 3 pisos), nuevo en cada llamada. */
export function crearEstadoEjemplo(): RciState {
  return ejemploVerificacion();
}

/** Ramal RCI (Red Contra Incendio) con `rociadores` aparatos en sus vértices. Ej: un ramal de 5 rociadores mide 22.2 m. */
function ramalRci(id: string, pts: number[][], totalL: number, rociadores: number): RawElement {
  const accMed: Record<string, string> = {};
  for (let i = 0; i < rociadores; i++) accMed[`accMed${i}`] = 'rociador';
  return { id, net: 'rci', tipo: 'ramal', pts, totalL, accMed, material: 'Acero SCH 40' };
}

/**
 * Dibujo mínimo para el flujo completo: T1 (planta) → T2 (a la derivación del
 * montante) y 2 ramales con rociadores. Objetos y arreglos nuevos en cada llamada.
 * Ej: `extraerGris([{ planId: '9', label: 'P1', npt: 0, doc: crearDocumentoPlantaRci() }])`
 */
export function crearDocumentoPlantaRci(): DrawingData {
  return {
    ramales: [
      {
        id: 't1',
        material: 'Acero SCH 40',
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
        material: 'Acero SCH 40',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [3.87, 0],
          [5.79, 0],
        ],
        totalL: 1.92,
      },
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
    ],
    bajantes: [
      {
        id: 'm1',
        net: 'rci',
        tipo: 'montante',
        code: 'MRCI1',
        x: 5.79,
        y: 0,
        material: 'Acero SCH 10',
      },
    ],
  };
}
