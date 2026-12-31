/** Resumen de Informes: datos generales compactos y chips SOLO de redes con incidencias.
 *  Ej: una red «✓ OK» no genera chip; el chip de normativa desaparece (va en cada incidencia). */
import { describe, expect, it } from 'vitest';
import { dividirItems } from '../InformeResumen.tsx';

const items: [string, string, string[]?][] = [
  ['PROYECTO', 'Torre'],
  ['DIRECCIÓN', 'Calle 1'],
  ['USO', 'Mixto'],
  ['REDES/EQUIPOS', 'Agua fría · Contra incendio'],
  ['NIVELES', 'P1 · P2'],
  ['NORMATIVA', '✓ Listo · con criterios'],
  ['AGUA FRÍA', '✓ OK'],
  ['CONTRA INCENDIO', '✗ Revisar', ['Presión alta', 'Velocidad en succión']],
  ['LLUVIAS', '◌ Sin calcular'],
];

describe('dividirItems', () => {
  it('separa los datos generales y omite los chips de normativa y niveles', () => {
    const { generales } = dividirItems(items);
    expect(generales.map((x) => x[0])).toEqual(['PROYECTO', 'DIRECCIÓN', 'USO', 'REDES/EQUIPOS']);
  });

  it('solo lista redes con incidencia (fallos o estado no OK), nunca las que cumplen', () => {
    const { redes } = dividirItems(items);
    expect(redes.map((r) => r.red)).toEqual(['CONTRA INCENDIO', 'LLUVIAS']);
    expect(redes[0].fallos).toHaveLength(2);
  });

  it('sin incidencias la lista queda vacía', () => {
    const ok: [string, string, string[]?][] = [
      ['PROYECTO', 'Torre'],
      ['AGUA FRÍA', '✓ OK'],
    ];
    expect(dividirItems(ok).redes).toEqual([]);
  });
});
