/**
 * M-02 (revisión 2026-12-11): el armado de la fila del conector del extractor RCI
 * (Red Contra Incendio) se prueba puro; la conectividad (de/a) y la caminata del
 * pipeline quedan fuera.
 */
import { describe, expect, it } from 'vitest';
import { filaDeConector, type ConectorDib } from './connectorRows.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';

/** Trazo crudo mínimo (recta de 10 m) del que cuelga el conector bajo prueba. */
const el = (over: Partial<RawElement> = {}): RawElement =>
  ({
    id: 'c1',
    net: 'rci',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [10, 0],
    ],
    ...over,
  }) as RawElement;

/** Conector ya resuelto B→C sobre ese trazo (cada test voltea qué extremo manda). */
const conector = (over: Partial<ConectorDib> = {}): ConectorDib => ({
  t: {
    id: 'p1|c1',
    el: el(),
    mat: 'Acero SCH 40',
    dn: '2"',
    L: 10,
    acc: [],
  },
  de: 'B',
  a: 'C',
  ...over,
});

const texto = (_el: RawElement, esIni: boolean) => (esIni ? 'ini' : 'fin');

describe('filaDeConector', () => {
  it('orienta el flujo hacia la derivación y voltea los textos de extremo', () => {
    const f = filaDeConector(conector(), 'B', false, texto, () => 'T7');
    expect(f).toMatchObject({
      nombre: 'T7',
      de: 'C',
      a: 'B',
      iniDibujo: 'fin',
      finDibujo: 'ini',
      id: 'p1|c1',
      desgPlanta: 10,
      dn: '2"',
      mat: 'Acero SCH 40',
      leqOtros: '',
    });
  });

  it('sin montante (sinDeriv) no voltea', () => {
    const f = filaDeConector(conector(), 'B', true, texto, () => 'T1');
    expect(f.de).toBe('B');
    expect(f.a).toBe('C');
    expect(f.iniDibujo).toBe('ini');
    expect(f.finDibujo).toBe('fin');
  });

  it('cuenta los accesorios del trazo y usa "auto" cuando falta el diámetro', () => {
    const c = conector();
    c.t.acc = [
      { tipo: 'codo45', idx: 1 },
      { tipo: 'codo90', idx: 1 },
      { tipo: 'tee', idx: 2 },
      { tipo: 'rociador#1', idx: 2 },
    ];
    c.t.dn = '';
    const f = filaDeConector(c, 'B', false, texto, () => 'T2');
    expect(f.c45).toBe(1);
    expect(f.c90).toBe(1);
    expect(f.tee).toBe(1);
    expect(f.dn).toBe('auto');
  });
});
