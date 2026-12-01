/** Guardar zonas exige TODOS los campos: `faltan` detecta cualquier vacío; las alturas
 *  inválidas se reportan aparte. Ej: ficha sin palé → faltan=true, no se puede guardar. */
import { describe, expect, it } from 'vitest';
import { evaluarZona, indexarZonasPorPiso, MISCELANEO_ZONA, pisoDeZona } from '../storageZones.ts';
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
    pale: 'Madera',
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
    ['pale', { pale: '' }],
    ['arrume', { arrume: '' }],
    ['recinto', { recinto: '' }],
    ['area', { area: '' }],
    ['pila', { pila: '' }],
  ])('falta %s → faltan=true (bloquea el guardado)', (_campo, cambio) => {
    expect(evaluarZona({ ...completa(), ...cambio }, piso).faltan).toBe(true);
  });

  it('techo vacío hereda la altura del piso y NO bloquea', () => {
    expect(evaluarZona({ ...completa(), techo: '' }, piso).faltan).toBe(false);
  });

  it('arrume ≥ techo → alturasInvalidas=true', () => {
    expect(evaluarZona({ ...completa(), arrume: '5' }, piso).alturasInvalidas).toBe(true);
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
