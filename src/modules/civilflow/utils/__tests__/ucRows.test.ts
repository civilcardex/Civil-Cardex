import { describe, it, expect, beforeEach } from 'vitest';
import { computeUcTable } from '../ucRows.ts';
import { saveToStorage } from '../../services/storageService.ts';
import type { ApsItem } from '../../context/ApparatusContext.tsx';
import type { Tramo } from '../../context/tramosReducer.ts';

/**
 * Memoria "Cálculo de unidades de consumo": debe contar lo MISMO que la pantalla (CalcUC) y usar
 * el MISMO catálogo resuelto del proyecto (aps). Ej: lavamanos editado a 1 UC duplica el total de
 * una red con 2 lavamanos.
 */

beforeEach(() => {
  localStorage.clear();
});

const tramo = (over: Partial<Tramo> & { id: string }): Tramo =>
  ({ piso: 1, fixtures: {}, ...over }) as Tramo;

const apsItem = (id: string, ucaf: number, ucac = ucaf): ApsItem =>
  ({
    id,
    s: id,
    n: id,
    g: 'h',
    ucaf,
    ucac,
    ud: 0,
    pmin: 0,
    pmax: 0,
    qg: 0,
    ctrl: 'Llave',
    _blkUd: true,
  }) as ApsItem;

const sumRow = (rows: (string | number)[][]) => rows[rows.length - 1];

describe('computeUcTable · catálogo resuelto y conteo propio', () => {
  it('usa la UC editada del proyecto en las columnas y en el total', () => {
    const table = computeUcTable(
      'af',
      [tramo({ id: 'RS1', _key: 'RS1', fixtures: { lvm: 2 } })],
      [apsItem('lvm', 1)],
    )!;
    expect(table.headers).toContain('Lavamanos\n(1 UC)');
    expect(sumRow(table.rows)).toContain('2 × 1 UC');
    expect(sumRow(table.rows)).toContain(2);
  });

  it('respeta un override de 0 UC (no vuelve al valor de fábrica)', () => {
    const table = computeUcTable(
      'af',
      [tramo({ id: 'RS1', _key: 'RS1', fixtures: { lvm: 2 } })],
      [apsItem('lvm', 0)],
    )!;
    expect(table.headers).toContain('Lavamanos\n(0 UC)');
    expect(sumRow(table.rows)).toContain('2 × 0 UC');
    expect(sumRow(table.rows)).toContain(0);
  });

  it('descuenta lo heredado: un aparato en un ramal y en su padre cuenta una vez', () => {
    saveToStorage('aparatos_heredados_v1', { 'af-RS2-P1': { lvm: 1 } });
    const tramos = [
      tramo({ id: 'RS1', _key: 'RS1-P1', _aparatosKey: 'af-RS1-P1', fixtures: { lvm: 1 } }),
      tramo({ id: 'RS2', _key: 'RS2-P1', _aparatosKey: 'af-RS2-P1', fixtures: { lvm: 3 } }),
    ];
    const table = computeUcTable('af', tramos, [])!;
    // Crudo sería 4 lavamanos; propia = 1 + (3 − 1) = 3.
    expect(sumRow(table.rows)).toContain('3 × 0.5 UC');
    expect(sumRow(table.rows)).toContain(1.5);
  });

  it('distingue el mismo id de ramal en dos pisos con cargas distintas', () => {
    const tramos = [
      tramo({ id: 'RAF1', _key: 'RAF1-P1', piso: 1, fixtures: { lvm: 4 } }),
      tramo({ id: 'RAF1', _key: 'RAF1-P2', piso: 2, fixtures: { lvm: 16 } }),
    ];
    const table = computeUcTable('af', tramos, [])!;
    const colTotal = table.headers.indexOf('Total');
    expect(table.rows[0][colTotal]).toBe(2);
    expect(table.rows[1][colTotal]).toBe(8);
  });
});
