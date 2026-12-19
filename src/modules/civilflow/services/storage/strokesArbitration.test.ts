import { describe, it, expect } from 'vitest';
import { arbitrarCarga, trazosDocHasContent, type DecisionCarga } from './strokesArbitration.ts';

// Caracterización del arbitraje extraído de strokesDb (A-STROKES): qué copia prevalece
// al abrir un piso (local vs BD), primero anti-vacío y después por ts (marca de
// tiempo en ms). El loader traduce la etiqueta a efectos de escritura/caché.

const conDatos = (id: string, ts: number) => ({ ramales: [{ id }], bajantes: [], ts });
const vacio = (ts: number) => ({ ramales: [], bajantes: [], ts });

describe('arbitrarCarga: qué copia prevalece', () => {
  const casos: Array<{
    nombre: string;
    local: unknown;
    bd: unknown;
    localTs: number | undefined;
    dbTs: number | undefined;
    esperado: DecisionCarga;
  }> = [
    {
      nombre: 'local atrasada vs nube nueva',
      local: conDatos('LOCAL-VIEJA', 1000),
      bd: conDatos('BD-NUEVA', 2000),
      localTs: 1000,
      dbTs: 2000,
      esperado: 'bd',
    },
    {
      nombre: 'local vacía con ts fresco vs BD con datos (espejo anti-vacío)',
      local: vacio(9999),
      bd: conDatos('BD1', 1),
      localTs: 9999,
      dbTs: 1,
      esperado: 'bd',
    },
    {
      nombre: 'local con datos vs BD vacía con ts fresco (anti-vacío)',
      local: conDatos('R1', 100),
      bd: vacio(9999),
      localTs: 100,
      dbTs: 9999,
      esperado: 'local-contenido',
    },
    {
      nombre: 'ambos con datos y local con ts mayor',
      local: conDatos('LOCAL', 2000),
      bd: conDatos('BD', 500),
      localTs: 2000,
      dbTs: 500,
      esperado: 'local-ts',
    },
    {
      nombre: 'empate de ts con datos en ambos lados',
      local: conDatos('L', 1000),
      bd: conDatos('B', 1000),
      localTs: 1000,
      dbTs: 1000,
      esperado: 'nada',
    },
    {
      nombre: 'sin copia local',
      local: null,
      bd: conDatos('BD1', 2000),
      localTs: undefined,
      dbTs: 2000,
      esperado: 'bd',
    },
    {
      nombre: 'ambos vacíos con empate',
      local: vacio(0),
      bd: vacio(0),
      localTs: 0,
      dbTs: 0,
      esperado: 'nada',
    },
    // Caracterización: la tumba anti-vacío del guardado decide después; aquí manda el ts.
    {
      nombre: 'ambos vacíos pero local con ts mayor',
      local: vacio(2000),
      bd: vacio(1000),
      localTs: 2000,
      dbTs: 1000,
      esperado: 'local-ts',
    },
    {
      nombre: 'local con datos y sin copia en la BD',
      local: conDatos('L', 1000),
      bd: null,
      localTs: 1000,
      dbTs: undefined,
      esperado: 'local-contenido',
    },
    {
      nombre: 'sin copias en ningún lado',
      local: null,
      bd: null,
      localTs: undefined,
      dbTs: undefined,
      esperado: 'bd',
    },
    {
      nombre: 'sin local y BD vacía con ts',
      local: undefined,
      bd: vacio(5),
      localTs: undefined,
      dbTs: 5,
      esperado: 'bd',
    },
    {
      nombre: 'local legacy sin estructura de documento',
      local: 'doc legacy',
      bd: conDatos('B', 10),
      localTs: undefined,
      dbTs: 10,
      esperado: 'bd',
    },
  ];

  for (const { nombre, local, bd, localTs, dbTs, esperado } of casos)
    it(nombre + ' → ' + esperado, () => {
      expect(arbitrarCarga(local, bd, localTs, dbTs)).toBe(esperado);
    });
});

describe('trazosDocHasContent (movido, misma regla)', () => {
  it('detecta contenido en cualquiera de las 7 colecciones y vacío en el resto', () => {
    expect(trazosDocHasContent({ areas: [{ id: 'A1' }] })).toBe(true);
    expect(trazosDocHasContent({ dims: [{ id: 'D1' }] })).toBe(true);
    expect(trazosDocHasContent({ textAnnots: [{ id: 'T1' }] })).toBe(true);
    expect(trazosDocHasContent({ ramales: [], bajantes: [] })).toBe(false);
    expect(trazosDocHasContent(null)).toBe(false);
    expect(trazosDocHasContent({ ramales: 'no-es-arreglo' })).toBe(false);
  });
});
