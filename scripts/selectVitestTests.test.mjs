// Contratos puros de selectVitestTests.mjs: parseNameStatusZ y decidirSeleccion sobre entradas
// fabricadas, sin invocar git ni Vitest de verdad. Ej: `node --test scripts/selectVitestTests.test.mjs`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decidirSeleccion, parseNameStatusZ } from './selectVitestTests.mjs';

test('parseNameStatusZ lee altas/modificaciones/bajas y renombrados con dos rutas', () => {
  const texto = 'M\0src/a.ts\0A\0src/b.test.ts\0D\0src/c.ts\0R100\0src/viejo.ts\0src/nuevo.ts\0';
  assert.deepEqual(parseNameStatusZ(texto), [
    { estado: 'M', ruta: 'src/a.ts', rutaAnterior: null },
    { estado: 'A', ruta: 'src/b.test.ts', rutaAnterior: null },
    { estado: 'D', ruta: 'src/c.ts', rutaAnterior: null },
    { estado: 'R100', ruta: 'src/nuevo.ts', rutaAnterior: 'src/viejo.ts' },
  ]);
});

test('solo fuentes y tests de src/**: modo relacionados con filtros deduplicados', () => {
  const plan = decidirSeleccion([
    { estado: 'M', ruta: 'src/a.ts', rutaAnterior: null },
    { estado: 'M', ruta: 'src/a.ts', rutaAnterior: null },
    { estado: 'A', ruta: 'src/a.test.ts', rutaAnterior: null },
    { estado: 'M', ruta: 'docs/nota.md', rutaAnterior: null },
  ]);
  assert.equal(plan.modo, 'relacionados');
  assert.deepEqual(plan.filtros, ['src/a.ts', 'src/a.test.ts']);
});

test('vitest.config.*, vitest.setup.*, dependencias y config de Playwright fuerzan suite completa', () => {
  for (const ruta of [
    'vitest.config.ts',
    'vitest.setup.ts',
    'package.json',
    'package-lock.json',
    'playwright.config.ts',
  ]) {
    const plan = decidirSeleccion([{ estado: 'M', ruta, rutaAnterior: null }]);
    assert.equal(plan.modo, 'completa', ruta);
    assert.ok(plan.disparadores.includes(ruta), ruta);
  }
});

test('eliminación o renombrado dentro de src/** fuerza suite completa; fuera de src/** no', () => {
  const baja = decidirSeleccion([{ estado: 'D', ruta: 'src/a.ts', rutaAnterior: null }]);
  assert.equal(baja.modo, 'completa');

  const renombrado = decidirSeleccion([
    { estado: 'R100', ruta: 'src/nuevo.ts', rutaAnterior: 'src/viejo.ts' },
  ]);
  assert.equal(renombrado.modo, 'completa');

  const bajaAfuera = decidirSeleccion([
    { estado: 'D', ruta: 'docs/viejo.md', rutaAnterior: null },
    { estado: 'M', ruta: 'src/a.ts', rutaAnterior: null },
  ]);
  assert.equal(bajaAfuera.modo, 'relacionados');
});

test('estado no reconocido degrada a suite completa (fail-safe)', () => {
  const plan = decidirSeleccion([{ estado: 'U', ruta: 'src/a.ts', rutaAnterior: null }]);
  assert.equal(plan.modo, 'completa');
});

test('sin cambios en src/** ni disparadores: modo ninguno', () => {
  const plan = decidirSeleccion([
    { estado: 'M', ruta: 'PROJECT_MAP.md', rutaAnterior: null },
    { estado: 'M', ruta: 'supabase/migrations/20261201000000_x.sql', rutaAnterior: null },
  ]);
  assert.equal(plan.modo, 'ninguno');
  assert.deepEqual(plan.filtros, []);
});

test('solo archivos no-código en src/** (css): modo ninguno, sin invocar Vitest', () => {
  const plan = decidirSeleccion([
    { estado: 'M', ruta: 'src/styles/landing.css', rutaAnterior: null },
  ]);
  assert.equal(plan.modo, 'ninguno');
  assert.deepEqual(plan.filtros, ['src/styles/landing.css']);
});
