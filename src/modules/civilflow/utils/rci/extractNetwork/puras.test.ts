/**
 * Conteo de especiales dibujados como marca accMed (H-02): los códigos personales del
 * catálogo del proyecto cuentan solo si el extractor recibe ese catálogo; sin él,
 * el comportamiento histórico (solo estándar ESP_DEF) no cambia.
 */
import { describe, expect, it } from 'vitest';
import { espConDerivacion, conjuntoCodigosEsp, espDesdeAccMed } from './puras.ts';

describe('espDesdeAccMed · especiales dibujados (H-02)', () => {
  it('cuenta los estándar del catálogo por defecto sin conjunto explícito', () => {
    expect(espDesdeAccMed([{ tipo: 'VA' }, { tipo: 'df' }, { tipo: 'VA' }])).toBe('2VA+DF');
  });

  it('cuenta códigos personales del catálogo solo cuando vienen en el conjunto', () => {
    const acc = [{ tipo: 'AVM' }, { tipo: 'ZZ7' }, { tipo: 'ZZ7' }, { tipo: 'codo90' }];
    expect(espDesdeAccMed(acc)).toBe('');
    const codigos = conjuntoCodigosEsp([{ cod: ' avm ' }, { cod: 'ZZ7' }, { cod: '' }]);
    expect(espDesdeAccMed(acc, codigos)).toBe('AVM+2ZZ7');
    expect(espConDerivacion(espDesdeAccMed(acc, codigos))).toBe('AVM+2ZZ7+VM+DF');
  });

  it('conjuntoCodigosEsp normaliza a MAYÚSCULAS y descarta vacíos', () => {
    expect([...conjuntoCodigosEsp([{ cod: 'vm' }, {}, { cod: '  ' }])]).toEqual(['VM']);
    expect(conjuntoCodigosEsp(undefined).size).toBe(0);
  });
});
