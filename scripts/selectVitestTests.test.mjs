// Contratos puros de selectVitestTests.mjs: parseNameStatusZ y decidirSeleccion sobre entradas
// fabricadas, sin invocar git ni Vitest de verdad. Ej: `node --test scripts/selectVitestTests.test.mjs`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  argumentosVitestRelated,
  decidirSeleccion,
  leerManifiesto,
  parseNameStatusZ,
  particionarFiltros,
  validarManifiesto,
  versionBunAceptable,
} from './selectVitestTests.mjs';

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
    'bun.lock',
    'bunfig.toml',
    'scripts/bunTests.txt',
    'scripts/bunTestPreload.ts',
    'scripts/bunTest.mjs',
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

test('leerManifiesto ignora comentarios/vacías y normaliza separadores', () => {
  const manifiesto = leerManifiesto('# nota\r\nsrc\\a.test.ts\r\n\nsrc/b.test.ts\n');
  assert.deepEqual([...manifiesto].sort(), ['src/a.test.ts', 'src/b.test.ts']);
});

test('particionarFiltros manda solo test files del manifiesto a Bun; fuentes siempre a Vitest', () => {
  const manifiesto = new Set(['src/b.test.ts', 'src/a.ts']);
  const { bun, vitest } = particionarFiltros(['src/a.ts', 'src/b.test.ts', 'src/c.test.ts'], manifiesto);
  assert.deepEqual(bun, ['src/b.test.ts']);
  assert.deepEqual(vitest, ['src/a.ts', 'src/c.test.ts']);
});

test('particionarFiltros con manifiesto vacío deja todo en Vitest (fail-safe)', () => {
  const { bun, vitest } = particionarFiltros(['src/b.test.ts'], new Set());
  assert.deepEqual(bun, []);
  assert.deepEqual(vitest, ['src/b.test.ts']);
});

test('H-06: argumentosVitestRelated excluye las suites que Bun ya ejecutó', () => {
  assert.deepEqual(argumentosVitestRelated(['src/a.ts'], ['src/b.test.ts']), [
    'related',
    '--run',
    'src/a.ts',
    '--exclude',
    'src/b.test.ts',
  ]);
  // Sin suites de Bun, la invocación es la de siempre.
  assert.deepEqual(argumentosVitestRelated(['src/a.ts'], []), ['related', '--run', 'src/a.ts']);
  // Ruta Windows normalizada a '/' para el glob de Vitest.
  assert.deepEqual(argumentosVitestRelated([], ['src\\c.test.ts']), [
    'related',
    '--run',
    '--exclude',
    'src/c.test.ts',
  ]);
});

test('validarManifiesto detecta duplicadas, inválidas e inexistentes', () => {
  const texto = 'src/a.test.ts\nsrc/a.test.ts\nsrc/b.ts\ndocs/c.test.ts\nsrc/falta.test.ts\n';
  const problemas = validarManifiesto(texto, (ruta) => ruta !== 'src/falta.test.ts');
  assert.deepEqual(problemas.duplicadas, ['src/a.test.ts']);
  assert.deepEqual(problemas.invalidas, ['src/b.ts', 'docs/c.test.ts']);
  assert.deepEqual(problemas.inexistentes, ['src/falta.test.ts']);
});

test('validarManifiesto limpio no reporta problemas', () => {
  assert.deepEqual(validarManifiesto('src/a.test.ts\n', () => true), {
    duplicadas: [],
    invalidas: [],
    inexistentes: [],
  });
});

test('versionBunAceptable exige Bun >= 1.3 legible (preflight H-05)', () => {
  assert.equal(versionBunAceptable('1.5.0\n'), true);
  assert.equal(versionBunAceptable('2.0.1'), true);
  assert.equal(versionBunAceptable('1.2.9'), false);
  assert.equal(versionBunAceptable(''), false);
  assert.equal(versionBunAceptable('comando no encontrado'), false);
});

test('solo archivos no-código en src/** (css): modo ninguno, sin invocar Vitest', () => {
  const plan = decidirSeleccion([
    { estado: 'M', ruta: 'src/styles/landing.css', rutaAnterior: null },
  ]);
  assert.equal(plan.modo, 'ninguno');
  assert.deepEqual(plan.filtros, ['src/styles/landing.css']);
});
