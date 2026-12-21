/** Fuente ÚNICA de metas de las rutas públicas prerenderizables: la consume el prerender
 *  (scripts/prerender.mjs vía dist-ssr) y sirve de referencia para los usePageMeta de cada
 *  página — servidor y cliente no divergen. Las rutas privadas NO van aquí. */
import { MODULES_DATA, PAISES_PROYECTO_TEXTO } from '../pages/moduleData.ts';
import { SITE_TARGET, originDe } from '../lib/siteOrigins.ts';
import { ARTICULOS_META } from './articleMeta.ts';

export interface RouteMeta {
  path: string;
  title: string;
  browserTitle?: string;
  /** Muestra el título tal cual en la pestaña, sin el sufijo de marca. */
  titleOnly?: boolean;
  description: string;
  changefreq: 'monthly' | 'weekly' | 'yearly';
  priority: string;
  /** Última fecha en que cambió el CONTENIDO de la ruta (YYYY-MM-DD). No es la fecha de
   *  build: un lastmod que se mueve en cada deploy sin cambio real hace que el crawler
   *  deje de confiar en él. Actualizar a mano SOLO al cambiar contenido. Ej: '2026-10-20'. */
  lastmod: string;
  /** Imagen Open Graph propia de la ruta (JPG 1200x630 servido desde public/). Sin valor
   *  propio cae en DEFAULT_OG_IMAGE. Ej: '/og-civilflow.jpg'. */
  ogImage?: string;
  /** Solo rutas de CONTENIDO editorial (artículos /aprender): el prerender inyecta JSON-LD
   *  schema.org/Article con estos datos. Ej: { autor: 'Equipo CivilCardex', fechaPublicacion: '2026-11-11', descripcion: 'Resumen del artículo…' }. */
  articulo?: ArticuloMeta;
}

/** Datos del artículo que viajan al JSON-LD schema.org/Article (los inyecta scripts/prerender.mjs).
 *  Ej: { autor: 'Equipo CivilCardex', fechaPublicacion: '2026-11-11', descripcion: 'Cómo la curva de Hunter convierte UC en caudal.' }. */
export interface ArticuloMeta {
  /** Nombre del autor que va en schema.org/author. Ej: 'Equipo CivilCardex'. */
  autor: string;
  /** Fecha de publicación original del artículo (YYYY-MM-DD). Ej: '2026-11-11'. */
  fechaPublicacion: string;
  /** Resumen del artículo para el JSON-LD (puede ser más largo que la description de la ruta). Ej: 'Cómo dimensionar caudales con la curva de Hunter según NTC 1500.'. */
  descripcion: string;
  /** Grupo del índice Aprende (red o tema). Ej: 'Sanitaria'. Sin grupo cae en «General». */
  categoria?: string;
}

/** Dominio canónico del sitio: arma canonical/og:url del prerender y del sitemap.
 *  Sale de SITE_TARGET (VITE_SITE_TARGET): el build de docs emite docs.civilcardex.com,
 *  el resto www. Sin variable (tests, build actual) = www, sin cambios. Ej: 'https://docs.civilcardex.com'. */
export const SITE_URL = originDe(SITE_TARGET);

/** Origen canónico de la documentación (docs.civilcardex.com), fijo en cualquier build. Ej: 'https://docs.civilcardex.com'. */
export const SITE_URL_DOCS = originDe('docs');

/** Categorías de la documentación con URL propia y contenido prerenderizado.
 *  `id` = clave interna (docData, NO cambia) · `slug` = alias antiguo /docs/<slug> (histórico)
 *  · `docsSlug` = ruta nueva en docs.civilcardex.com (/flow/<docsSlug>, /manager/<docsSlug>).
 *  Ej: { id: 'hidraulica', slug: 'flow-principios-de-hidraulica', docsSlug: 'hidraulica' }. */
export const DOC_CATEGORIES = [
  {
    id: 'hidraulica',
    slug: 'flow-principios-de-hidraulica',
    docsSlug: 'hidraulica',
    title: 'Principios de hidráulica',
    description:
      'Documentación de principios de hidráulica de Civil Flow: caudal, velocidad, pérdidas y criterios de cálculo de redes.',
  },
  {
    id: 'sanitarias',
    slug: 'flow-redes-sanitarias',
    docsSlug: 'sanitarias',
    title: 'Redes sanitarias',
    description:
      'Documentación de redes sanitarias de Civil Flow: unidades de desagüe, pendientes, ventilación y comprobaciones por tramo.',
  },
  {
    id: 'lluvias',
    slug: 'flow-aguas-lluvias',
    docsSlug: 'lluvias',
    title: 'Aguas lluvias',
    description:
      'Documentación de aguas lluvias de Civil Flow: captación, intensidad local de lluvia, caudales y dimensionamiento de la red.',
  },
  {
    id: 'agua_fria',
    slug: 'flow-agua-fria',
    docsSlug: 'agua-fria',
    title: 'Agua fría',
    description:
      'Documentación de agua fría de Civil Flow: aparatos, unidades de consumo, caudal probable, pérdidas y presión disponible.',
  },
  {
    id: 'agua_caliente',
    slug: 'flow-agua-caliente',
    docsSlug: 'agua-caliente',
    title: 'Agua caliente',
    description:
      'Documentación de agua caliente de Civil Flow: demanda, equipos, trazado y verificación hidráulica.',
  },
  {
    id: 'gas',
    slug: 'flow-red-de-gas',
    docsSlug: 'gas',
    title: 'Red de gas',
    description:
      'Documentación de gas de Civil Flow: caudales por aparato, método de Renouard, presión y comprobaciones de diseño.',
  },
  {
    id: 'rci',
    slug: 'flow-contra-incendios',
    docsSlug: 'rci',
    title: 'Red contra incendio',
    description:
      'Documentación de red contra incendio de Civil Flow: componentes, caudales, presión y criterios de diseño aplicables.',
  },
  {
    id: 'equipos',
    slug: 'flow-bombas-tanques-y-equipos',
    docsSlug: 'equipos',
    title: 'Equipos de presión',
    description:
      'Documentación de equipos de presión de Civil Flow: selección, datos de entrada y lectura de resultados.',
  },
  {
    id: 'normas_pais',
    slug: 'flow-normativa-por-pais',
    docsSlug: 'normas-pais',
    title: 'Normas por país',
    description:
      'Documentación de los criterios por país de Civil Flow y del alcance de sus verificaciones técnicas.',
  },
  {
    id: 'tablas',
    slug: 'flow-tablas-y-verificaciones',
    docsSlug: 'tablas',
    title: 'Tablas de diseño',
    description:
      'Guía de las tablas de diseño de Civil Flow: datos calculados, controles y lectura de resultados por red.',
  },
  {
    id: 'formulas',
    slug: 'flow-formulas-del-sistema',
    docsSlug: 'formulas',
    title: 'Fórmulas de cálculo',
    description:
      'Fórmulas hidráulicas y sanitarias usadas en la documentación de Civil Flow, con variables y unidades.',
  },
  {
    id: 'manual',
    slug: 'flow-manual-de-usuario',
    docsSlug: 'manual',
    title: 'Manual de Civil Flow',
    description:
      'Manual de Civil Flow: recorrido de trabajo, planos, redes y resultados del proyecto.',
  },
  {
    id: 'manager',
    slug: 'manager-informacion-general',
    docsSlug: 'general',
    title: 'Civil Manager: guía general',
    description:
      'Guía general de Civil Manager: del catálogo de recursos al análisis de precios unitarios y al presupuesto de obra.',
  },
  {
    id: 'manager-catalogs',
    slug: 'manager-catalogos-de-recursos',
    docsSlug: 'catalogos',
    title: 'Catálogos de Civil Manager',
    description:
      'Cómo organizar colaboradores, cuadrillas, insumos, equipos y proveedores para los análisis de precios unitarios de Civil Manager.',
  },
  {
    id: 'manager-apu',
    slug: 'manager-analisis-de-precios-unitarios',
    docsSlug: 'apu',
    title: 'APU de Civil Manager',
    description:
      'Guía de análisis de precios unitarios en Civil Manager: recursos, consumos, rendimientos y revisión del costo directo.',
  },
  {
    id: 'manager-budgets',
    slug: 'manager-presupuestos-y-entregables',
    docsSlug: 'presupuestos',
    title: 'Presupuestos y entregables',
    description:
      'Guía de presupuestos de Civil Manager: proyectos, ítems, resumen AIU, importación de formularios y entregables.',
  },
  {
    id: 'manager-config',
    slug: 'manager-configuracion-y-criterios',
    docsSlug: 'configuracion',
    title: 'Configuración y criterios',
    description:
      'Configura el perfil de país, factores prestacionales, unidades y parámetros económicos de Civil Manager antes de cotizar.',
  },
] as const;

/** Id interno de una categoría de documentación. Ej: 'hidraulica'. */
export type DocCategoryId = (typeof DOC_CATEGORIES)[number]['id'];

/** Módulo de una categoría: las flow viven bajo /flow/, las manager bajo /manager/. Ej: 'hidraulica' -> 'flow'. */
export function moduloDocs(id: DocCategoryId): 'flow' | 'manager' {
  return id.startsWith('manager') ? 'manager' : 'flow';
}

/** Ruta nueva en docs (docs.civilcardex.com); en www los alias /docs/<slug> e /docs/<id> resuelven y redirigen aquí. */
export function docsPath(id: DocCategoryId): string {
  const category = DOC_CATEGORIES.find((item) => item.id === id);
  if (!category) throw new Error(`Categoría de documentación sin ruta: ${id}`);
  return `/${moduloDocs(category.id)}/${category.docsSlug}`;
}

/** Alias antiguos (mismo origen) de una categoría: slug largo e id interno. Ej: ['/docs/flow-red-de-gas', '/docs/gas']. */
export function docsAliases(id: DocCategoryId): string[] {
  const category = DOC_CATEGORIES.find((item) => item.id === id);
  if (!category) throw new Error(`Categoría de documentación sin ruta: ${id}`);
  return [`/docs/${category.slug}`, `/docs/${category.id}`];
}

const categoriaPorSegmento = (segmento: string): DocCategoryId | null =>
  DOC_CATEGORIES.find(
    (item) => item.docsSlug === segmento || item.slug === segmento || item.id === segmento,
  )?.id ?? null;

/** Resuelve la categoría interna desde una ruta de docs: acepta la nueva (/flow/<slug>, /manager/<slug>),
 *  la raíz (/:category) y los alias (/docs/<slug>, /docs/<id>); si no hay segmento, lee el fragmento #categoria.
 *  Devuelve null si no corresponde a ninguna categoría (la página usa su categoría por defecto).
 *  Ej: categoriaDocsDeRuta('/manager/presupuestos') -> 'manager-budgets'; ('/docs#agua_fria') -> 'agua_fria'. */
export function categoriaDocsDeRuta(pathname: string, hash = ''): DocCategoryId | null {
  const segmentos = pathname.split('/').filter(Boolean);
  if (segmentos.length > 0) {
    const ultimo = segmentos[segmentos.length - 1];
    const id = categoriaPorSegmento(ultimo);
    if (id) {
      const modulo = segmentos[0];
      // con prefijo de módulo explícito (/flow/... o /manager/...) la categoría debe ser de ese módulo
      if (
        (modulo === 'flow' || modulo === 'manager') &&
        moduloDocs(id) !== modulo &&
        segmentos.length > 1
      )
        return null;
      return id;
    }
    // segmento final desconocido y sin hash útil: no es una categoría (p. ej. /docs/inexistente)
    if (!hash) return null;
  }
  const delHash = hash.replace(/^#/, '');
  return delHash ? categoriaPorSegmento(delHash) : null;
}

/** Imagen Open Graph por defecto (JPG 1200x630 en public/) para las rutas sin una propia.
 *  Ej: una ruta legal sirve /og-image-v2.jpg. */
export const DEFAULT_OG_IMAGE = '/og-image-v2.jpg';

/** Imagen OG propia por ruta; el resto usa DEFAULT_OG_IMAGE. Los JPG los genera
 *  scripts/generateOgImages.mjs (misma lista de claves). Ej: '/aprender/metodo-hunter' -> '/og-hunter.jpg'. */
const OG_IMAGE_BY_PATH: Record<string, string> = {
  '/': '/og-home.jpg',
  '/civilflow': '/og-civilflow.jpg',
  '/civilmanager': '/og-civilmanager.jpg',
  '/pricing': '/og-pricing.jpg',
  '/docs': '/og-docs.jpg',
  '/aprender': '/og-learn.jpg',
  '/aprender/metodo-hunter': '/og-hunter.jpg',
  '/aprender/manning-flujo-parcial': '/og-manning.jpg',
  '/aprender/metodo-renouard-gas': '/og-renouard.jpg',
  '/flow/rci': '/og-rci.jpg',
};

/** Rutas públicas con su title/description y señales de sitemap. */
export const ROUTE_META: RouteMeta[] = (
  [
    {
      path: '/',
      title: 'Diseño hidrosanitario y presupuestos para América Latina',
      browserTitle: 'Civil Cardex | Diseño hidrosanitario y presupuestos',
      description: `Civil Flow y Civil Manager para proyectos de diseño de redes y presupuestos de obra en ${PAISES_PROYECTO_TEXTO}.`,
      changefreq: 'monthly',
      priority: '1.0',
      lastmod: '2026-12-02',
    },
    {
      path: '/pricing',
      title: 'Precios',
      description: `Conozca los planes de Civil Flow y Civil Manager para proyectos en ${PAISES_PROYECTO_TEXTO}.`,
      changefreq: 'weekly',
      priority: '0.7',
      lastmod: '2026-12-02',
    },
    {
      path: '/docs',
      title: 'Documentación de Civil Flow y Civil Manager',
      description:
        'Guías de Civil Flow para redes hidrosanitarias y de Civil Manager para catálogos, análisis de precios unitarios y presupuestos de obra.',
      changefreq: 'weekly',
      priority: '0.7',
      lastmod: '2026-12-02',
    },
    ...DOC_CATEGORIES.map((category) => ({
      path: docsPath(category.id),
      title: `${category.title} | Documentación`,
      description: category.description,
      changefreq: 'monthly' as const,
      priority: '0.6',
      lastmod: '2026-12-02',
    })),
    {
      path: '/civilflow',
      title: 'Civil Flow',
      description: MODULES_DATA.flow.description,
      changefreq: 'monthly',
      priority: '0.8',
      lastmod: '2026-12-02',
    },
    {
      path: '/civilstructure',
      title: 'Civil Structure',
      description: MODULES_DATA.structure.description,
      changefreq: 'monthly',
      priority: '0.8',
      lastmod: '2026-12-02',
    },
    {
      path: '/civilterrain',
      title: 'Civil Terrain',
      description: MODULES_DATA.terrain.description,
      changefreq: 'monthly',
      priority: '0.8',
      lastmod: '2026-12-02',
    },
    {
      path: '/civilmanager',
      title: 'Civil Manager',
      description: MODULES_DATA.manage.description,
      changefreq: 'monthly',
      priority: '0.8',
      lastmod: '2026-12-02',
    },
    {
      path: '/civilroads',
      title: 'Civil Roads',
      description: MODULES_DATA.roads.description,
      changefreq: 'monthly',
      priority: '0.8',
      lastmod: '2026-12-02',
    },
    {
      path: '/terminos',
      title: 'Términos y Condiciones',
      description:
        'Términos de uso de CivilCardex: cuenta, suscripciones por módulo con renovación manual, propiedad intelectual, datos personales y ley aplicable.',
      changefreq: 'yearly',
      priority: '0.3',
      lastmod: '2026-12-12',
    },
    {
      path: '/privacidad',
      title: 'Política de Privacidad',
      description:
        'Política de tratamiento de datos personales de CivilCardex conforme a la Ley 1581 de 2012: datos tratados, finalidades, derechos del titular y procedimientos.',
      changefreq: 'yearly',
      priority: '0.3',
      lastmod: '2026-12-12',
    },
    {
      path: '/reembolsos',
      title: 'Política de Reembolsos',
      description:
        'Política de reembolsos de CivilCardex: cuándo aplica el prorrateo por fallo del servicio, cómo solicitarlo, plazos, contracargos y derecho de retracto.',
      changefreq: 'yearly',
      priority: '0.3',
      lastmod: '2026-12-12',
    },
    {
      path: '/cookies',
      title: 'Política de Cookies',
      description:
        'Política de cookies y almacenamiento local de CivilCardex: qué se guarda, para qué, y cómo gestionar el consentimiento.',
      changefreq: 'yearly',
      priority: '0.3',
      lastmod: '2026-12-12',
    },
    {
      path: '/aprender',
      title: 'Aprende: métodos de diseño hidrosanitario',
      description:
        'Métodos de diseño hidrosanitario con ejemplos numéricos: Hunter, Manning, Hazen-Williams, UC vs UD, lluvias, gas, rociadores, equipos y APU por país.',
      changefreq: 'monthly',
      priority: '0.5',
      lastmod: '2026-12-12',
    },
    ...ARTICULOS_META,
  ] satisfies RouteMeta[]
).map((meta) => ({
  ...meta,
  ogImage: OG_IMAGE_BY_PATH[meta.path] ?? DEFAULT_OG_IMAGE,
}));

// Contrato para el prerender de docs (otro frente: scripts/prerender.mjs + proyecto Pages civilcardex-docs):
// ROUTE_META_DOCS es el sitemap/canónica PROPIO de docs.civilcardex.com (raíz + 17 categorías nuevas);
// el prerender de docs debe iterarlo con SITE_URL_DOCS = 'https://docs.civilcardex.com' y renderizar
// DocsPage en cada path. El prerender de www sigue usando ROUTE_META + SITE_URL (www). No mezclar:
// ROUTE_META completo en docs produciría un sitemap con rutas comerciales apuntando al origen docs.
/** Metas propias de docs.civilcardex.com: raíz (índice de documentación) + una por categoría. */
export const ROUTE_META_DOCS: RouteMeta[] = [
  {
    ...(ROUTE_META.find((m) => m.path === '/docs') as RouteMeta),
    path: '/',
  },
  ...DOC_CATEGORIES.map((category) => ({
    path: docsPath(category.id),
    title: `${category.title} | Documentación`,
    description: category.description,
    changefreq: 'monthly' as const,
    priority: '0.6',
    lastmod: '2026-12-02',
    ogImage: OG_IMAGE_BY_PATH[docsPath(category.id)] ?? DEFAULT_OG_IMAGE,
  })),
];

// Decisión: las páginas leen de aquí en vez de reescribir su texto — antes cada usePageMeta
// repetía el suyo y el prerender usaba el de ROUTE_META: dos copias que podían divergir
// (el crawler veía una cosa y el navegador otra).
/** Metas de una ruta (título y descripción) leídas de la fuente única ROUTE_META, con o sin barra inicial.
 *  @returns El título y la descripción, o null si la ruta no está en el catálogo. Ej: metaDeRuta('/pricing/') → título «Precios». */
export function metaDeRuta(
  path: string,
): Pick<RouteMeta, 'title' | 'description' | 'titleOnly' | 'browserTitle'> | null {
  const limpio = path.replace(/\/+$/, '') || '/';
  const meta = ROUTE_META.find((m) => m.path === limpio);
  if (!meta) return null;
  return {
    title: meta.title,
    description: meta.description,
    titleOnly: meta.titleOnly,
    browserTitle: meta.browserTitle,
  };
}
