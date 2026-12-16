/** La pestaña Normativa se alimenta del país del proyecto: secciones nacionales solo donde
 *  aplican y criterios generados desde el perfil (nada de rangos editables). Ej: Perú → RNE
 *  IS.010 con 10 m.c.a. (metros de columna de agua) en red y 2 en aparato. */
import { describe, expect, it } from 'vitest';
import { perfilDe } from '../../constants/countryStandards.ts';
import { perfilRciDe } from '../../constants/rciCountryStandards.ts';
import { criteriosPais } from './CountryCriteria.tsx';
import { SECCIONES, seccionesParaPais, seccionesPorPais, URLS_NORMAS } from './regulationsData.ts';

describe('normativa por país', () => {
  it('Colombia ve sus normas nacionales; Perú solo las comunes', () => {
    const co = seccionesParaPais('CO', 'todos').map((s) => s.id);
    const pe = seccionesParaPais('PE', 'todos').map((s) => s.id);
    expect(co).toContain('ntc1500');
    expect(pe).not.toContain('ntc1500');
    expect(pe).not.toContain('nsr10');
    expect(pe).toContain('nfpa13');
    expect(pe).toContain('tables');
  });

  it('el filtro por red respeta el país (NTC 3728 no aparece en Perú)', () => {
    const pe = seccionesParaPais('PE', 'gas').map((s) => s.id);
    expect(pe).not.toContain('ntc3728');
    expect(pe).toContain('tables');
  });

  it('las pestañas se sustituyen por las normas del país (no por una tarjeta genérica)', () => {
    const pe = seccionesPorPais(perfilDe('Perú'), perfilRciDe('Perú'));
    const titulos = pe.map((s) => s.titulo);
    expect(titulos.some((t) => t.includes('RNE IS.010'))).toBe(true);
    expect(titulos.some((t) => t.includes('IS.010 7'))).toBe(true);
    expect(titulos.some((t) => t.includes('RNE EM.040'))).toBe(true);
    expect(titulos.some((t) => t.includes('RNE A.130'))).toBe(true);
    expect(titulos.some((t) => t.includes('NFPA 13'))).toBe(true);
    expect(titulos.some((t) => t.includes('NTC 1500'))).toBe(false);
    const cl = seccionesPorPais(perfilDe('Chile'), perfilRciDe('Chile'));
    expect(cl.some((s) => s.titulo.includes('OGUC Título 4 Cap. III'))).toBe(true);
  });

  it('cada pestaña normativa trae enlace público', () => {
    for (const pais of ['CO', 'PE', 'EC', 'CL', 'AR', 'BO']) {
      const perfil = perfilDe(pais);
      const secciones =
        perfil.id === 'CO' ? SECCIONES : seccionesPorPais(perfil, perfilRciDe(pais));
      expect(secciones.every((s) => !s.url || /^https:\/\//.test(s.url))).toBe(true);
      expect(URLS_NORMAS[perfil.id]).toBeTruthy();
    }
    const nfpa = seccionesPorPais(perfilDe('Perú'), perfilRciDe('Perú')).find(
      (s) => s.id === 'nfpa13',
    )!;
    expect(nfpa.url).toContain('nfpa.org');
  });

  it('los criterios salen del perfil con coma decimal y su norma', () => {
    const filas = criteriosPais(perfilDe('Perú'), perfilRciDe('Perú'));
    const vMin = filas.find((f) => f.param === 'Velocidad mínima AF/AC')!;
    expect(vMin.valor).toBe('0,6');
    expect(vMin.norma).toContain('RNE IS.010');
    const red = filas.find((f) => f.param === 'Presión mínima en red')!;
    expect(red.valor).toBe('10');
    expect(filas.some((f) => f.red === 'rci' && f.param === 'Código local')).toBe(true);
  });

  it('cada red del perfil genera criterios y fuente (no queda una tabla vacía)', () => {
    for (const pais of ['Colombia', 'Perú', 'Ecuador', 'Chile', 'Argentina', 'Bolivia']) {
      const filas = criteriosPais(perfilDe(pais), perfilRciDe(pais));
      expect(filas.length).toBeGreaterThan(15);
      expect(filas.every((f) => !!f.norma && !!f.fuente && !!f.clase)).toBe(true);
    }
  });
});
