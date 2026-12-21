// Test puro del parser SOF y de las reglas de coherencia de checkOgImages.mjs (sin navegador):
// JPEG real mínimo, PNG, dimensiones erróneas, JPEG truncado, peso, claves huérfanas y las
// imágenes OG ya generadas. Uso: node --test scripts/checkOgImages.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_OG_BYTES,
  OG_HEIGHT,
  OG_WIDTH,
  checkOgImages,
  jpegSize,
  isJpeg,
  validateOgImage,
} from './checkOgImages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// JPEG real 2x2 de 761 B (Chromium, calidad 60) incrustado: el test no depende del navegador.
const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCfADKS/9k=',
  'base64',
);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** El JPEG mínimo con las dimensiones del SOF parcheadas a width x height. */
function jpegConTamano(width, height) {
  const buffer = Buffer.from(TINY_JPEG);
  for (let i = 0; i + 9 < buffer.length; i++)
    if (buffer[i] === 0xff && buffer[i + 1] === 0xc0) {
      buffer.writeUInt16BE(height, i + 5);
      buffer.writeUInt16BE(width, i + 7);
      return buffer;
    }
  throw new Error('el JPEG mínimo no tiene SOF');
}

const OG_JPEG = jpegConTamano(OG_WIDTH, OG_HEIGHT);

/** Árbol sintético en os.tmpdir() con routeMeta.ts, articleMeta.ts, index.html y public/. */
function fixture(t, { routeMeta, articleMeta = '', indexHtml, files = {} }) {
  const root = mkdtempSync(join(tmpdir(), 'og-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src/seo'), { recursive: true });
  mkdirSync(join(root, 'public'), { recursive: true });
  writeFileSync(join(root, 'src/seo/routeMeta.ts'), routeMeta);
  if (articleMeta) writeFileSync(join(root, 'src/seo/articleMeta.ts'), articleMeta);
  writeFileSync(
    join(root, 'index.html'),
    indexHtml ?? '<meta property="og:image" content="https://www.civilcardex.com/og-default.jpg" />',
  );
  for (const [name, buffer] of Object.entries(files)) writeFileSync(join(root, 'public', name), buffer);
  return root;
}

const ROUTE_META_OK = `
export const DEFAULT_OG_IMAGE = '/og-default.jpg';
const OG_IMAGE_BY_PATH: Record<string, string> = {
  '/': '/og-home.jpg',
};
export const ROUTE_META = [{ path: '/' }];
`;

test('lee dimensiones de un JPEG real', () => {
  assert.equal(isJpeg(TINY_JPEG), true);
  assert.deepEqual(jpegSize(TINY_JPEG), { width: 2, height: 2 });
});

test('rechaza un PNG', () => {
  assert.equal(isJpeg(PNG_SIGNATURE), false);
  assert.throws(() => jpegSize(PNG_SIGNATURE), /JPEG/);
});

test('rechaza dimensiones distintas de 1200x630', () => {
  assert.throws(() => validateOgImage(TINY_JPEG), /2x2.*1200x630/);
});

test('rechaza un JPEG truncado', () => {
  assert.throws(() => jpegSize(TINY_JPEG.subarray(0, 16)), /SOF|inválido/);
});

test('rechaza una imagen que supera 250 KB', () => {
  const pesada = Buffer.concat([OG_JPEG, Buffer.alloc(MAX_OG_BYTES)]);
  assert.throws(() => validateOgImage(pesada), /KB.*máximo 250 KB/);
});

test('acepta el árbol coherente (ruta con archivo, fallback e index.html)', (t) => {
  const root = fixture(t, {
    routeMeta: ROUTE_META_OK,
    files: { 'og-home.jpg': OG_JPEG, 'og-default.jpg': OG_JPEG },
  });
  assert.deepEqual(checkOgImages(root), []);
});

test('detecta una ruta con ogImage cuyo archivo no existe', (t) => {
  const root = fixture(t, { routeMeta: ROUTE_META_OK, files: { 'og-default.jpg': OG_JPEG } });
  const problemas = checkOgImages(root);
  assert.ok(problemas.some((p) => p.includes('/og-home.jpg') && p.includes('no existe')));
});

test('detecta una imagen con dimensiones malas', (t) => {
  const root = fixture(t, {
    routeMeta: ROUTE_META_OK,
    files: { 'og-home.jpg': jpegConTamano(800, 600), 'og-default.jpg': OG_JPEG },
  });
  const problemas = checkOgImages(root);
  assert.ok(problemas.some((p) => p.includes('/og-home.jpg') && p.includes('800x600')));
});

test('detecta una imagen con peso excesivo', (t) => {
  const root = fixture(t, {
    routeMeta: ROUTE_META_OK,
    files: {
      'og-home.jpg': Buffer.concat([OG_JPEG, Buffer.alloc(MAX_OG_BYTES)]),
      'og-default.jpg': OG_JPEG,
    },
  });
  const problemas = checkOgImages(root);
  assert.ok(problemas.some((p) => p.includes('/og-home.jpg') && p.includes('KB')));
});

test('detecta una clave huérfana en OG_IMAGE_BY_PATH', (t) => {
  const root = fixture(t, {
    routeMeta: `
export const DEFAULT_OG_IMAGE = '/og-default.jpg';
const OG_IMAGE_BY_PATH: Record<string, string> = {
  '/': '/og-home.jpg',
  '/fantasma': '/og-fantasma.jpg',
};
export const ROUTE_META = [{ path: '/' }];
`,
    files: { 'og-home.jpg': OG_JPEG, 'og-default.jpg': OG_JPEG, 'og-fantasma.jpg': OG_JPEG },
  });
  const problemas = checkOgImages(root);
  assert.ok(problemas.some((p) => p.includes("OG_IMAGE_BY_PATH['/fantasma']")));
});

test('acepta claves de rutas de docs derivadas de DOC_CATEGORIES', (t) => {
  const root = fixture(t, {
    routeMeta: `
export const DEFAULT_OG_IMAGE = '/og-default.jpg';
export const DOC_CATEGORIES = [{ id: 'rci', slug: 'flow-contra-incendios', docsSlug: 'rci' }];
const OG_IMAGE_BY_PATH: Record<string, string> = { '/flow/rci': '/og-rci.jpg' };
export const ROUTE_META = [];
`,
    files: { 'og-rci.jpg': OG_JPEG, 'og-default.jpg': OG_JPEG },
  });
  assert.deepEqual(checkOgImages(root), []);
});

test('detecta que index.html no referencia ninguna imagen OG', (t) => {
  const root = fixture(t, {
    routeMeta: ROUTE_META_OK,
    indexHtml: '<title>sin og</title>',
    files: { 'og-home.jpg': OG_JPEG, 'og-default.jpg': OG_JPEG },
  });
  const problemas = checkOgImages(root);
  assert.ok(problemas.some((p) => p.includes('index.html no referencia')));
});

test('las imágenes OG generadas miden 1200x630 y pesan <=250 KB', (t) => {
  const keys = ['home', 'civilflow', 'civilmanager', 'pricing', 'docs', 'learn', 'hunter', 'manning', 'renouard', 'rci'];
  const faltan = keys.filter((key) => !existsSync(join(ROOT, 'public', `og-${key}.jpg`)));
  if (faltan.length === keys.length) return t.skip('genéralas con node scripts/generateOgImages.mjs');
  assert.deepEqual(faltan, [], 'faltan imágenes OG generadas');
  for (const key of keys) {
    const buffer = readFileSync(join(ROOT, 'public', `og-${key}.jpg`));
    const { width, height } = validateOgImage(buffer);
    assert.equal(width, OG_WIDTH, key);
    assert.equal(height, OG_HEIGHT, key);
  }
});
