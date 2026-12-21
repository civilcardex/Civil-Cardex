#!/usr/bin/env node
// Valida las imágenes Open Graph (OG) referenciadas por src/seo/routeMeta.ts e index.html:
// cada /og-*.jpg debe existir en public/, ser JPEG de 1200x630 y pesar <=250 KB (se lee el
// marcador SOF del propio JPEG, sin dependencias); cada clave de OG_IMAGE_BY_PATH debe ser
// una ruta real de ROUTE_META o de docs, e index.html debe citar una imagen existente.
// Uso: node scripts/checkOgImages.mjs
// Códigos de salida: 0 todo OK · 1 falta una imagen o está mal · 2 no existe public/.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const MAX_OG_BYTES = 250 * 1024;

/** ¿El buffer empieza con el marcador de inicio de JPEG (FFD8)? */
export function isJpeg(buffer) {
  return buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8;
}

/** Lee ancho y alto del marcador SOF (inicio del frame) de un JPEG.
 *  @returns {{ width: number, height: number }} Ej: una imagen OG -> { width: 1200, height: 630 }.
 *  @throws Si no es JPEG o no tiene marcador SOF. */
export function jpegSize(buffer) {
  if (!isJpeg(buffer)) throw new Error('no es un JPEG (falta el marcador FFD8)');
  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xff) {
      offset++;
      continue;
    }
    // Marcadores sin longitud: reinicio, TEM y relleno.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9) break;
    if (offset + 4 > buffer.length) break;
    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2) throw new Error(`segmento JPEG inválido (longitud ${length})`);
    // SOF: C0-CF salvo C4 (DHT), C8 (JPG) y CC (DAC), que son otros segmentos.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (offset + 9 > buffer.length) break;
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  throw new Error('JPEG sin marcador SOF: no se pudo leer el tamaño');
}

/** Exige un JPEG de 1200x630 que pese como máximo 250 KB.
 *  @returns {{ width: number, height: number }}
 *  @throws Si no es JPEG, mide otra cosa o pesa demasiado. Ej: un PNG -> «no es un JPEG». */
export function validateOgImage(buffer) {
  const { width, height } = jpegSize(buffer);
  if (width !== OG_WIDTH || height !== OG_HEIGHT)
    throw new Error(`mide ${width}x${height}, se espera ${OG_WIDTH}x${OG_HEIGHT}`);
  if (buffer.length > MAX_OG_BYTES)
    throw new Error(
      `pesa ${(buffer.length / 1024).toFixed(1)} KB, máximo ${MAX_OG_BYTES / 1024} KB`,
    );
  return { width, height };
}

/** Imágenes OG citadas en routeMeta.ts e index.html, con las fuentes que las citan.
 *  @returns {Array<{ url: string, sources: string[] }>} Ej: [{ url: '/og-home.jpg', sources: ['src/seo/routeMeta.ts'] }]. */
export function referencedImages(root = ROOT) {
  const found = new Map();
  for (const fuente of ['src/seo/routeMeta.ts', 'index.html']) {
    const file = join(root, fuente);
    if (!existsSync(file)) continue;
    for (const match of readFileSync(file, 'utf8').matchAll(/\/og-[a-z0-9-]+\.jpg/g)) {
      if (!found.has(match[0])) found.set(match[0], new Set());
      found.get(match[0]).add(fuente);
    }
  }
  return [...found].map(([url, sources]) => ({ url, sources: [...sources] }));
}

/** Lee de routeMeta.ts (y articleMeta.ts) lo que el chequeo necesita SIN ejecutar TypeScript:
 *  el fallback, el mapa ruta→imagen y las rutas declaradas («path: '…'» más las rutas de docs
 *  derivadas de DOC_CATEGORIES).
 *  @returns {{ defaultOgImage: string | null, ogImageByPath: Array<{ path: string, image: string }>, routePaths: string[] }}
 *  Ej: { defaultOgImage: '/og-image-v2.jpg', ogImageByPath: [{ path: '/', image: '/og-home.jpg' }], routePaths: ['/', '/pricing'] }. */
export function parseRouteMeta(source, articleSource = '') {
  const defaultOgImage = source.match(/DEFAULT_OG_IMAGE\s*=\s*'([^']+)'/)?.[1] ?? null;
  const block = source.match(/OG_IMAGE_BY_PATH[^{]*\{([\s\S]*?)\};/)?.[1] ?? '';
  const ogImageByPath = [...block.matchAll(/'([^']+)'\s*:\s*'([^']+)'/g)].map(
    ([, path, image]) => ({ path, image }),
  );
  const routePaths = new Set();
  for (const file of [source, articleSource])
    for (const match of file.matchAll(/\bpath:\s*'([^']+)'/g)) routePaths.add(match[1]);
  // Rutas nuevas de docs: /flow/<docsSlug> o /manager/<docsSlug> según el id de la categoría.
  for (const match of source.matchAll(
    /id:\s*'([^']+)',\s*slug:\s*'[^']+',\s*docsSlug:\s*'([^']+)'/g,
  ))
    routePaths.add(`/${match[1].startsWith('manager') ? 'manager' : 'flow'}/${match[2]}`);
  return { defaultOgImage, ogImageByPath, routePaths: [...routePaths] };
}

/** Corre todas las comprobaciones sobre un árbol de archivos (root inyectable en tests).
 *  @returns {string[]} problemas legibles; [] si todo está bien.
 *  Ej: ['/og-home.jpg  no existe en public/  (src/seo/routeMeta.ts)']. */
export function checkOgImages(root = ROOT) {
  const problemas = [];
  const publicDir = join(root, 'public');
  const routeMetaFile = join(root, 'src/seo/routeMeta.ts');
  const articleFile = join(root, 'src/seo/articleMeta.ts');
  if (!existsSync(publicDir)) return ['no existe public/'];
  if (!existsSync(routeMetaFile)) return ['no existe src/seo/routeMeta.ts'];
  const { defaultOgImage, ogImageByPath, routePaths } = parseRouteMeta(
    readFileSync(routeMetaFile, 'utf8'),
    existsSync(articleFile) ? readFileSync(articleFile, 'utf8') : '',
  );
  if (!defaultOgImage) problemas.push('routeMeta.ts no declara DEFAULT_OG_IMAGE');
  if (ogImageByPath.length === 0) problemas.push('routeMeta.ts no tiene entradas en OG_IMAGE_BY_PATH');
  const rutas = new Set(routePaths);
  for (const { path, image } of ogImageByPath)
    if (!rutas.has(path))
      problemas.push(
        `${image} (OG_IMAGE_BY_PATH['${path}']) no corresponde a ninguna ruta de ROUTE_META ni de docs`,
      );
  const images = referencedImages(root);
  if (images.length === 0) problemas.push('routeMeta.ts e index.html no referencian ninguna imagen OG');
  if (!images.some(({ sources }) => sources.includes('index.html')))
    problemas.push('index.html no referencia ninguna imagen OG');
  for (const { url, sources } of images) {
    const file = join(publicDir, url.replace(/^\//, ''));
    if (!existsSync(file)) {
      problemas.push(`${url}  no existe en public/  (${sources.join(', ')})`);
      continue;
    }
    try {
      validateOgImage(readFileSync(file));
    } catch (error) {
      problemas.push(`${url}  ${error.message}  (${sources.join(', ')})`);
    }
  }
  return problemas;
}

function main() {
  if (!existsSync(join(ROOT, 'public'))) {
    console.error('✗ no existe public/ — nada que validar');
    process.exitCode = 2;
    return;
  }
  const problemas = checkOgImages();
  if (problemas.length === 0) {
    console.log(`${referencedImages().length} imágenes OG válidas ✓`);
    return;
  }
  for (const problema of problemas) console.error(`  ✗ ${problema}`);
  console.error(`\n${problemas.length} problema(s) en las imágenes OG`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
