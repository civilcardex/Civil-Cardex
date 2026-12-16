/** Literales del catálogo de artículos (rutas editoriales /aprender con `articulo`): routeMeta.ts
 *  los ensambla en ROUTE_META en este mismo orden. Solo datos; el tipo se importa solo como
 *  tipo para no crear ciclo de runtime. Ej: la primera entrada es '/aprender/metodo-hunter'. */
import type { RouteMeta } from './routeMeta.ts';

export const ARTICULOS_META: RouteMeta[] = [
  {
    path: '/aprender/metodo-hunter',
    title: 'Método Hunter: caudal probable y cambio en 240 UC',
    description:
      'Cómo Civil Flow convierte unidades de consumo en caudal probable mediante una curva de dos tramos. Ejemplo numérico y límites de aplicación.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-11-11',
      descripcion:
        'Qué es la probabilidad de uso simultáneo, cómo se suman las unidades de consumo y cómo Civil Flow calcula el caudal probable con su curva de dos tramos y un ejemplo numérico.',
      categoria: 'Agua fría',
    },
  },
  {
    path: '/aprender/fuerza-tractiva-sanitaria',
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
      categoria: 'Sanitaria',
    },
  },
  {
    path: '/aprender/perdidas-hazen-williams',
    title: 'Pérdidas Hazen-Williams: del caudal probable a la presión del aparato',
    description:
      'Cómo la fórmula de Hazen-Williams convierte caudal, longitud, coeficiente C y diámetro interior en pérdida de carga, y por qué el aparato más desfavorable manda.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'Fórmula hf = 10.67·L·Q^1.852/(C^1.852·D^4.87) en SI, valores de C por material, ejemplo numérico verificado y cadena de presión hasta el aparato crítico.',
      categoria: 'Agua fría',
    },
  },
  {
    path: '/aprender/ud-vs-uc',
    title: 'UC vs UD: suministro y desagüe usan tablas distintas',
    description:
      'Las UC (Unidades de Consumo) dimensionan el suministro a presión y las UD (Unidades de Desagüe) el desagüe por gravedad. Tabla comparativa del catálogo y ejemplo de un baño.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'Por qué el mismo aparato vale distinto en suministro y en desagüe, con la tabla UC/UD del catálogo de la app y el ejemplo 3.7 UC vs 8 UD de un baño típico.',
      categoria: 'Sanitaria',
    },
  },
  {
    path: '/aprender/manning-flujo-parcial',
    title: 'Manning en flujo parcial: tirante, velocidad y Froude',
    description:
      'La red sanitaria fluye parcialmente llena: cómo Manning y la geometría del círculo dan el tirante y/D, la velocidad real y el régimen de cada tramo.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'De la razón q/Qo a tubo lleno al tirante real: ejemplos con pendiente y diámetro, criterios de velocidad, llenado y Froude, y errores comunes de diseño.',
      categoria: 'Sanitaria',
    },
  },
  {
    path: '/aprender/metodo-racional-lluvias',
    title: 'Método racional en aguas lluvias: Q = C·I·A',
    description:
      'Cómo el método racional estima el caudal de una cubierta con coeficiente de escorrentía, intensidad local de lluvia y área aportante, con chequeo de bajante.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'Fórmula Q = C·I·A/3600 en L/s, tabla de coeficientes C, papel de las curvas IDF locales y ejemplo de cubierta con chequeo Wyly-Eaton del bajante.',
      categoria: 'Aguas lluvias',
    },
  },
  {
    path: '/aprender/agua-caliente',
    title: 'Agua caliente: demanda simultánea y recirculación',
    description:
      'La red de agua caliente usa la misma curva de Hunter que la fría, pero la presión de entrada la fija el calentador. Pérdidas de calor y caudal de recirculación con ejemplo.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'UC de agua caliente, materiales por temperatura, pérdidas de calor Qperd = U·A·(Tm−Ta) y caudal de recirculación, con errores comunes de diseño.',
      categoria: 'Agua caliente',
    },
  },
  {
    path: '/aprender/metodo-renouard-gas',
    title: 'Gas: método de Renouard y presión residual',
    description:
      'Cómo el método de Renouard dimensiona redes de gas a baja presión: caída ΔP por tramo, simultaneidad de aparatos y presión residual en el aparato más lejano.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'Fórmula ΔP = 23200·L·q^1.82·DR^0.82/Di^4.82, factor de simultaneidad, correcciones por altitud y densidad, y ejemplo numérico verificado.',
      categoria: 'Gas',
    },
  },
  {
    path: '/aprender/rociadores-densidad-area',
    title: 'Rociadores: densidad/área, separación S y L (NFPA 13)',
    description:
      'Qué significan S y L en el diseño de rociadores, cómo la densidad/área por riesgo define el caudal y los requeridos, y qué es la DMR.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'Método densidad/área NFPA 13 con tabla por riesgo del motor, DMR = S máx÷2 y ejemplo verificado del riesgo leve (1,066.24 ft², 7 rociadores fluyendo).',
      categoria: 'Contra incendio',
    },
  },
  {
    path: '/aprender/equipos-presion-bombeo',
    title: 'Equipos de presión: tanque elevado vs bombeo',
    description:
      'Presión por gravedad desde un tanque elevado o por bombeo: altura manométrica, punto de operación entre la curva de la bomba y la del sistema, y NPSH.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'Hm = Hs + Hi + hf,s + hf,i, Qbombeo = 1.25·Qdiseño, cadena de potencia Phid→Peje→HP y chequeo NPSH contra cavitación, con ejemplo.',
      categoria: 'Equipos',
    },
  },
  {
    path: '/aprender/apu-costo-directo',
    title: 'APU: costo directo, rendimiento e imprevistos',
    description:
      'Cómo se compone un análisis de precios unitarios en Civil Manager: costo directo por recursos, rendimiento de cuadrilla, desperdicio sin duplicar e imprevistos del presupuesto.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'La unidad manda en el APU: costo directo = mano de obra + equipos + insumos + transporte, ejemplo de rendimiento y errores comunes de doble conteo.',
      categoria: 'Civil Manager',
    },
  },
  {
    path: '/aprender/verificar-norma-por-pais',
    title: 'Cómo verificar la norma de tu país antes de diseñar',
    description:
      'Recorrido en 5 pasos para identificar la jurisdicción, la norma citada y el perfil de país que usa Civil Flow antes de aplicar un criterio a tu proyecto.',
    changefreq: 'monthly',
    priority: '0.6',
    lastmod: '2026-12-12',
    articulo: {
      autor: 'Equipo CivilCardex',
      fechaPublicacion: '2026-12-12',
      descripcion:
        'Selector de país (vacío = Colombia), rangos de chequeo por red y país, y errores comunes como confundir presión mínima de red con presión en el aparato.',
      categoria: 'Normativa',
    },
  },
];
