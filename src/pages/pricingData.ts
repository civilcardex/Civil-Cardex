// Datos de la página de precios: planes marketing, JSON-LD (FAQ/Product) y constantes de
// tarjeta. Extraído verbatim de PricingPage (des-monolitización 2026-10-06).
import type { ModuloId } from '../lib/subscriptions/catalog.ts';

/** Tope del stepper "+" de puestos en la UI (anti-spam de clics): 25+ es venta negociada (CTA Contáctenos), no checkout — distinto del tope automático por pedido total. */
export const PUESTOS_CAP_STEPPER = 99;

/** Planes de marketing de la landing de precios (lo que se MUESTRA; la verdad de cobro es app_precios en BD).
 *  Sin planes fantasma: solo los 2 módulos reales más la venta por volumen de puestos. El CTA lleva a
 *  /register (ruta real): desde la app se compra por módulo y puesto con renovación manual. */
export const plans = Object.freeze([
  {
    id: 'flow',
    nombre: 'Civil Flow',
    precio: 'US$25.00',
    periodo: '/mes por puesto',
    desc: 'Diseño hidrosanitario completo sobre el plano PDF: redes, memorias de cálculo y visores 3D.',
    color: '#00f5ff',
    cta: 'Crear cuenta',
    to: '/register',
    destacado: true,
    features: [
      'Dibujo de redes sobre el plano PDF calibrado',
      'Cálculo de Agua Fría y Agua Caliente (Hunter), sanitaria, lluvias y gas (Renouard)',
      'Cuarto de bombas, equipos de presión y isometrías 3D',
      'Memorias de cálculo en Excel, Word y PDF',
      'Criterios de revisión según el país del proyecto',
    ],
    missing: [],
  },
  {
    id: 'manage',
    nombre: 'Civil Manager',
    precio: 'US$25.00',
    periodo: '/mes por puesto',
    desc: 'Presupuestos y administración de obra con APU (Análisis de Precios Unitarios) y control de costos.',
    color: '#3B82F6',
    cta: 'Crear cuenta',
    to: '/register',
    features: [
      'Análisis de precios unitarios (APU) con 4 secciones de recursos',
      'Catálogos: insumos, cuadrillas, equipos y proveedores',
      'Factor prestacional y estructura AIU configurables',
      'Presupuestos por capítulos con copia de catálogos',
      'Importa el formulario Excel del cliente y exporta Excel/PDF',
    ],
    missing: [],
  },
  {
    id: 'empresas',
    nombre: 'Equipos y firmas',
    precio: '−10% a −20%',
    periodo: 'por volumen',
    desc: 'Puestos para firmas de ingeniería: cada puesto incluye un usuario y el primero es el titular de la licencia.',
    color: '#A855F7',
    cta: 'Crear cuenta',
    to: '/register',
    features: [
      'Los mismos módulos: Civil Flow y Civil Manager',
      'Descuento por volumen: 2-4 puestos −10% · 5-9 puestos −15% · 10-24 puestos −20%',
      '25 o más puestos: precio negociado — escríbenos a contacto@civilcardex.com',
      'Descuento extra por pagar semestral (−10%) o anual (−15%)',
      'Renovación manual: al vencer, tú decides si renuevas',
    ],
    missing: [],
  },
]);

/** Preguntas frecuentes REALES de la modalidad de venta (licencia por módulo con renovación manual).
 *  Es la fuente ÚNICA: la UI las muestra como acordeones y el FAQPage JSON-LD las deriva de aquí,
 *  así el texto visible y el dato estructurado para SEO nunca divergen.
 *  Ej: '¿La renovación es automática?' → 'No: pago único por período y renovación manual.' */
export const FAQ_ITEMS: ReadonlyArray<{ q: string; a: string }> = Object.freeze([
  {
    q: '¿Cómo se venden las licencias de CivilCardex?',
    a: 'Por módulo y por puesto: Civil Flow (diseño hidrosanitario) y Civil Manager (análisis de precios unitarios y presupuestos) se compran por separado. Cada puesto incluye un usuario y el primero es el titular de la licencia.',
  },
  {
    q: '¿Cuánto cuesta cada módulo?',
    a: 'US$25.00 mensuales, US$150.00 semestrales o US$300.00 anuales por módulo y puesto, en dólares estadounidenses (USD). Al pagar semestral se aplica 10% de descuento y anual 15%; cada módulo adicional suma 10% más de descuento.',
  },
  {
    q: '¿La renovación es automática?',
    a: 'No. El pago es único por el período elegido y la renovación es manual: al vencer, tú decides si pagas un nuevo período. Si renuevas antes del vencimiento, el nuevo tiempo se acumula a la vigencia actual.',
  },
  {
    q: '¿Qué pasa cuando vence mi licencia?',
    a: 'El acceso al módulo se pausa hasta que renueves. Tus proyectos y datos se conservan y vuelven a estar disponibles al pagar un nuevo período; nunca hay cobro automático.',
  },
  {
    q: '¿Cómo compro una licencia?',
    a: 'Desde la sección de Precios con tu sesión iniciada: elige los módulos, el período y el número de puestos, y paga con tarjeta en el checkout de Paddle, nuestra pasarela de pagos. La licencia se activa apenas la pasarela confirma el pago.',
  },
  {
    q: '¿Cómo obtengo mi factura o comprobante de pago?',
    a: 'El cobro y los comprobantes se gestionan desde el portal de Paddle, la pasarela que procesa los pagos. CivilCardex no almacena datos de tarjetas de crédito ni débito.',
  },
  {
    q: '¿Hay descuentos para firmas de ingeniería?',
    a: 'Sí. Por volumen de puestos: 2-4 puestos tienen 10% de descuento, 5-9 puestos 15% y 10-24 puestos 20%. Para 25 o más puestos el precio se negocia: escríbenos a contacto@civilcardex.com.',
  },
]);

/** JSON-LD FAQPage de /pricing (SEO): DERIVADO de FAQ_ITEMS — nunca escriba aquí una pregunta que no esté en esa lista. */
export const FAQ_JSONLD = Object.freeze({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_ITEMS.map(({ q, a }) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: a,
    },
  })),
});

/** JSON-LD Product+Offer de /pricing (SEO): oferta REAL representativa — Civil Flow mensual por
 *  puesto (precio lista de app_precios). Sin priceValidUntil a propósito: el precio cambia con un
 *  UPDATE en BD y una fecha vencida penaliza el resultado enriquecido. */
export const PRODUCT_JSONLD = Object.freeze({
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: 'Civil Flow',
  image: 'https://civilcardex.com/logos/civilFlowlogo.webp',
  description:
    'Licencia mensual del módulo de diseño hidrosanitario Civil Flow: redes sobre plano PDF, cálculo por Hunter y Renouard, cuartos de bomba y memorias de cálculo en Excel, Word y PDF. Pago único por período con renovación manual.',
  brand: {
    '@type': 'Brand',
    name: 'Civil Cardex',
  },
  offers: {
    '@type': 'Offer',
    url: 'https://civilcardex.com/pricing',
    priceCurrency: 'USD',
    price: '25.00',
    availability: 'https://schema.org/InStock',
  },
});

// ---------------------------------------------------------------------------
// Página de compra por módulo (SUSCRIPCIONES_ACTIVAS = true).
// ---------------------------------------------------------------------------

/** Bullets de beneficios por módulo para las tarjetas (flow y manage). */
export const BENEFICIOS: Record<ModuloId, string[]> = {
  flow: [
    'Dibujo de redes sobre el plano PDF calibrado',
    'Cálculo AF/AC (Hunter), sanitaria, lluvias y gas (Renouard)',
    'Cuarto de bombas, equipos de presión y isometrías 3D',
    'Memorias de cálculo en Excel, Word y PDF',
    'Criterios de revisión según el país del proyecto',
  ],
  manage: [
    'Análisis de precios unitarios (APU) con 4 secciones de recursos',
    'Catálogos: insumos, cuadrillas, equipos y proveedores',
    'Factor prestacional y estructura AIU configurables',
    'Presupuestos por capítulos con copia de catálogos',
    'Importa el formulario Excel del cliente y exporta Excel/PDF',
  ],
};

/** Icono del módulo en las tarjetas (ruta de asset por ModuloId). */
export const LOGO: Record<ModuloId, string> = {
  flow: '/logos/civilFlowlogo.webp',
  manage: '/logos/civilManagelogo.webp',
};
