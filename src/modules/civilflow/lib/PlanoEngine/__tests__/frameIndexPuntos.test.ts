import { describe, it, expect } from 'vitest';
import { celdasDeSegmento, crearIndicePuntos } from '../renderers/frameIndex.ts';

/**
 * Índice de puntos por celdas (lo usa `nearBajante` de las uniones): la consulta debe ver
 * puntos de la MISMA celda y de celdas vecinas cuando el radio cruza el borde, y
 * `celdasDeSegmento` debe visitar todas las celdas que toca un segmento (lo usan los cruces).
 */

describe('crearIndicePuntos', () => {
  it('encuentra puntos dentro del radio, incluso en la celda vecina', () => {
    const idx = crearIndicePuntos([
      [31.9, 10], // celda 0 en x
      [100, 100],
    ]);
    // (32.1,10) está a 0.2 del primer punto pero en OTRA celda (1): debe cruzar el borde.
    expect(idx.cerca(32.1, 10)).toBe(true);
    expect(idx.cerca(100.4, 100)).toBe(true);
    expect(idx.cerca(33, 10)).toBe(false);
    expect(idx.cerca(500, 500)).toBe(false);
  });

  it('respeta un radio distinto del default', () => {
    const idx = crearIndicePuntos([[0, 0]]);
    expect(idx.cerca(5, 0, 10)).toBe(true);
    expect(idx.cerca(5, 0, 2)).toBe(false);
  });

  it('lista vacía: nunca hay nada cerca', () => {
    const idx = crearIndicePuntos([]);
    expect(idx.cerca(0, 0)).toBe(false);
  });
});

describe('celdasDeSegmento', () => {
  const recorrido = (x0: number, y0: number, x1: number, y1: number) => {
    const vistas = new Set<string>();
    celdasDeSegmento(x0, y0, x1, y1, (cx, cy) => vistas.add(`${cx},${cy}`));
    return vistas;
  };

  it('segmento horizontal: visita las 4 celdas que cruza', () => {
    expect([...recorrido(0, 10, 100, 10)].sort()).toEqual(['0,0', '1,0', '2,0', '3,0']);
  });

  it('diagonal exacta por la esquina: no pierde la celda de la esquina', () => {
    // En el empate el recorrido visita la vecina en x y la celda compartida de la esquina.
    expect([...recorrido(0, 0, 32, 32)].sort()).toEqual(['0,0', '1,0', '1,1']);
  });

  it('coordenada no finita: no visita nada (no quema el guard de iteraciones)', () => {
    expect(recorrido(NaN, 0, 10, 0).size).toBe(0);
    expect(recorrido(0, 0, Infinity, 0).size).toBe(0);
  });
});
