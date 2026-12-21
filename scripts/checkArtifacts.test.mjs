// Contratos de checkArtifacts.mjs con node:test: casos puros de clasificarArtefactos
// (sin disco) + CLI contra directorios temporales en os.tmpdir(), nunca dentro del repo.
// Ej: `node --test scripts/checkArtifacts.test.mjs` -> verde = artefacto limpio sale 0,
// con un .map falso sale 1 y con directorio ausente sale 2.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { clasificarArtefactos } from './checkArtifacts.mjs';

test('clasificarArtefactos: un sourcemap (*.map) queda prohibido', () => {
  const res = clasificarArtefactos(['assets/index-abc123.js.map']);
  assert.equal(res.total, 1);
  assert.equal(res.prohibidos.length, 1);
  assert.equal(res.prohibidos[0].ruta, 'assets/index-abc123.js.map');
  assert.match(res.prohibidos[0].motivo, /sourcemap/i);
});

test('clasificarArtefactos: secretos .env*/*.pem/*.key/*.p12 quedan prohibidos', () => {
  for (const ruta of [
    '.env',
    '.env.production',
    'certs/server.pem',
    'assets/clave.key',
    'respaldo.p12',
  ]) {
    const res = clasificarArtefactos([ruta]);
    assert.equal(res.prohibidos.length, 1, ruta);
    assert.match(res.prohibidos[0].motivo, /secreto/i);
  }
});

test('clasificarArtefactos: archivos de test (*.test.*/*.spec.*) quedan prohibidos', () => {
  for (const ruta of ['assets/foo.test.js', 'assets/bar.spec.ts', 'chunk.test.mjs']) {
    const res = clasificarArtefactos([ruta]);
    assert.equal(res.prohibidos.length, 1, ruta);
    assert.match(res.prohibidos[0].motivo, /test/i);
  }
});

test('clasificarArtefactos: segmentos __tests__ y node_modules quedan prohibidos', () => {
  for (const ruta of [
    'assets/__tests__/fixture.js',
    'node_modules/react/index.js',
    'vendor\\node_modules\\x.js',
  ]) {
    const res = clasificarArtefactos([ruta]);
    assert.equal(res.prohibidos.length, 1, ruta);
  }
});

test('clasificarArtefactos: un asset normal de producción pasa limpio', () => {
  const res = clasificarArtefactos([
    'index.html',
    'assets/index-abc123.js',
    'assets/vendor-def456.css',
    'favicon.svg',
    'models/red.glb',
  ]);
  assert.equal(res.total, 5);
  assert.deepEqual(res.prohibidos, []);
});

test('clasificarArtefactos: mezcla reporta total completo y solo los prohibidos', () => {
  const res = clasificarArtefactos([
    'assets/index-abc123.js',
    'assets/index-abc123.js.map',
    'assets/privado.pem',
    'assets/util.test.js',
  ]);
  assert.equal(res.total, 4);
  assert.deepEqual(
    res.prohibidos.map((p) => p.ruta),
    ['assets/index-abc123.js.map', 'assets/privado.pem', 'assets/util.test.js'],
  );
});

// Reglas POR DESTINO (--target): el editor privado solo se prohíbe en www/docs.
// El contenido viaja en opciones.contenidos: la función pura nunca toca el disco.
const CHUNK_PRIVADO = 'assets/WorkAreaCivilFlowPage-abc123.js';
const CONTENIDOS_PRIVADOS = { [CHUNK_PRIVADO]: 'const r="WorkAreaCivilFlowPage";' };

test('clasificarArtefactos: chunk del editor en www queda prohibido', () => {
  const res = clasificarArtefactos([CHUNK_PRIVADO], {
    target: 'www',
    contenidos: CONTENIDOS_PRIVADOS,
  });
  assert.equal(res.prohibidos.length, 1);
  assert.equal(res.prohibidos[0].ruta, CHUNK_PRIVADO);
  assert.match(res.prohibidos[0].motivo, /editor privado/i);
  assert.match(res.prohibidos[0].motivo, /WorkAreaCivilFlowPage/);
});

test('clasificarArtefactos: el mismo chunk en app y docs', () => {
  const app = clasificarArtefactos([CHUNK_PRIVADO], {
    target: 'app',
    contenidos: CONTENIDOS_PRIVADOS,
  });
  assert.deepEqual(app.prohibidos, []); // app es el único destino con editores
  const docs = clasificarArtefactos([CHUNK_PRIVADO], {
    target: 'docs',
    contenidos: CONTENIDOS_PRIVADOS,
  });
  assert.equal(docs.prohibidos.length, 1); // docs tampoco los expone
});

test('clasificarArtefactos: sin target no aplica la regla de destino', () => {
  const res = clasificarArtefactos([CHUNK_PRIVADO], { contenidos: CONTENIDOS_PRIVADOS });
  assert.deepEqual(res.prohibidos, []);
});

test('clasificarArtefactos: el marcador solo cuenta en JS de assets/', () => {
  const marcador = 'const r="CivilFlowProviders";';
  const res = clasificarArtefactos(
    ['index.html', 'assets/index-abc123.css', 'assets/notas.txt', 'assets/index-abc123.js'],
    {
      target: 'www',
      contenidos: {
        'index.html': marcador,
        'assets/index-abc123.css': marcador,
        'assets/notas.txt': marcador,
        'assets/index-abc123.js': 'export {};',
      },
    },
  );
  assert.deepEqual(res.prohibidos, []);
});

test('clasificarArtefactos: reglas globales intactas con target', () => {
  for (const target of ['www', 'app', 'docs']) {
    const res = clasificarArtefactos(
      ['assets/index.js.map', 'assets/clave.pem', 'assets/x.test.js', 'node_modules/x.js'],
      { target, contenidos: {} },
    );
    assert.equal(res.prohibidos.length, 4, target);
  }
});

// CLI: directorio limpio -> 0; con un .map falso -> 1; inexistente -> 2.
// Todo en os.tmpdir() con mkdtemp: nada se escribe dentro del repo.
test('CLI: dir limpio sale 0, dir con .map sale 1 y dir ausente sale 2', () => {
  const script = fileURLToPath(new URL('./checkArtifacts.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'civilcardex-check-artifacts-'));
  try {
    const assets = join(dir, 'assets');
    mkdirSync(assets, { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<h1>ok</h1>');
    writeFileSync(join(assets, 'index-fixture.js'), 'export {};');

    const limpio = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    assert.equal(limpio.status, 0, limpio.stderr);
    assert.match(limpio.stdout, /OK/);

    writeFileSync(join(assets, 'index-fixture.js.map'), '{"version":3}');
    const sucio = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    assert.equal(sucio.status, 1);
    assert.match(sucio.stderr, /index-fixture\.js\.map/);
    assert.match(sucio.stderr, /sourcemap/i);

    const ausente = spawnSync(process.execPath, [script, join(dir, 'no-existe')], {
      encoding: 'utf8',
    });
    assert.equal(ausente.status, 2);
    assert.match(ausente.stderr, /no encontrado/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// CLI con --target: lee el contenido real del chunk; www lo bloquea, app no.
test('CLI: --target=www bloquea un chunk con marcador del editor; app y sin target pasan', () => {
  const script = fileURLToPath(new URL('./checkArtifacts.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'civilcardex-check-artifacts-target-'));
  try {
    const assets = join(dir, 'assets');
    mkdirSync(assets, { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<h1>ok</h1>');
    writeFileSync(join(assets, 'editor-abc123.js'), 'const r="WorkAreaCivilFlowPage";');

    const www = spawnSync(process.execPath, [script, dir, '--target=www'], {
      encoding: 'utf8',
    });
    assert.equal(www.status, 1, www.stderr);
    assert.match(www.stderr, /editor-abc123\.js/);
    assert.match(www.stderr, /editor privado/i);

    const docs = spawnSync(process.execPath, [script, '--target=docs', dir], {
      encoding: 'utf8',
    });
    assert.equal(docs.status, 1, docs.stderr); // el flag también puede ir antes del dir

    const app = spawnSync(process.execPath, [script, dir, '--target=app'], {
      encoding: 'utf8',
    });
    assert.equal(app.status, 0, app.stderr);
    assert.match(app.stdout, /OK/);

    const sinTarget = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    assert.equal(sinTarget.status, 0, sinTarget.stderr);

    const invalido = spawnSync(process.execPath, [script, dir, '--target=otro'], {
      encoding: 'utf8',
    });
    assert.equal(invalido.status, 2);
    assert.match(invalido.stderr, /Target inválido/i);

    // Las reglas globales siguen mandando con target app.
    writeFileSync(join(assets, 'editor-abc123.js.map'), '{"version":3}');
    const conMapa = spawnSync(process.execPath, [script, dir, '--target=app'], {
      encoding: 'utf8',
    });
    assert.equal(conMapa.status, 1);
    assert.match(conMapa.stderr, /sourcemap/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
