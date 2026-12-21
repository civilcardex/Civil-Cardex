// Contratos de checkCycles.mjs con node:test: la función pura encontrarCiclos sobre
// grafos en memoria y la extracción de imports de valor (solo-tipo fuera, valor dentro).
// Ej: `node --test scripts/checkCycles.test.mjs` -> verde = sin regresión de ciclos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encontrarCiclos, importadosDeValor } from './checkCycles.mjs';

test('sin aristas no hay ciclos', () => {
  const g = new Map([
    ['a', []],
    ['b', []],
  ]);
  assert.deepEqual(encontrarCiclos(g), []);
});

test('cadena acíclica (a->b->c) no reporta ciclo', () => {
  const g = new Map([
    ['a', ['b']],
    ['b', ['c']],
    ['c', []],
  ]);
  assert.deepEqual(encontrarCiclos(g), []);
});

test('ciclo mutuo a<->b reporta un componente de 2', () => {
  const g = new Map([
    ['a', ['b']],
    ['b', ['a']],
  ]);
  const ciclos = encontrarCiclos(g);
  assert.equal(ciclos.length, 1);
  assert.deepEqual([...ciclos[0]].sort(), ['a', 'b']);
});

test('auto-referencia reporta su propio componente', () => {
  const g = new Map([['a', ['a']]]);
  assert.equal(encontrarCiclos(g).length, 1);
});

test('arista a nodo fuera del grafo se ignora', () => {
  const g = new Map([['a', ['zz']]]);
  assert.deepEqual(encontrarCiclos(g), []);
});

test('importadosDeValor ignora solo-tipo y dinámicos, conserva valor', () => {
  const txt = [
    "import type { X } from './tipos'",
    "export type { Y } from './tipos'",
    "import { f } from './modulo'",
    "import { type Solo, valor } from './mixto'",
    "import('./dinamico')",
    "import { externa } from 'react'",
  ].join('\n');
  assert.deepEqual(importadosDeValor(txt), ['./modulo', './mixto']);
});

test('un import por efecto secundario cierra el ciclo con una reexportación', () => {
  const grafo = new Map([
    ['./a', importadosDeValor("import './b';")],
    ['./b', importadosDeValor("export * from './a';")],
    ['./c', importadosDeValor("import { type C } from './c';")],
  ]);
  assert.deepEqual(encontrarCiclos(grafo).map((ciclo) => ciclo.sort()), [['./a', './b']]);
});

test('distingue grupos de tipos, valores por defecto y reexportaciones multilínea', () => {
  const texto = `
    import { type A, type B as Alias } from './tipos';
    export { type C } from './contrato';
    export type * from './otros';
    import principal, { type D } from './principal';
    import * as datos from '../datos';
    export {
      type E,
      f as calcular
    } from './mixto';
    export * as modulo from './modulo';
  `;
  assert.deepEqual(importadosDeValor(texto), ['./principal', '../datos', './mixto', './modulo']);
});

test('ignora comentarios, texto y carga dinámica en componentes', () => {
  const texto = `
    /* import './ignorado'; */
    const nodo = <div>export * from './texto'</div>;
    const cargar = () => import('./perezoso');
    import './activo'; import { x } from './otro';
  `;
  assert.deepEqual(importadosDeValor(texto, 'vista.tsx'), ['./activo', './otro']);
});
