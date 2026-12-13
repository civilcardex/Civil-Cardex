import { describe, expect, it } from 'vitest';
import { etiquetaDeTee } from '../accessoriesTable/teeReducerChoice.ts';
import type { RamalDibujo, TribDibujo } from '../accessoriesTable/collection.ts';

// Caracterización de la decisión que vivía como closure addTeeRow dentro de calcularBushing:
// la etiqueta de tres brazos (principal × continuación × derivación) o una sola medida.

const host = {
  id: 'H',
  pts: [
    [0, 0],
    [10, 0],
  ],
};

const dibujo = (id: string, pts: number[][]): TribDibujo & RamalDibujo => ({
  id,
  label: id,
  diametro: '',
  pts,
  planId: 'P1',
});

describe('etiquetaDeTee', () => {
  it('tres diámetros: principal, continuación colineal y derivación perpendicular', () => {
    const ctx = {
      pulgById: { CONT: 2, BR: 3 },
      tribDrawing: [
        dibujo('BR', [
          [5, 0],
          [5, 6],
        ]),
      ],
      drawingRamales: [
        dibujo('CONT', [
          [5, 0],
          [12, 0],
        ]),
      ],
    };
    expect(etiquetaDeTee('4"', [5, 0], host, ctx)).toBe('4"×2"×3"');
  });

  it('sin derivación cae a una sola medida aunque haya continuación', () => {
    const ctx = {
      pulgById: { CONT: 2 },
      tribDrawing: [],
      drawingRamales: [
        dibujo('CONT', [
          [5, 0],
          [12, 0],
        ]),
      ],
    };
    expect(etiquetaDeTee('4"', [5, 0], host, ctx)).toBe('4"');
  });

  it('sin punto del marcador o sin tramos del host devuelve la medida principal', () => {
    const ctx = {
      pulgById: { BR: 3 },
      tribDrawing: [
        dibujo('BR', [
          [5, 0],
          [5, 6],
        ]),
      ],
      drawingRamales: [],
    };
    expect(etiquetaDeTee('4"', undefined, host, ctx)).toBe('4"');
    expect(etiquetaDeTee('4"', [0, 0], { id: 'H', pts: [[0, 0]] }, ctx)).toBe('4"');
  });

  it('en empate de distancia gana el tributario escaneado primero', () => {
    const ctx = {
      pulgById: { TRIB: 3, RAM: 5 },
      tribDrawing: [
        dibujo('TRIB', [
          [5, 0],
          [5, 6],
        ]),
      ],
      drawingRamales: [
        dibujo('RAM', [
          [5, 0],
          [5, -6],
        ]),
      ],
    };
    expect(etiquetaDeTee('4"', [5, 0], host, ctx)).toBe('4"×4"×3"');
  });

  it('extremos a 1px o más del marcador no cuentan como brazo', () => {
    const ctx = {
      pulgById: { LEJOS: 3 },
      tribDrawing: [
        dibujo('LEJOS', [
          [6, 0],
          [6, 6],
        ]),
      ],
      drawingRamales: [],
    };
    expect(etiquetaDeTee('4"', [5, 0], host, ctx)).toBe('4"');
  });
});
