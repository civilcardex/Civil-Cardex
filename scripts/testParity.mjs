import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { JSDOM } from 'jsdom';
import { cargarManifiestoValidado } from './selectVitestTests.mjs';

const { manifiesto, problemas } = cargarManifiestoValidado();
if (!manifiesto.size || Object.values(problemas).some((xs) => xs.length)) {
  throw new Error('Manifiesto vacío o inválido');
}
const dir = mkdtempSync(join(tmpdir(), 'civilcardex-parity-'));
function run(exe, args) {
  const r = spawnSync(exe, args, { stdio: 'inherit' });
  if (r.error || r.status !== 0) throw r.error ?? new Error(exe + ' falló');
}
const pathOf = (path) => path.replaceAll('\\', '/');
const key = (file, names, status) => JSON.stringify([file, ...names, status]);
try {
  const xml = join(dir, 'bun.xml');
  const json = join(dir, 'vitest.json');
  run(process.env.BUN_EXECUTABLE || 'bun', [
    'scripts/bunTest.mjs',
    '--reporter=junit',
    '--reporter-outfile',
    xml,
  ]);
  run(process.execPath, [
    'node_modules/vitest/vitest.mjs',
    'run',
    '--reporter=json',
    '--outputFile',
    json,
    ...manifiesto,
  ]);
  const doc = new JSDOM(readFileSync(xml, 'utf8'), { contentType: 'text/xml' }).window.document;
  const counts = new Map();
  const files = new Set();
  for (const c of doc.querySelectorAll('testcase')) {
    const names = [c.getAttribute('name')];
    for (let s = c.parentElement; s.parentElement?.tagName === 'testsuite'; s = s.parentElement) {
      names.unshift(s.getAttribute('name'));
    }
    const file = pathOf(c.getAttribute('file')).replace(/^\.\//, '');
    files.add(file);
    const id = key(file, names, c.querySelector('skipped') ? 'skipped' : 'passed');
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const suite of JSON.parse(readFileSync(json, 'utf8')).testResults) {
    const file = pathOf(relative(process.cwd(), suite.name));
    for (const c of suite.assertionResults) {
      const id = key(
        file,
        [...c.ancestorTitles, c.title],
        c.status === 'pending' ? 'skipped' : c.status,
      );
      counts.set(id, (counts.get(id) ?? 0) - 1);
    }
  }
  const diff = [...counts].filter(([, n]) => n !== 0);
  const missing = [...manifiesto].filter((f) => !files.has(f));
  if (diff.length || missing.length || files.size !== manifiesto.size) {
    console.error({
      missing,
      diferencias: diff.length,
      ejemplos: [...new Map(diff.map((d) => [JSON.parse(d[0])[0], d])).values()].slice(0, 15),
    });
    process.exitCode = 1;
  } else
    console.log(
      'Paridad verificada',
      files.size,
      'archivos',
      doc.querySelectorAll('testcase').length,
      'casos',
    );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
