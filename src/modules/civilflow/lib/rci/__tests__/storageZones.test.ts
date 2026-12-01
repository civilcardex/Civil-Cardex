/** Guardar zonas exige TODOS los campos: `faltan` detecta cualquier vacío; las alturas
 *  inválidas se reportan aparte. Ej: ficha sin palé → faltan=true, no se puede guardar. */
import { describe, expect, it } from 'vitest';
import { evaluarZona, MISCELANEO_ZONA } from '../storageZones.ts';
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
