import { describe, expect, it } from 'vitest';
import { overrideDesdePersistido, presionAtmosfericaEfectiva } from '../gasAtmosphericPressure.ts';

// Caracterización de la decisión que vivía inline en GasDesign: automática por altitud
// hasta que el usuario edita; texto inválido vuelve a la automática.
describe('presionAtmosfericaEfectiva', () => {
  it('sin override usa la presión calculada por altitud (2640 m → 73.38 kPa)', () => {
    expect(presionAtmosfericaEfectiva(2640, null)).toEqual({
      patm: '73.38',
      patmEsAuto: true,
      patmAuto: '73.38',
    });
  });

  it('override manual válido manda y deja de ser automática', () => {
    expect(presionAtmosfericaEfectiva(2640, '80')).toEqual({
      patm: '80',
      patmEsAuto: false,
      patmAuto: '73.38',
    });
  });

  it('override con coma decimal se normaliza a punto', () => {
    expect(presionAtmosfericaEfectiva(2640, '74,5')).toEqual({
      patm: '74.5',
      patmEsAuto: false,
      patmAuto: '73.38',
    });
  });

  it('override igual al automático cuenta como automática', () => {
    expect(presionAtmosfericaEfectiva(2640, '73.38')).toEqual({
      patm: '73.38',
      patmEsAuto: true,
      patmAuto: '73.38',
    });
  });

  it('texto inválido, vacío, cero o negativo vuelve a la automática', () => {
    for (const malo of ['abc', '', '0', '-5']) {
      expect(presionAtmosfericaEfectiva(2640, malo)).toEqual({
        patm: '73.38',
        patmEsAuto: true,
        patmAuto: '73.38',
      });
    }
  });

  it('acepta la altitud como texto', () => {
    expect(presionAtmosfericaEfectiva('2640', null).patm).toBe('73.38');
  });
});

describe('overrideDesdePersistido', () => {
  it('valor guardado igual al automático no es override', () => {
    expect(overrideDesdePersistido(2640, '73.38')).toBeNull();
  });

  it('valor guardado distinto se conserva como manual', () => {
    expect(overrideDesdePersistido(2640, '80')).toBe('80');
  });

  it('vacío o ausente no es override', () => {
    expect(overrideDesdePersistido(2640, '')).toBeNull();
    expect(overrideDesdePersistido(2640, null)).toBeNull();
    expect(overrideDesdePersistido(2640, undefined)).toBeNull();
  });
});
