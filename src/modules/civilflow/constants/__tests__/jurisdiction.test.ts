import { describe, expect, it } from 'vitest';
import { codigoPais, esCodigoPais, normalizarPais } from '../jurisdiction.ts';

describe('identificación de país', () => {
  it.each([
    ['CO', 'CO'],
    ['PE', 'PE'],
    ['EC', 'EC'],
    ['CL', 'CL'],
    ['AR', 'AR'],
    ['BO', 'BO'],
    ['Colombia', 'CO'],
    ['  perú  ', 'PE'],
    ['PER', 'PE'],
    ['Republica del Peru', 'PE'],
    ['chile', 'CL'],
  ])('normaliza %s → %s', (entrada, esperado) => {
    expect(codigoPais(entrada)).toBe(esperado);
    expect(normalizarPais(entrada).pendiente).toBe(false);
  });

  it.each(['', '   ', null, undefined, 'México', 'MX', 'XX', 'Uruguay'])(
    'deja pendiente y conserva el original: %s',
    (entrada) => {
      const j = normalizarPais(entrada);
      expect(j.codigo).toBeNull();
      expect(j.pendiente).toBe(true);
      expect(j.original).toBe(String(entrada ?? ''));
    },
  );

  it('solo acepta los seis códigos al guardar', () => {
    expect(esCodigoPais('CO')).toBe(true);
    expect(esCodigoPais('Colombia')).toBe(false);
    expect(esCodigoPais('MX')).toBe(false);
    expect(esCodigoPais(undefined)).toBe(false);
  });
});
