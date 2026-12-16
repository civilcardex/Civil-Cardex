// Parser numérico único del motor RCI (Red Contra Incendio): parseNumEs vive en fmtEs.ts y
// hydraulics.ts lo reexporta como num(), así campos con/sin rango y fmtEntradaNum comparten
// una sola interpretación. Antes, «3.5,2» daba 35,2 y «1,234.56» daba 1,23456 en silencio.
import { describe, it, expect } from 'vitest';
import { fmtEntradaNum, fmtEs, parseNumEs } from '../fmtEs.ts';
import { num } from '../hydraulics.ts';

/** Formas válidas: número JS finito, entero plano, decimal con punto o coma (incluido
 *  «5.»/«.5» de los campos con rango), miles es-CO bien agrupados con coma decimal y cero. */
const VALIDOS: Array<[unknown, number]> = [
  [0, 0],
  [5.3, 5.3],
  [-2.5, -2.5],
  [1066.2, 1066.2],
  ['0', 0],
  ['-0', 0],
  ['175', 175],
  [' 4,3 ', 4.3],
  ['+3,5', 3.5],
  ['−2,5', -2.5],
  ['4.3', 4.3],
  ['5.', 5],
  ['.5', 0.5],
  ['-.5', -0.5],
  ['4,3', 4.3],
  ['4,', 4],
  [',5', 0.5],
  ['1234,56', 1234.56],
  ['1066,2', 1066.2],
  ['1.066,20', 1066.2],
  ['-1.066,20', -1066.2],
  ['12.345.678,9', 12345678.9],
  ['1.066,', 1066],
  ['0,00', 0],
  ['0007,50', 7.5],
];

/** Rechazados (null): sin dato, grupos mal formados, formato en-US con ambos separadores,
 *  separador repetido sin coma decimal, no decimales (exponente, hex, fracción, texto),
 *  infinitos y tipos que no son número ni texto. */
const RECHAZADOS: unknown[] = [
  '',
  '   ',
  null,
  undefined,
  true,
  {},
  [],
  NaN,
  Infinity,
  -Infinity,
  'Infinity',
  '-Infinity',
  'NaN',
  '3.5,2',
  '12.34,56',
  '1.2345,67',
  '1234.567,89',
  '1.23,4',
  '1..066,20',
  '1,234.56',
  '12,345,678.9',
  '1,2,3',
  '1.234.567',
  '3.5.2',
  '1e3',
  '1E3',
  '0x10',
  'abc',
  '12a',
  'a12',
  '1/2',
  '1 234',
  '5%',
  '--5',
  '5-',
  '.',
  ',',
  '-',
  '+',
  '−',
  '9'.repeat(400),
];

describe('parseNumEs · válidos (y num() de hydraulics da lo mismo)', () => {
  it.each(VALIDOS)('%j → %s', (v, esperado) => {
    expect(parseNumEs(v)).toBe(esperado);
    expect(num(v)).toBe(esperado);
  });

  it('normaliza −0 a 0', () => {
    expect(Object.is(parseNumEs('-0'), 0)).toBe(true);
    expect(Object.is(parseNumEs(-0), 0)).toBe(true);
  });
});

describe('parseNumEs · rechazados', () => {
  it.each(RECHAZADOS.map((v) => [v] as [unknown]))('%j → null', (v) => {
    expect(parseNumEs(v)).toBeNull();
    expect(num(v)).toBeNull();
  });
});

describe('parseNumEs · ida y vuelta con fmtEs', () => {
  it.each([0, 5.3, -2.5, 1066.2, 1234567.89])('fmtEs(%s) se parsea de vuelta', (x) => {
    expect(parseNumEs(fmtEs(x))).toBe(x);
    expect(fmtEntradaNum(fmtEs(x))).toBe(fmtEs(x));
  });
});

describe('fmtEntradaNum · normaliza a coma decimal o deja el texto tal cual', () => {
  it.each([
    ['', ''],
    ['   ', '   '],
    ['5.3', '5,30'],
    ['5,3', '5,30'],
    ['1.066,20', '1.066,20'],
    ['1066.2', '1.066,20'],
    ['-2,5', '-2,50'],
    ['0', '0,00'],
    ['3.5,2', '3.5,2'],
    ['1,234.56', '1,234.56'],
    ['abc', 'abc'],
    ['Infinity', 'Infinity'],
    ['1e3', '1e3'],
  ] as Array<[string, string]>)('%j → %j', (v, esperado) => {
    expect(fmtEntradaNum(v)).toBe(esperado);
  });
});
