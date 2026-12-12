/** Fuente ÚNICA de metas de las rutas públicas prerenderizables: la consume el prerender
 *  (scripts/prerender.mjs vía dist-ssr) y sirve de referencia para los usePageMeta de cada
 *  página — servidor y cliente no divergen. Las rutas privadas NO van aquí. */
import { MODULES_DATA, PAISES_PROYECTO_TEXTO } from '../pages/moduleData.ts';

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
  /** Solo rutas de CONTENIDO editorial (artículos /aprende): el prerender inyecta JSON-LD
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
}

/** Dominio canónico del sitio: arma canonical/og:url del prerender y del sitemap. */
export const SITE_URL = 'https://www.civilcardex.com';

/** Categorías de la documentación con URL propia y contenido prerenderizado. */
export const DOC_CATEGORIES = [
  {
    id: 'hidraulica',
    slug: 'flow-principios-de-hidraulica',
    title: 'Principios de hidráulica',
    description:
      'Documentación de principios de hidráulica de Civil Flow: caudal, velocidad, pérdidas y criterios de cálculo de redes.',
  },
  {
    id: 'sanitarias',
    slug: 'flow-redes-sanitarias',
    title: 'Redes sanitarias',
    description:
      'Documentación de redes sanitarias de Civil Flow: unidades de desagüe, pendientes, ventilación y comprobaciones por tramo.',
  },
  {
    id: 'lluvias',
    slug: 'flow-aguas-lluvias',
    title: 'Aguas lluvias',
    description:
      'Documentación de aguas lluvias de Civil Flow: captación, intensidad local de lluvia, caudales y dimensionamiento de la red.',
  },
  {
    id: 'agua_fria',
    slug: 'flow-agua-fria',
    title: 'Agua fría',
    description:
      'Documentación de agua fría de Civil Flow: aparatos, unidades de consumo, caudal probable, pérdidas y presión disponible.',
  },
  {
    id: 'agua_caliente',
    slug: 'flow-agua-caliente',
    title: 'Agua caliente',
    description:
      'Documentación de agua caliente de Civil Flow: demanda, equipos, trazado y verificación hidráulica.',
  },
  {
    id: 'gas',
    slug: 'flow-red-de-gas',
    title: 'Red de gas',
    description:
      'Documentación de gas de Civil Flow: caudales por aparato, método de Renouard, presión y comprobaciones de diseño.',
  },
  {
    id: 'rci',
    slug: 'flow-contra-incendios',
    title: 'Red contra incendio',
    description:
      'Documentación de red contra incendio de Civil Flow: componentes, caudales, presión y criterios de diseño aplicables.',
  },
  {
    id: 'equipos',
    slug: 'flow-bombas-tanques-y-equipos',
    title: 'Equipos de presión',
    description:
      'Documentación de equipos de presión de Civil Flow: selección, datos de entrada y lectura de resultados.',
  },
  {
    id: 'normas_pais',
    slug: 'flow-normativa-por-pais',
    title: 'Normas por país',
    description:
      'Documentación de los criterios por país de Civil Flow y del alcance de sus verificaciones técnicas.',
  },
  {
    id: 'tablas',
    slug: 'flow-tablas-y-verificaciones',
    title: 'Tablas de diseño',
    description:
      'Guía de las tablas de diseño de Civil Flow: datos calculados, controles y lectura de resultados por red.',
  },
  {
    id: 'formulas',
    slug: 'flow-formulas-del-sistema',
    title: 'Fórmulas de cálculo',
    description:
      'Fórmulas hidráulicas y sanitarias usadas en la documentación de Civil Flow, con variables y unidades.',
  },
  {
    id: 'manual',
    slug: 'flow-manual-de-usuario',
    title: 'Manual de Civil Flow',
    description:
      'Manual de Civil Flow: recorrido de trabajo, planos, redes y resultados del proyecto.',
  },
  {
    id: 'manager',
    slug: 'manager-informacion-general',
    title: 'Civil Manager: guía general',
    description:
      'Guía general de Civil Manager: del catálogo de recursos al análisis de precios unitarios y al presupuesto de obra.',
  },
  {
    id: 'manager-catalogs',
    slug: 'manager-catalogos-de-recursos',
    title: 'Catálogos de Civil Manager',
    description:
      'Cómo organizar colaboradores, cuadrillas, insumos, equipos y proveedores para los análisis de precios unitarios de Civil Manager.',
  },
  {
    id: 'manager-apu',
    slug: 'manager-analisis-de-precios-unitarios',
    title: 'APU de Civil Manager',
    description:
      'Guía de análisis de precios unitarios en Civil Manager: recursos, consumos, rendimientos y revisión del costo directo.',
  },
  {
    id: 'manager-budgets',
    slug: 'manager-presupuestos-y-entregables',
    title: 'Presupuestos de Civil Manager',
    description:
      'Guía de presupuestos de Civil Manager: proyectos, ítems, resumen AIU, importación de formularios y entregables.',
  },
  {
    id: 'manager-config',
    slug: 'manager-configuracion-y-criterios',
    title: 'Configuración de Civil Manager',
    description:
      'Configura el perfil de país, factores prestacionales, unidades y parámetros económicos de Civil Manager antes de cotizar.',
  },
] as const;

/** Ruta pública de una subpestaña; las claves de docData siguen siendo internas. */
export function docsPath(id: (typeof DOC_CATEGORIES)[number]['id']): string {
  const category = DOC_CATEGORIES.find((item) => item.id === id);
  if (!category) throw new Error(`Categoría de documentación sin ruta: ${id}`);
  return `/docs/${category.slug}`;
}

/** Rutas públicas con su title/description y señales de sitemap. */
export const ROUTE_META: RouteMeta[] = [
  {
    path: '/',
    title: 'Diseño hidrosanitario y presupuestos para América Latina',
    browserTitle: 'Civil Cardex',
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
    title: 'Documentación',
    titleOnly: true,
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
      'Términos y condiciones de uso de CivilCardex: cuenta de usuario, suscripciones por módulo con renovación manual, propiedad intelectual, datos personales y ley aplicable colombiana.',
    changefreq: 'yearly',
    priority: '0.3',
    lastmod: '2026-10-20',
  },
  {
    path: '/privacidad',
    title: 'Política de Privacidad',
    description:
      'Política de tratamiento de datos personales de CivilCardex conforme a la Ley 1581 de 2012: datos tratados, finalidades, derechos del titular y procedimientos.',
    changefreq: 'yearly',
    priority: '0.3',
    lastmod: '2026-10-20',
  },
  {
    path: '/reembolsos',
    title: 'Política de Reembolsos',
    description:
      'Política de reembolsos de CivilCardex: cuándo aplica el prorrateo por fallo del servicio, cómo solicitarlo, plazos, contracargos y derecho de retracto.',
    changefreq: 'yearly',
    priority: '0.3',
    lastmod: '2026-12-04',
  },
  {
    path: '/cookies',
    title: 'Política de Cookies',
    description:
      'Política de cookies y almacenamiento local de CivilCardex: qué se guarda, para qué, y cómo gestionar el consentimiento.',
    changefreq: 'yearly',
    priority: '0.3',
    lastmod: '2026-10-20',
  },
  {
    path: '/aprende',
    title: 'Aprende: métodos de diseño hidrosanitario',
    description:
      'Artículos técnicos con ejemplos de caudal probable por el método de Hunter y autolimpieza por fuerza tractiva. Verifique la norma local aplicable.',
    changefreq: 'monthly',
    priority: '0.5',
    lastmod: '2026-12-02',
  },
  {
    path: '/aprender/metodo-hunter',
    title: 'Método Hunter: caudal probable y cambio en 240 UC',
    description:
      'Cómo Civil Flow convierte unidades de consumo en caudal probable mediante una curva de dos tramos. Ejemplo numérico y límites de aplicación.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-02',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-11-11',
      descripcion:
        'Qué es la probabilidad de uso simultáneo, cómo se suman las unidades de consumo y cómo Civil Flow calcula el caudal probable con su curva de dos tramos y un ejemplo numérico.',
    },
  },
  {
    path: '/aprende/fuerza-tractiva-sanitaria',
    title: 'Fuerza tractiva en redes sanitarias: autolimpieza',
    description:
      'Qué es la fuerza tractiva (τ = ρ·g·Rh·S), cómo influye en la autolimpieza de una red sanitaria y cómo interpretar un ejemplo de cálculo.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-02',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-11-11',
      descripcion:
        'Qué es la tensión tractiva, cómo se calcula con τ = ρ·g·Rh·S y cómo influyen el diámetro y la pendiente, con un ejemplo numérico y la advertencia de verificar el criterio local.',
    },
  },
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
