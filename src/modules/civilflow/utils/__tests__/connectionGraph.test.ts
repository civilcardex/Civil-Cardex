import { describe, it, expect } from 'vitest';
import { computeComponentTotals } from '../../lib/shared/connectionGraph.ts';

const mkTramos = (items: [string, number][]) => items.map(([k, p]) => ({ _key: k, partial: p }));

describe('computeComponentTotals', () => {
  it('suma parciales dentro del mismo componente conectado', () => {
    const tramos = mkTramos([
      ['A', 10],
      ['B', 20],
      ['C', 5],
    ]);
    const adj: Record<string, string[]> = {
      A: ['B'],
      B: ['A', 'C'],
      C: ['B'],
    };
    const result = computeComponentTotals(
      tramos,
      (t) => t._key,
      adj,
      (t) => t.partial,
    );
    expect(result['A']).toBe(35);
    expect(result['B']).toBe(35);
    expect(result['C']).toBe(35);
  });

  it('cada componente aislado suma solo sus propios valores', () => {
    const tramos = mkTramos([
      ['X', 5],
      ['Y', 10],
    ]);
    const adj: Record<string, string[]> = {};
    const result = computeComponentTotals(
      tramos,
      (t) => t._key,
      adj,
      (t) => t.partial,
    );
    expect(result['X']).toBe(5);
    expect(result['Y']).toBe(10);
  });

  it('ignora tramos sin key', () => {
    const tramos = mkTramos([
      ['A', 7],
      ['B', 3],
    ]);
    const result = computeComponentTotals(
      tramos,
      () => undefined,
      {},
      (t) => t.partial,
    );
    expect(Object.keys(result)).toHaveLength(0);
  });
});
