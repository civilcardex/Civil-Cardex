import { NOMBRES_PAIS, PAISES_ADMITIDOS } from '../modules/civilflow/constants/jurisdiction.ts';

/** Lista pública de países tomada del mismo catálogo que usan los proyectos. */
export const PAISES_PROYECTO_TEXTO = new Intl.ListFormat('es').format(
  PAISES_ADMITIDOS.map((codigo) => NOMBRES_PAIS[codigo]),
);

/** Tarjeta de funcionalidad del módulo (icono + título + descripción) que pinta ModulePage. */
export interface Feature {
  icon: string;
  title: string;
  desc: string;
  span?: string;
  badge?: string | null;
  badgeColor?: string | null;
}

/** Fila de la tabla de especificaciones del módulo (una norma por columna de red). */
export interface Spec {
  param: string;
  hid: string;
  san: string;
  gas: string;
  vent?: string;
  rci?: string;
}

/** Config de una página de módulo: textos del hero, acento, features, specs y layout propio. Ej: flow usa customLayout 'flow'. */
export interface ModuleConfig {
  /** Ruta pública del módulo (la usan ROUTE_META y el prerender). */
  ruta: string;
  title: string;
  accent: string;
  logo: string;
  badgeLabel: string;
  headline: string;
  description: string;
  /** Solo flow/manage renderizan features: los demás módulos caen en «En construcción» (early-return de ModulePage). */
  features?: Feature[];
  specs?: Spec[];
  customLayout?: 'flow' | 'manage';
}

export const NEW_PROJECT_CTA_TEXT = 'Iniciar nuevo proyecto';

export interface ModuleHeroProps {
  cfg: ModuleConfig;
  onCtaClick: () => void;
  ctaDisabled: boolean;
}

/** Los 6 módulos indexados por id ('flow', 'manage', …): fuente de los heroes, precios y ROUTE_META. */
export const MODULES_DATA: Record<string, ModuleConfig> = {
  flow: {
    title: 'Civil Flow',
    ruta: '/civilflow',
    accent: '#00dce5',
    logo: '/logos/civilFlowlogo.webp',
    badgeLabel: 'Módulo Principal',
    headline: 'Diseño hidrosanitario con revisión técnica por tramo',
    description: `Diseñe redes hidrosanitarias, de gas y contra incendio sobre planos en ${PAISES_PROYECTO_TEXTO}. Revise criterios por tramo según el país del proyecto.`,
    features: [
      {
        icon: 'design_services',
        title: 'Dibujo de redes sobre plano',
        desc: 'Cargue planos en PDF o imagen y trace ramales, bajantes, áreas, dimensiones, anotaciones y líneas guía por nivel (sótano, piso, cubierta). Visualización isométrica y autosave por plano.',
      },
      {
        icon: 'speed',
        title: 'Cálculo hidráulico en tiempo real',
        desc: 'Unidades de consumo (Hunter) y descarga por aparato, caudales y pérdidas de carga mientras diseña. Indicadores de revisión para la pérdida de presión en gas.',
      },
      {
        icon: 'description',
        title: 'Memorias de cálculo exportables',
        desc: 'Generación de memorias con datos del proyecto, materiales por red, aparatos, cálculo de cubierta, diseño de gas, selección de calentadores y resultados de revisión técnica.',
      },
    ],
    specs: [
      {
        param: 'Método de cálculo',
        hid: 'Hunter',
        san: 'Manning',
        gas: 'Renouard',
        vent: 'Cálculo de ventilación',
        rci: 'Densidad/Área',
      },
      {
        param: 'Redes soportadas',
        hid: 'Agua fría, agua caliente',
        san: 'Sanitaria, aguas lluvias',
        gas: 'Gas',
        vent: 'Ventilación',
        rci: 'Contra incendio',
      },
      {
        param: 'Chequeos de diseño',
        hid: 'Caudal y presión',
        san: 'Velocidad y llenado',
        gas: 'Velocidad y pérdida de presión',
        vent: 'Longitud y diámetro',
        rci: 'Caudal y presión',
      },
    ],
    customLayout: 'flow',
  },
  structure: {
    title: 'Civil Structure',
    ruta: '/civilstructure',
    accent: '#00f5ff',
    logo: '/logos/civilStructurelogo.webp',
    badgeLabel: 'Módulo Estructural',
    headline: 'CivilStructure: Análisis de Elementos Finitos sobre Terreno Real',
    description:
      'Módulo de diseño estructural en construcción. Todavía no está disponible para crear proyectos.',
  },
  terrain: {
    title: 'Civil Terrain',
    ruta: '/civilterrain',
    accent: '#79ff5b',
    logo: '/logos/civilTerrainlogo.webp',
    badgeLabel: 'Módulo CivilTerrain',
    headline: 'Modelado Digital de Elevación de Próxima Generación',
    description:
      'Módulo de topografía y terreno en construcción. Todavía no está disponible para crear proyectos.',
  },
  manage: {
    title: 'Civil Manager',
    ruta: '/civilmanager',
    accent: '#f59e0b',
    logo: '/logos/civilManagelogo.webp',
    badgeLabel: 'Módulo de Gestión',
    headline: 'Presupuestos y APU de Obra Civil',
    description: `Gestione presupuestos y análisis de precios unitarios con catálogos y perfiles de país para ${PAISES_PROYECTO_TEXTO}.`,
    customLayout: 'manage',
  },
  roads: {
    title: 'Civil Roads',
    ruta: '/civilroads',
    accent: '#FFC107',
    logo: '/logos/civilRoadslogo.webp',
    badgeLabel: 'CivilRoads Module',
    headline: 'Infraestructura Vial de Alta Precisión.',
    description:
      'Módulo de diseño vial en construcción. Todavía no está disponible para crear proyectos.',
    features: [
      {
        icon: 'design_services',
        title: 'Diseño Geométrico de Alineamientos',
        desc: 'Trazado avanzado de plantas, perfiles longitudinales y secciones transversales con actualizaciones dinámicas en el modelo 3D. Cumplimiento normativo automatizado.',
        span: 'md:col-span-8',
      },
      {
        icon: 'traffic',
        title: 'Simulación de Tráfico e Impacto Vial',
        desc: 'Analice flujos vehiculares, capacidad de intersecciones y tiempos de semaforización integrados en el diseño.',
        span: 'md:col-span-4',
      },
      {
        icon: 'layers',
        title: 'Generación Automática de Perfiles',
        desc: 'Creación instantánea de secciones típicas y cálculo de volúmenes de corte y relleno con alta precisión.',
        span: 'md:col-span-4',
      },
      {
        icon: 'emoji_objects',
        title: 'Integración con Señalización e Iluminación Inteligente',
        desc: 'Posicione elementos de seguridad vial, señalética y redes de iluminación con análisis de luminancia y cobertura en tiempo real.',
        span: 'md:col-span-8',
      },
    ],
  },
};
