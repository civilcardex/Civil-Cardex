/**
 * Constructores compartidos de las suites de geometría y nudos del extractor RCI
 * (Red Contra Incendio): solo datos de entrada, sin resultados precalculados ni
 * aserciones derivadas del código bajo prueba. Cada llamada construye objetos
 * nuevos, así una prueba puede mutar su entrada sin contaminar a otra.
 * Ej: `extraerGris(pisosEjemplo(docConector(null)))`
 */
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { montanteRci, ramalRci } from './extractTestHelpers.ts';

/** Planta con CONECTOR manual (doctrina HTML: «trace los tramos de nudo a nudo»): tronco con
 *  2 ramales (A y B) + trazo sin rociadores que une los extremos remotos de ambos → fila T.
 *  `conHuérfano` añade un trazo suelto que NO toca la red (sigue avisando). */
export function docConector(
  conector: number[][] | null,
  huérfano: number[][] | null = null,
): DrawingData {
  const ramales: RawElement[] = [
    {
      id: 't1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [5.79, 0],
      ],
      totalL: 5.79,
    },
    ramalRci(
      'r1',
      [
        [0, -10],
        [0, 0],
      ],
      10,
      2,
    ),
    ramalRci(
      'r2',
      [
        [3.87, -10],
        [3.87, 0],
      ],
      10,
      2,
    ),
  ];
  if (conector)
    ramales.push({
      id: 'c1',
      net: 'rci',
      tipo: 'ramal',
      pts: conector,
      totalL: 3.87,
    });
  if (huérfano)
    ramales.push({
      id: 'h1',
      net: 'rci',
      tipo: 'ramal',
      pts: huérfano,
      totalL: 2.13,
    });
  return { ramales, bajantes: [montanteRci()] };
}

/** Tronco corto (derivación en la punta x=5) + un brazo vertical colgado en A(0,0). */
export function docBrazo(brazo: RawElement): DrawingData {
  return {
    ramales: [
      {
        id: 't1',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [5, 0],
        ],
        totalL: 5,
      },
      brazo,
    ],
    bajantes: [montanteRci({ x: 5, y: 0 })],
  };
}

/** Planta común de A-PIPE-1 y A-PIPE-2: montante en (0,10), anfitrión 'inf' conectado a la red
 *  y punta intermedia v1 ('NTE1' en x=-10). Solo la ÚLTIMA punta cambia por escenario: llegan su
 *  id, las dos x de sus puntos y su `ini`. Ej: docConPuntaFinal('vrem', 20, 20, 'NREM'). */
export function docConPuntaFinal(
  idFinal: string,
  xIniFinal: number,
  xFinFinal: number,
  iniFinal: string,
): DrawingData {
  return {
    ramales: [
      ramalRci(
        'sup',
        [
          [-20, 10],
          [0, 10],
        ],
        20,
        1,
        { label: 'RRCI5' },
      ),
      {
        id: 'vert',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 10],
          [0, -10],
        ],
        totalL: 20,
        label: 'RRCI6',
        ini: 'A',
      },
      ramalRci(
        'inf',
        [
          [-20, -10],
          [20, -10],
        ],
        40,
        2,
        { label: 'RRCI8' },
      ),
      ramalRci(
        'v1',
        [
          [-10, -10],
          [-10, -30],
        ],
        20,
        2,
        { ini: 'NTE1' },
      ),
      ramalRci(
        idFinal,
        [
          [xIniFinal, -10],
          [xFinFinal, -30],
        ],
        20,
        2,
        { ini: iniFinal },
      ),
    ],
    bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
  };
}

/** Planta de A-PIPE-1: la común con la segunda punta en x=10 (ini «NTE2»). */
export function docDosTees(): DrawingData {
  return docConPuntaFinal('v2', 10, 10, 'NTE2');
}

/** Planta de A-PIPE-2: la común con la punta final en el extremo remoto x=20 (ini «NREM»). */
export function docTeeRemoto(): DrawingData {
  return docConPuntaFinal('vrem', 20, 20, 'NREM');
}

/* Ped. usuario: el tramo B→C depende de los ramales que vienen de arriba/izquierda y el flujo
 * debe propagarse B→C→D sin tramos directos inventados. Anfitrión horizontal con rociador
 * ENTRE B y C, puntas digitadas en B y C sobre su cuerpo, y punta en D al final del anfitrión. */
export function docEscalera(): DrawingData {
  return {
    ramales: [
      ramalRci(
        'sup',
        [
          [-20, 10],
          [0, 10],
        ],
        20,
        1,
        { label: 'RRCI5' },
      ),
      {
        id: 'vert',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 10],
          [0, -10],
        ],
        totalL: 20,
        label: 'RRCI6',
        ini: 'A',
      },
      {
        id: 'inf',
        net: 'rci',
        tipo: 'ramal',
        label: 'RRCI2',
        pts: [
          [-20, -10],
          [-10, -10],
          [0, -10],
          [10, -10],
          [20, -10],
        ],
        totalL: 40,
        accMed: { accMed0: 'rociador', accMed2: 'rociador', accMed4: 'rociador' },
      },
      ramalRci(
        'v1',
        [
          [-10, -10],
          [-10, -30],
        ],
        20,
        2,
        { ini: 'B' },
      ),
      ramalRci(
        'v2',
        [
          [10, -10],
          [10, -30],
        ],
        20,
        2,
        { ini: 'C' },
      ),
      ramalRci(
        'v3',
        [
          [20, -10],
          [20, -30],
        ],
        20,
        2,
        { ini: 'D' },
      ),
    ],
    bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
  };
}

/** Tronco vertical con montante arriba y anfitrión horizontal: el trazo extra entra por el tronco. */
export const docH04 = (
  extra: Partial<RawElement>,
  pts: number[][] = [
    [20, 2],
    [10, 2],
    [10, 5],
  ],
  totalL = 13,
): DrawingData => ({
  ramales: [
    {
      id: 'tronco',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [20, 0],
        [20, 10],
      ],
      totalL: 10,
    },
    ramalRci(
      'host',
      [
        [0, 5],
        [20, 5],
      ],
      20,
      1,
    ),
    ramalRci('target', pts, totalL, 1, extra),
  ],
  bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20, y: 10 }],
});
