// Prerender post-build: escribe dist/<ruta>.html para las rutas públicas usando el
// bundle SSR (Server-Side Rendering, renderizado en el servidor; dist-ssr/prerenderEntry.js,
// generado con `vite build --ssr`).
// Fallo = exit 1 (build rojo); el dist preexistente no se corrompe — solo se
// sobreescribe lo prerenderizado con éxito.
// Ej: `npm run build` (postbuild) imprime `[prerender] N/N rutas prerenderizadas ✓`; si una
// ruta falla lista `  - <ruta>: <motivo>` y el build sale rojo aunque el resto quedó escrito.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

// DOM real (jsdom ya es devDependency): crawlers y node no tienen window/document, y los
// módulos de cliente del bundle SSR los tocan al importarse. Antes había ~45 líneas de
// stubs a mano (storage, matchMedia, document) que divergían del DOM real.
const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', {
  url: 'https://www.civilcardex.com/',
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
// jsdom no implementa matchMedia: el stub mínimo (cualquier media query = false) basta
// para los módulos de cliente que lo consultan al importarse durante el prerender.
globalThis.matchMedia = dom.window.matchMedia ?? (() => ({
  matches: false,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
}));
globalThis.location = dom.window.location;
// Node 22 trae navigator como getter sin setter: defineProperty lo sobrescribe sin lanzar.
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
  writable: true,
});
// Flag para seeds de estado que en SSR deben nacer "listo" (ej. hero del landing:
// sin JS no hay timer de 250 ms — el HTML debe traer el hero, no el skeleton).
globalThis.__CIVILCARDEX_PRERENDER__ = true;

/**
 * Renderiza cada ruta de ROUTE_META, reemplaza el #root y el head de la plantilla, y escribe
 * dist/<ruta>.html más dist/sitemap.xml; junta los fallos por ruta y sigue con el resto
 * (lo ya escrito no se revierte: el cierre convierte cualquier fallo en exit 1).
 * Ej: una ruta que renderiza <200 B cuenta como fallo `render vacío o sospechoso`.
 */
async function main() {
  const ssr = await import(pathToFileURL(join(ROOT, 'dist-ssr', 'prerenderEntry.js')).href);
  const { renderPage } = ssr;
  const { ROUTE_META, SITE_URL } = ssr;

  const template = readFileSync(join(DIST, 'index.html'), 'utf8');
  const ROOT_OPEN = '<div id="root">';
  const BODY_CLOSE = '</body>';

  let ok = 0;
  const fallos = [];
  for (const meta of ROUTE_META) {
    try {
      const html = renderPage(meta.path);
      if (!html || html.length < 200)
        throw new Error(`render vacío o sospechoso (${html.length}B)`);
      const url = SITE_URL + meta.path;
      const title = meta.titleOnly ? meta.title : `${meta.title} | Civil Cardex`;
      let out = template;
      // 1) contenido del #root: preload → HTML prerenderizado
      const a = out.indexOf(ROOT_OPEN);
      const b = out.indexOf(BODY_CLOSE, a);
      if (a < 0 || b < 0) throw new Error('plantilla sin #root o </body>');
      out = out.slice(0, a + ROOT_OPEN.length) + html + out.slice(b);
      // 2) head por ruta (title/description/canonical/og/twitter) — mismos formatos que
      // usePageMeta. CADA replace se aserta: si el template cambia, falla RUIDOSO (A-2)
      // en vez de publicar 14 rutas con metas de la home.
      const swap = (re, reemplazo, tag) => {
        if (!re.test(out)) {
          const n = (out.match(/<link rel="canonical"/g) || []).length;
          throw new Error(
            `head: no matchea ${tag} (canonical en out: ${n}, len out: ${out.length})`,
          );
        }
        out = out.replace(re, reemplazo);
      };
      // [regex, contenido, tag] — cada entrada se aserta como las swap individuales de antes.
      const desc = meta.description.replace(/"/g, '&quot;');
      for (const [re, contenido, tag] of [
        [/<title>[\s\S]*?<\/title>/s, `<title>${meta.browserTitle ?? title}</title>`, 'title'],
        [
          /<meta name="description" content="[^"]*"/,
          `<meta name="description" content="${desc}"`,
          'description',
        ],
        [
          /<meta property="og:title" content="[^"]*"/,
          `<meta property="og:title" content="${title}"`,
          'og:title',
        ],
        [
          /<meta property="og:description" content="[^"]*"/,
          `<meta property="og:description" content="${desc}"`,
          'og:description',
        ],
        [
          /<meta property="og:url" content="[^"]*"/,
          `<meta property="og:url" content="${url}"`,
          'og:url',
        ],
        [
          /<link rel="canonical" [^>]*href="[^"]*"/,
          `<link rel="canonical" id="canonical-link" href="${url}"`,
          'canonical',
        ],
        [
          /<meta name="twitter:title" content="[^"]*"/,
          `<meta name="twitter:title" content="${title}"`,
          'twitter:title',
        ],
        [
          /<meta name="twitter:description" content="[^"]*"/,
          `<meta name="twitter:description" content="${desc}"`,
          'twitter:description',
        ],
        // hreflang: la plantilla trae es + x-default a la HOME → cada ruta apunta a sí misma
        // (un hreflang global a la home contradice el canonical por ruta).
        [
          /<link rel="alternate" hreflang="es" [^>]*href="[^"]*"/,
          `<link rel="alternate" hreflang="es" href="${url}"`,
          'hreflang-es',
        ],
        [
          /<link rel="alternate" hreflang="x-default" [^>]*href="[^"]*"/,
          `<link rel="alternate" hreflang="x-default" href="${url}"`,
          'hreflang-x',
        ],
      ]) {
        swap(re, contenido, tag);
      }
      // 3) Article JSON-LD SOLO para rutas de contenido editorial (ROUTE_META.articulo):
      // mismo mecanismo del breadcrumb (script antes de </body>). Los datos salen de la
      // fuente única — el prerender no vuelve a declarar autor ni fecha.
      if (meta.articulo) {
        const articulo = JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: meta.title,
          description: meta.articulo.descripcion || meta.description,
          author: { '@type': 'Organization', name: meta.articulo.autor },
          publisher: {
            '@type': 'Organization',
            name: 'Civil Cardex',
            logo: { '@type': 'ImageObject', url: SITE_URL + '/logos/civilCardexlogo-v2.webp' },
          },
          image: SITE_URL + '/og-image-v2.jpg',
          datePublished: meta.articulo.fechaPublicacion,
          dateModified: meta.lastmod, // fuente única: el lastmod manual honesto de routeMeta
          mainEntityOfPage: { '@type': 'WebPage', '@id': url },
          inLanguage: 'es',
        });
        out = out.replace(
          '</body>',
          `<script type="application/ld+json">${articulo}</script></body>`,
        );
      }
      // 4) BreadcrumbList por ruta (inicio → sección)
      // El nombre de la sección es el title de la ruta (fuente única: ROUTE_META).
      // La HOME no lleva breadcrumb: un BreadcrumbList que apunta a sí misma
      // («Inicio → Inicio») es schema ruidoso/inválido para el crawler.
      if (meta.path !== '/' && meta.title) {
        const crumb = JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE_URL + '/' },
            { '@type': 'ListItem', position: 2, name: meta.title, item: url },
          ],
        });
        out = out.replace('</body>', `<script type="application/ld+json">${crumb}</script></body>`);
      }
      // 5) destino plano: '/' sobrescribe dist/index.html; resto dist/<ruta>.html
      // (archivo plano y no carpeta: Cloudflare Pages sirve /ruta desde ruta.html sin
      // redirigir a /ruta/, conservando la URL canónica sin barra final; Pages igual.)
      const destino =
        meta.path === '/' ? join(DIST, 'index.html') : join(DIST, `${meta.path}.html`);
      mkdirSync(dirname(destino), { recursive: true });
      writeFileSync(destino, out);
      ok++;
    } catch (e) {
      fallos.push(`${meta.path}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 4) sitemap.xml desde ROUTE_META (path/changefreq/priority/lastmod — lastmod lo edita el
  // diseñador al cambiar contenido, JAMÁS la fecha de build: lastmod inflado pierde la señal).
  const fila = (m) =>
    `  <url>\n    <loc>${SITE_URL}${m.path}</loc>\n    <lastmod>${m.lastmod}</lastmod>\n    <changefreq>${m.changefreq}</changefreq>\n    <priority>${m.priority}</priority>\n  </url>\n`;
  const sitemap =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    ROUTE_META.map(fila).join('') +
    '</urlset>\n';
  writeFileSync(join(ROOT, 'dist', 'sitemap.xml'), sitemap, 'utf8');

  // 5b) Shells de rutas privadas: el fallback SPA serviría dist/index.html con las metas de
  // la home (title/description/canonical de '/'). Estas rutas ya llevan X-Robots-Tag noindex,
  // pero su HTML debe ser honesto por sí solo: título propio, sin description/canonical
  // heredados y con robots noindex en el meta. public/_redirects los sirve antes del fallback.
  const PRIVADAS = [
    ['login', 'Iniciar sesión'],
    ['register', 'Crear cuenta'],
    ['restablecer', 'Restablecer contraseña'],
    ['perfil', 'Tu perfil'],
    ['empresa', 'Tu empresa'],
    ['welcome', 'Bienvenido a Civil Cardex'],
    ['dashboard', 'Panel'],
    ['planos', 'Planos'],
    ['catalogomaestro', 'Catálogo maestro'],
    ['visor', 'Visor de planos'],
    ['dibujoRedes', 'Dibujo de redes'],
    ['civilflowareatrabajo', 'Área de trabajo de Civil Flow'],
    ['civilmanagerareatrabajo', 'Área de trabajo de Civil Manager'],
  ];
  for (const [slug, nombre] of PRIVADAS) {
    const out = template
      .replace(/<title>[\s\S]*?<\/title>/s, `<title>${nombre} | Civil Cardex</title>`)
      .replace(/<meta name="description"[^>]*>/, '')
      .replace(/<meta property="og:description"[^>]*>/, '')
      .replace(/<meta property="og:url"[^>]*>/, '')
      .replace(/<meta name="twitter:description"[^>]*>/, '')
      .replace(/<link rel="canonical"[^>]*>/, '')
      .replace(/<link rel="alternate" hreflang="(?:es|x-default)"[^>]*>/g, '')
      .replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="noindex, nofollow"');
    writeFileSync(join(DIST, `${slug}.html`), out, 'utf8');
  }
  console.log(`[prerender] ${PRIVADAS.length} shells de rutas privadas ✓`);

  if (fallos.length) {
    console.warn(
      `[prerender] ${fallos.length}/${ROUTE_META.length} rutas fallaron (dist intacto para el resto):`,
    );
    for (const f of fallos) console.warn('  -', f);
  } else {
    console.log(`[prerender] ${ok}/${ROUTE_META.length} rutas prerenderizadas ✓`);
  }
  return { fallos, total: ROUTE_META.length };
}

main()
  .then(({ fallos, total }) => {
    // Exit code honesto (A-1): prerender roto = build rojo (visible en CI),
    // sin corromper el dist preexistente.
    if (fallos.length) {
      console.error(`[prerender] FALLÓ en ${fallos.length}/${total} rutas — build rojo`);
      process.exitCode = 1;
    }
  })
  .catch((e) => {
    console.error(
      '[prerender] FALLÓ (dist sigue siendo válido):',
      e instanceof Error ? e.message : e,
    );
    process.exitCode = 1;
  })
  .finally(() => {
    // El bundle SSR registra timers (herencias de módulos de cliente): forzar salida.
    process.exit(process.exitCode || 0);
  });
