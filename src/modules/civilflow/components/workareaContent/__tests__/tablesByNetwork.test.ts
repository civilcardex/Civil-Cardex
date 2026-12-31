import { describe, it, expect } from 'vitest';

/**
 * Las tablas de obra se calculan por red y el componente principal solo las compone.
 * Ej: san/ll/af/ac -> cada hook existe y comparte f2 (dos decimales o guion).
 */
import { useSanTables } from '../useSanTables.ts';
import { useLlTables } from '../useLlTables.ts';
import { useAfTables } from '../useAfTables.ts';
import { useAcTables } from '../useAcTables.ts';
import { f2, hydraulicCells, hydraulicHeaders } from '../tableHelpers.ts';

describe('hooks de tablas por red', () => {
  it('cada red tiene su hook', () => {
    expect(typeof useSanTables).toBe('function');
    expect(typeof useLlTables).toBe('function');
    expect(typeof useAfTables).toBe('function');
    expect(typeof useAcTables).toBe('function');
  });

  it('columnas hidráulicas impresas = celdas (sin desfase: >0.15 poblada y Chequeo de Ø presente)', () => {
    const headers = hydraulicHeaders('Velocidad real (m/s)');
    const cells = hydraulicCells({
      Q: 1.5,
      n: 0.009,
      sVal: 2,
      DcalcPulg: 1.38,
      DdisPulg: 4,
      DintMm: 107.7,
      Qo: 12.86,
      Vo: 1.41,
      qqo: 0.12,
      Vreal: 1.05,
      chequeoV: 'O.K.',
      Yc: 24.52,
      Yn: 20.4,
      Froude: 1.69,
      tipoFlujo: 'Supercrítico',
      Ymax: 80.78,
      chequeoYn: 'O.K.',
      fuerzaTractiva: 0.25,
      chequeoFT: 'O.K.',
    });
    expect(cells.length).toBe(headers.length);
    expect(headers[headers.length - 1]).toBe('>0.15');
    expect(cells[cells.length - 1]).toBe('O.K.');
    expect(headers[headers.indexOf('Interior (mm)') + 1]).toBe('Chequeo');
    expect(cells[headers.indexOf('Chequeo')]).toBe('Ok');
  });

  it('chequeo de diámetro sin datos completos = No cumple; con Dcalc > Ddis = No cumple', () => {
    const base = {
      Q: 1.5,
      n: 0.009,
      sVal: 2,
      DcalcPulg: 1.38,
      DdisPulg: 4,
      DintMm: 107.7,
      Qo: 12.86,
      Vo: 1.41,
      qqo: 0.12,
      Vreal: 1.05,
      chequeoV: 'O.K.',
      Yc: 24.52,
      Yn: 20.4,
      Froude: 1.69,
      tipoFlujo: 'Supercrítico',
      Ymax: 80.78,
      chequeoYn: 'O.K.',
      fuerzaTractiva: 0.25,
      chequeoFT: 'O.K.',
    };
    const idx = hydraulicHeaders('Velocidad real (m/s)').indexOf('Chequeo');
    expect(hydraulicCells({ ...base, DdisPulg: 0 })[idx]).toBe('No cumple');
    expect(hydraulicCells({ ...base, DcalcPulg: 0 })[idx]).toBe('No cumple');
    expect(hydraulicCells({ ...base, DcalcPulg: 5 })[idx]).toBe('No cumple');
  });

  it('el helper de formato es el compartido (dos decimales o guion)', () => {
    expect(f2(1.5)).toBe('1.50');
    expect(f2(0)).toBe('-');
    expect(f2(12.345)).toBe('12.35');
  });
});
