/** Guardar zonas exige TODOS los campos: `faltan` detecta cualquier vacío; las alturas
 *  inválidas se reportan aparte. Ej: ficha sin palé → faltan=true, no se puede guardar. */
import { describe, expect, it } from 'vitest';
import {
  ARRUME_BAJO_ZONA,
  ESPECIAL_ZONA,
  evaluarZona,
  indexarZonasPorPiso,
  MISCELANEO_ZONA,
  normalizarZonaAlmacenamiento,
  pisoDeZona,
  pisosFueraDeAlcance,
  superaArrume,
} from '../storageZones.ts';
import { ejemploVerificacion } from '../example.ts';
import type { ZonaAlmacenamientoRci } from '../types.ts';

/** Ficha Misceláneo COMPLETA (todos los campos que aplica el tipo). */
function completa(): ZonaAlmacenamientoRci {
  return {
    id: 'z1',
    piso: 'p1',
    nombre: 'Archivo',
    tipo: MISCELANEO_ZONA,
    mercancia: 'Clase I',
    disposicion: 'Apilado en bloque sobre piso',
    embalaje: 'En cartón',
    estiba: 'Madera',
    arrume: '2',
    techo: '5',
    recinto: '100',
    area: '50',
    pila: '20',
    unaPila: 'Sí',
  };
}

describe('evaluarZona: validación de ficha completa', () => {
  const piso = ejemploVerificacion().pisos.rows[0];

  it('una ficha completa NO tiene faltantes ni alturas inválidas', () => {
    const r = evaluarZona(completa(), piso);
    expect(r.faltan).toBe(false);
    expect(r.alturasInvalidas).toBe(false);
  });

  it.each<[string, Partial<ZonaAlmacenamientoRci>]>([
    ['nombre', { nombre: '' }],
    ['tipo', { tipo: '' }],
    ['mercancia', { mercancia: '' }],
    ['disposicion', { disposicion: '' }],
    ['embalaje', { embalaje: '' }],
    ['estiba', { estiba: '' }],
    ['arrume', { arrume: '' }],
    ['recinto', { recinto: '' }],
    ['area', { area: '' }],
    ['pila', { pila: '' }],
  ])('falta %s → faltan=true (bloquea el guardado)', (_campo, cambio) => {
    expect(evaluarZona({ ...completa(), ...cambio }, piso).faltan).toBe(true);
  });

  it('la altura SIEMPRE es la del piso: el techo propio de fichas viejas ya no aplica', () => {
    // El piso trae htecho 5,3: el '2' guardado en la ficha se ignora (4 m de arrume es válido).
    expect(evaluarZona({ ...completa(), techo: '2', arrume: '4' }, piso).alturasInvalidas).toBe(
      false,
    );
    expect(evaluarZona({ ...completa(), techo: '' }, piso).faltan).toBe(false);
  });

  it('arrume ≥ techo del piso → alturasInvalidas=true', () => {
    expect(evaluarZona({ ...completa(), arrume: '5.4' }, piso).alturasInvalidas).toBe(true);
  });
});

describe('evaluarZona: plástico grupo A y el alcance simplificado', () => {
  // Piso con riesgo G2: el ejemplo base es «Riesgo leve» y ya estaría fuera por el piso.
  const piso = { ...ejemploVerificacion().pisos.rows[0], riesgo: 'Riesgo ordinario G2' };
  /** Ficha completa de plástico A no expandido y sin encapsular, sobre la base Misceláneo. */
  const plastico = () => ({
    ...completa(),
    mercancia: 'Plástico grupo A',
    expansion: 'No expandido',
    encapsulado: 'No',
  });

  it('misceláneo ≤ 3,66 m no expandido y sin encapsular SIGUE dentro del alcance', () => {
    const r = evaluarZona(plastico(), piso);
    expect(r.fuera).toBe(false);
    expect(r.faltan).toBe(false);
  });

  it('arrume bajo ≤ 3,66 m no expandido y sin encapsular también queda dentro', () => {
    const r = evaluarZona({ ...plastico(), tipo: ARRUME_BAJO_ZONA }, piso);
    expect(r.fuera).toBe(false);
  });

  it.each<[string, Partial<ZonaAlmacenamientoRci>]>([
    ['expandido', { expansion: 'Expandido' }],
    ['mixto en expansión', { expansion: 'Mixto' }],
    ['encapsulado', { encapsulado: 'Sí' }],
    ['expansión sin decidir', { expansion: '' }],
    ['por encima de 3,66 m', { arrume: '4' }],
    ['tipo alto o de diseño específico', { tipo: ESPECIAL_ZONA }],
    ['en rack de una fila', { disposicion: 'Rack de una fila' }],
    ['en estantería', { disposicion: 'Estantería' }],
  ])('plástico A %s → fuera del alcance simplificado', (_caso, cambio) => {
    expect(evaluarZona({ ...plastico(), ...cambio }, piso).fuera).toBe(true);
  });

  it('disposición sin informar → pendiente de datos, NO fuera', () => {
    for (const disposicion of ['', 'Por determinar']) {
      const r = evaluarZona({ ...plastico(), disposicion }, piso);
      expect(r.fuera).toBe(false);
      expect(r.faltan).toBe(true);
      expect(r.estado).toBe('Pendiente de datos');
    }
  });
});

describe('normalizarZonaAlmacenamiento: fichas viejas con `pale`', () => {
  it('sin `pale` la ficha queda intacta', () => {
    const z = completa();
    expect(normalizarZonaAlmacenamiento(z)).toBe(z);
  });

  it.each<[string, string]>([
    ['Sin palé', 'Sin estiba'],
    ['Madera', 'Madera'],
    ['Plástico reforzado', 'Plástico reforzado'],
    ['Plástico no reforzado', 'Plástico no reforzado'],
    ['Otro caso', 'Otro caso'],
  ])('pale %s → estiba %s y `pale` desaparece', (pale, estiba) => {
    const z = normalizarZonaAlmacenamiento({ ...completa(), estiba: undefined, pale });
    expect(z.estiba).toBe(estiba);
    expect('pale' in z).toBe(false);
  });

  it('si `estiba` ya viene, manda ella y `pale` se elimina igual', () => {
    const z = normalizarZonaAlmacenamiento({ ...completa(), estiba: 'Metal', pale: 'Sin palé' });
    expect(z.estiba).toBe('Metal');
    expect('pale' in z).toBe(false);
  });
});

describe('indexarZonasPorPiso: agrupa por clave viva y aparta huérfanas', () => {
  const z = (id: string, piso: string): ZonaAlmacenamientoRci => ({ ...completa(), id, piso });

  it('agrupa por clave conservando el orden original de las fichas', () => {
    const { porPiso, huerfanas } = indexarZonasPorPiso(new Set(['p1', 'p2']), [
      z('a', 'p1'),
      z('b', 'p2'),
      z('c', 'p1'),
    ]);
    expect(porPiso.get('p1')?.map((x) => x.id)).toEqual(['a', 'c']);
    expect(porPiso.get('p2')?.map((x) => x.id)).toEqual(['b']);
    expect(huerfanas).toEqual([]);
  });

  it('ficha sin piso o con piso que ya no existe → huérfana, en su orden original', () => {
    const { porPiso, huerfanas } = indexarZonasPorPiso(new Set(['p1']), [
      z('x', 'p9'),
      z('y', ''),
      z('z', 'p1'),
    ]);
    expect(porPiso.get('p1')?.map((x) => x.id)).toEqual(['z']);
    expect(huerfanas.map((x) => x.id)).toEqual(['x', 'y']);
  });

  it('pisoDeZona prefiere el planId y cae a la planta cuando no hay id', () => {
    expect(pisoDeZona({ planId: '12', planta: 'P1' })).toBe('12');
    expect(pisoDeZona({ planId: '', planta: 'P1' })).toBe('P1');
  });
});

describe('arrume máximo 3,66 m inclusive (ped. usuario 2026-12-03)', () => {
  const piso = {
    ...ejemploVerificacion().pisos.rows[0],
    planId: undefined,
    planta: 'p1',
    nombre: 'P1',
    riesgo: 'Riesgo ordinario G2',
  };

  it.each<[string, boolean]>([
    ['3.659', false],
    ['3.660', false],
    ['3.66', false],
    ['3.661', true], // no se redondea a 3,66 para admitirlo
    ['4', true],
  ])('arrume %s m → fuera del alcance = %s', (arrume, fuera) => {
    const r = evaluarZona({ ...completa(), arrume }, piso);
    expect(r.fuera).toBe(fuera);
    expect(superaArrume(r)).toBe(fuera);
  });

  it('por debajo del límite NO equivale a aprobar: sigue requiriendo revisión técnica', () => {
    const r = evaluarZona({ ...completa(), arrume: '3.6' }, piso);
    expect(r.estado).toBe('Datos completos · requiere revisión técnica');
  });

  it('el estado nombra el arrume tal cual se digitó (3,661 no se redondea)', () => {
    expect(evaluarZona({ ...completa(), arrume: '3.661' }, piso).estado).toBe(
      'Fuera del alcance · arrume 3,661 m > 3,66 m',
    );
  });

  it('pisosFueraDeAlcance lista solo los pisos con una zona que excede', () => {
    const rows = [piso, { ...piso, planta: 'p2', nombre: 'P2' }];
    const zonas = [completa(), { ...completa(), id: 'z2', piso: 'p2', arrume: '4' }];
    expect(pisosFueraDeAlcance(rows, zonas)).toEqual(['P2']);
    expect(pisosFueraDeAlcance(rows, zonas, [0])).toEqual([]);
    expect(pisosFueraDeAlcance(rows, undefined)).toEqual([]);
  });
});
