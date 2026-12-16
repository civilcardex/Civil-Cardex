// Orquestador de artefactos por host (Fase 2A-B, ROUTING_MIGRATION.md §4): UN build por
// target, sin mover tráfico (el deploy actual civilcardex/www sigue idéntico).
//   sin VITE_SITE_TARGET/--target -> dist/ (www histórico, _headers/_redirects de public/)
//   VITE_SITE_TARGET=www|app|docs (o --target) -> dist-www|dist-app|dist-docs
// Qué hace por target: vite build cliente (--outDir destino) + vite build SSR
// (dist-ssr, compartido) + prerender.mjs --target + _headers/_redirects/robots.txt
// propios (app/docs: generados desde public/, nunca el del www a secas).
// Ej: `npm run build` (www/dist) · `$env:VITE_SITE_TARGET='app'; npm run build` (dist-app).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VITE = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const DESTINOS = { www: 'dist-www', app: 'dist-app', docs: 'dist-docs' };
const HOST_DOCS = 'https://docs.civilcardex.com';

function destinoDe() {
  const i = process.argv.findIndex((a) => a === '--target');
  const eq = process.argv.find((a) => a.startsWith('--target='));
  const arg = (i >= 0 ? process.argv[i + 1] : undefined) ?? eq?.split('=')[1];
  const target = arg || process.env.VITE_SITE_TARGET || null;
  if (!target) return { target: 'www', dist: 'dist', explicito: false };
  if (!Object.hasOwn(DESTINOS, target))
    throw new Error(`target desconocido "${target}" (usa www|app|docs)`);
  return { target, dist: DESTINOS[target], explicito: true };
}

function run(args) {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env, cwd: ROOT });
  if (r.status !== 0) {
    console.error(`[artefactos] FALLÓ: ${args.join(' ')} (exit ${r.status})`);
    process.exit(r.status ?? 1);
  }
}

// _headers base sin los bloques de X-Robots-Tag enumerados (app/docs los reponen con
// sus reglas por host; Pages COMBINA valores duplicados con coma, no los pisa).
function sinBloquesRobots(txt) {
  const bloques = [];
  let actual = null;
  for (const linea of txt.split('\n')) {
    if (/^\s/.test(linea)) actual?.push(linea);
    else if (linea.trim() === '' || linea.trimStart().startsWith('#')) {
      if (actual) bloques.push(actual);
      actual = null;
      bloques.push([linea]);
    } else {
      if (actual) bloques.push(actual);
      actual = [linea];
    }
  }
  if (actual) bloques.push(actual);
  return bloques
    .filter((b) => !(b.length > 1 && b.slice(1).every((l) => /^\s+X-Robots-Tag:/.test(l))))
    .map((b) => b.join('\n'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

// 404 para recursos ausentes: Pages sirve primero el archivo existente (si existe, las
// reglas no se evalúan) y solo después las rewrites; estas reglas van ANTES del
// fallback para que un asset inexistente no reciba HTML 200. Un recurso con extensión
// fuera de estos prefijos seguiría cayendo al fallback (limitación de Pages: no hay
// lookahead negativo); el nosniff de /* impide ejecutarlo como JS/CSS.
const REGLAS_404 = [
  '/assets/* /assets/__no-existe 404',
  '/fonts/* /fonts/__no-existe 404',
  '/logos/* /logos/__no-existe 404',
  '/iconos_civilflow/* /iconos_civilflow/__no-existe 404',
  '/iconos_civilmanager/* /iconos_civilmanager/__no-existe 404',
  '/scripts/* /scripts/__no-existe 404',
  '/styles/* /styles/__no-existe 404',
  '/models/* /models/__no-existe 404',
];

function escribirCabeceras(dest, target) {
  const base = sinBloquesRobots(readFileSync(join(ROOT, 'public', '_headers'), 'utf8'));
  if (target === 'app') {
    writeFileSync(
      join(dest, '_headers'),
      '# app: todo noindex (host privado); seguridad/CSP/caché del www.\n/*\n  X-Robots-Tag: noindex, nofollow\n\n' +
        base,
      'utf8',
    );
    writeFileSync(
      join(dest, '_redirects'),
      '# app: solo fallback SPA a su propio index; sin 301 comerciales ni shells.\n' +
        REGLAS_404.map((r) => r + '\n').join('') +
        '/* /index.html 200\n',
      'utf8',
    );
    writeFileSync(join(dest, 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf8');
    return;
  }
  // docs: noindex en todo salvo las rutas públicas de docs (detach + set por path).
  // Raíz '/' = ROUTE_META_DOCS[0] (DocsPage, era /docs); categorías /flow/* y /manager/*;
  // /docs* quedan como alias del cliente (resuelven y hacen replace en DocsPage).
  writeFileSync(
    join(dest, '_headers'),
    '# docs: noindex global salvo rutas públicas de docs (detach: Pages combina duplicados con coma).\n/*\n  ! X-Robots-Tag\n  X-Robots-Tag: noindex, nofollow\n\n/\n  ! X-Robots-Tag\n  X-Robots-Tag: index, follow\n\n/docs\n  ! X-Robots-Tag\n  X-Robots-Tag: index, follow\n\n/docs.html\n  ! X-Robots-Tag\n  X-Robots-Tag: index, follow\n\n/docs/*\n  ! X-Robots-Tag\n  X-Robots-Tag: index, follow\n\n/flow/*\n  ! X-Robots-Tag\n  X-Robots-Tag: index, follow\n\n/manager/*\n  ! X-Robots-Tag\n  X-Robots-Tag: index, follow\n\n' +
      base,
    'utf8',
  );
  const alias = readFileSync(join(ROOT, 'public', '_redirects'), 'utf8')
    .split('\n')
    .filter((l) => /^\/docs\S* \S+ (?:301|302)$/.test(l));
  writeFileSync(
    join(dest, '_redirects'),
    '# docs: alias internos de docs + fallback SPA propio; sin 301 comerciales.\n' +
      alias.map((l) => l + '\n').join('') +
      REGLAS_404.map((r) => r + '\n').join('') +
      '/* /index.html 200\n',
    'utf8',
  );
  writeFileSync(
    join(dest, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${HOST_DOCS}/sitemap.xml\n`,
    'utf8',
  );
}

const { target, dist, explicito } = destinoDe();
// El destino resuelto (por --target o por env) viaja a Vite y al prerender: sin esto,
// `--target docs` elegía el directorio de docs pero compilaba el árbol de www (SITE_TARGET
// lee VITE_SITE_TARGET, que no se fijaba desde el argumento).
// Solo cuando el destino vino explícito: fijarlo siempre haría que el build por defecto
// (www -> dist/) se tratara como explícito y escribiera dist-www/.
if (explicito) process.env.VITE_SITE_TARGET = target;
const dest = join(ROOT, dist);
console.log(`[artefactos] target=${target} -> ${dist}`);
run([VITE, 'build', '--outDir', dist]);
run([VITE, 'build', '--ssr', 'src/seo/prerenderEntry.tsx', '--outDir', 'dist-ssr']);
run([
  join(ROOT, 'scripts', 'prerender.mjs'),
  ...(explicito ? ['--target', target] : []),
]);
if (target !== 'www') escribirCabeceras(dest, target);
console.log(`[artefactos] ${dist} listo ✓`);
