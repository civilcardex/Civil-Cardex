import { describe, expect, it } from 'vitest';
import { idTrazoDeFilaTramo } from './fixedHydraulicRows.ts';

describe('idTrazoDeFilaTramo: fila de tramo → trazo del dibujo', () => {
  it.each([
    ['p1|RRCI4#s0t', 'p1', 'RRCI4'],
    ['p1|RRCI4#sendt', 'p1', 'RRCI4'],
    ['p1|t1#2', 'p1', 't1'],
    ['p1|RRCI4', 'p1', 'RRCI4'],
    ['RRCI4#s0t', 'p1', 'RRCI4'],
  ])('%s con plan %s → %s', (id, plan, esperado) => {
    expect(idTrazoDeFilaTramo(id, plan)).toBe(esperado);
  });

  it('sin mapeo declarable devuelve vacío (no se escribe el dibujo)', () => {
    expect(idTrazoDeFilaTramo('', 'p1')).toBe('');
    expect(idTrazoDeFilaTramo('p1|RRCI4##x', 'p1')).toBe('');
  });
});
