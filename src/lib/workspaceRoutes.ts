/**
 * Rutas del área de trabajo (proyecto + pestaña/sección) para ambos módulos.
 * Funciones puras: sin componentes ni motores. Familia 'antigua' = direcciones vigentes; 'nueva' = destino de la migración a subdominios. Ej: rutaFlow(uuid, 'planos') -> '/civilflowareatrabajo/<uuid>/cargaPlanos'.
 * Catálogos, parsers y validador viven en siteOrigins.ts (unificación auditoría ponytail Fase 1,
 * 2026-12): este módulo los reexporta y añade los constructores, para que el builder, el resolvedor
 * y el guard compartan una sola verdad. Ej: parseManagerSplat('catalogos/insumos') -> {seccion:'catalogos', catalogoTab:'insumos'}.
 */
import {
  CM_CATALOGOS as CM_CATALOGOS_COMPARTIDOS,
  CM_SECCIONES as CM_SECCIONES_COMPARTIDAS,
  TABS_VALIDOS,
  TAB_SLUGS,
  TAB_SLUGS_NUEVOS,
  esUuid,
  familiaActual,
  parseFlowSplat as parseFlowSplatCompartido,
  parseManagerSplat as parseManagerSplatCompartido,
} from './siteOrigins.ts';

export type FamiliaRutas = 'antigua' | 'nueva';

export const CM_SECCIONES: readonly string[] = CM_SECCIONES_COMPARTIDAS;
export const CM_CATALOGOS: readonly string[] = CM_CATALOGOS_COMPARTIDOS;
export { TAB_SLUGS, TAB_SLUGS_NUEVOS };
export { esSplatAreaTrabajoValida, esUuid } from './siteOrigins.ts';

const BASE_FLOW: Record<FamiliaRutas, string> = {
  antigua: '/civilflowareatrabajo',
  nueva: '/flow',
};
const BASE_MANAGER: Record<FamiliaRutas, string> = {
  antigua: '/civilmanagerareatrabajo',
  nueva: '/manager',
};

/**
 * Construye la ruta del workarea flow preservando proyecto + pestaña. Ej: rutaFlow(uuid, 'planos', 'nueva') -> '/flow/<uuid>/planos'.
 * @returns La ruta de la familia indicada (antigua por defecto: no se emitió nada nuevo).
 */
export function rutaFlow(
  proyectoId: string | undefined,
  tab: string | undefined | null,
  familia: FamiliaRutas = familiaActual(),
): string {
  const partes: string[] = [];
  if (proyectoId) partes.push(proyectoId);
  if (tab && TABS_VALIDOS.includes(tab))
    partes.push((familia === 'nueva' ? TAB_SLUGS_NUEVOS : TAB_SLUGS)[tab] ?? tab);
  const base = BASE_FLOW[familia];
  return `${base}${partes.length ? '/' + partes.join('/') : ''}`;
}

/**
 * Parsea el splat del workarea flow: uuid -> proyecto; id no-uuid -> enlace legacy; slug válido -> tab. Ej: '<uuid>/planos' -> { proyectoId, tab: 'planos' }.
 * @returns La intención de la ruta (proyecto, pestaña y/o identificador antiguo).
 */
export function parseFlowSplat(splat: string | undefined): {
  proyectoId?: string;
  tab?: string;
  visor?: boolean;
  legacyId?: string;
  invalido?: string;
} {
  return parseFlowSplatCompartido(splat);
}

/**
 * Extrae el sufijo tras la base de flow del pathname completo, una sola vez. Ej: '/flow/<uuid>/general' -> '<uuid>/general'.
 * @returns El sufijo sin barra inicial; cadena vacía en la base; null si no es ruta de flow.
 */
export function extraerSufijoFlow(pathname: string): string | null {
  for (const base of [BASE_FLOW.antigua, BASE_FLOW.nueva]) {
    if (pathname === base) return '';
    if (pathname.startsWith(`${base}/`)) return pathname.slice(base.length + 1);
  }
  return null;
}

/**
 * Parsea el pathname completo de flow (lectura distinta de la del sufijo de React Router). Ej: '/civilflowareatrabajo/<uuid>/cargaPlanos' -> { proyectoId, tab: 'planos' }.
 * @returns La intención de la ruta; sin prefijo reconocido viene vacío (nunca un proyecto por descarte).
 */
export function parseFlowPath(pathname: string): {
  proyectoId?: string;
  tab?: string;
  visor?: boolean;
  legacyId?: string;
  invalido?: string;
} {
  const sufijo = extraerSufijoFlow(pathname);
  return sufijo === null ? {} : parseFlowSplat(sufijo);
}

/**
 * Parsea el splat de CivilManager: uuid -> proyecto; luego sección/sub válidas. Ej: '<uuid>/catalogos/equipos' -> { proyectoId, seccion: 'catalogos', catalogoTab: 'equipos' }.
 * @returns La intención de la ruta (proyecto, sección, catálogo, identificador antiguo o segmento inválido).
 */
export function parseManagerSplat(splat: string | undefined): {
  proyectoId?: string;
  seccion?: string;
  catalogoTab?: string;
  legacyId?: string;
  invalido?: string;
} {
  return parseManagerSplatCompartido(splat);
}

/**
 * Extrae el sufijo tras la base de manager del pathname completo, una sola vez. Ej: '/manager/<uuid>/apus' -> '<uuid>/apus'.
 * @returns El sufijo sin barra inicial; cadena vacía en la base; null si no es ruta de manager.
 */
export function extraerSufijoManager(pathname: string): string | null {
  for (const base of [BASE_MANAGER.antigua, BASE_MANAGER.nueva]) {
    if (pathname === base) return '';
    if (pathname.startsWith(`${base}/`)) return pathname.slice(base.length + 1);
  }
  return null;
}

/**
 * Parsea el pathname completo de manager. Ej: '/manager/<uuid>' -> { proyectoId }.
 * @returns La intención de la ruta; sin prefijo reconocido viene vacío.
 */
export function parseManagerPath(pathname: string): {
  proyectoId?: string;
  seccion?: string;
  catalogoTab?: string;
  legacyId?: string;
  invalido?: string;
} {
  const sufijo = extraerSufijoManager(pathname);
  return sufijo === null ? {} : parseManagerSplat(sufijo);
}

/**
 * Ruta de CivilManager preservando proyecto + sección + catálogo. Ej: rutaManager(uuid, 'catalogos', 'equipos', 'nueva') -> '/manager/<uuid>/catalogos/equipos'.
 * @returns La ruta de la familia indicada (antigua por defecto).
 */
export function rutaManager(
  proyectoId: string | undefined,
  seccion: string | undefined,
  catalogoTab?: string | undefined,
  familia: FamiliaRutas = familiaActual(),
): string {
  const partes: string[] = [];
  if (proyectoId) partes.push(proyectoId);
  if (seccion && CM_SECCIONES.includes(seccion)) {
    partes.push(seccion);
    if (seccion === 'catalogos' && catalogoTab && CM_CATALOGOS.includes(catalogoTab))
      partes.push(catalogoTab);
  }
  const base = BASE_MANAGER[familia];
  return `${base}${partes.length ? '/' + partes.join('/') : ''}`;
}

/**
 * Ruta del visor independiente (pantalla completa). Ej: rutaVisor(uuid, 'nueva') -> '/flow/<uuid>/dibujo'.
 * @returns La ruta del visor de la familia indicada.
 */
export function rutaVisor(proyectoId?: string, familia: FamiliaRutas = familiaActual()): string {
  if (familia === 'nueva') return proyectoId ? `/flow/${proyectoId}/dibujo` : '/flow/dibujo';
  return proyectoId ? `/dibujoRedes/${proyectoId}` : '/dibujoRedes';
}

/**
 * Ruta del perfil (lista de proyectos). Ej: rutaPerfil('nueva') -> '/proyectos'.
 * @returns La ruta del perfil de la familia indicada.
 */
export function rutaPerfil(familia: FamiliaRutas = familiaActual()): string {
  return familia === 'nueva' ? '/proyectos' : '/perfil';
}

/**
 * Ruta de empresa (gestión de equipo). El camino no cambia; solo cambiará el origen. Ej: rutaEmpresa('nueva') -> '/empresa'.
 * @returns La ruta de empresa de la familia indicada.
 */
export function rutaEmpresa(_familia: FamiliaRutas = familiaActual()): string {
  // El camino no cambia entre familias: /empresa es el mismo; solo cambiará el origen.
  return '/empresa';
}

/**
 * Ruta del catálogo maestro (vuelta a parámetros de diseño). Ej: rutaCatalogo('nueva') -> '/catalogo'.
 * @returns La ruta del catálogo de la familia indicada.
 */
export function rutaCatalogo(familia: FamiliaRutas = familiaActual()): string {
  return familia === 'nueva' ? '/catalogo' : '/catalogomaestro';
}

/**
 * Normaliza una ruta de área de trabajo a su forma canónica dentro de la misma familia. Ej: '/flow/<uuid>' -> '/flow/<uuid>' tal cual.
 * @returns La ruta canónica; un identificador antiguo o desconocido se devuelve sin tocar (nunca se inventa un destino editable).
 */
export function normalizarRutaAreaTrabajo(pathname: string): string {
  const sufijoFlow = extraerSufijoFlow(pathname);
  if (sufijoFlow !== null) {
    const familia: FamiliaRutas =
      pathname.startsWith(`${BASE_FLOW.nueva}/`) || pathname === BASE_FLOW.nueva
        ? 'nueva'
        : 'antigua';
    const { proyectoId, tab, legacyId, invalido, visor } = parseFlowSplat(sufijoFlow);
    if (legacyId || invalido || visor) return pathname;
    return rutaFlow(proyectoId, tab ?? null, familia);
  }
  const sufijoManager = extraerSufijoManager(pathname);
  if (sufijoManager !== null) {
    const familia: FamiliaRutas =
      pathname.startsWith(`${BASE_MANAGER.nueva}/`) || pathname === BASE_MANAGER.nueva
        ? 'nueva'
        : 'antigua';
    const { proyectoId, seccion, catalogoTab, legacyId, invalido } =
      parseManagerSplat(sufijoManager);
    if (legacyId || invalido) return pathname;
    return rutaManager(proyectoId, seccion, catalogoTab, familia);
  }
  return pathname;
}

/**
 * Proyecto a verificar por el guard de suscripción desde la ruta (sin leer almacenamiento). Ej: ('flow', undefined, '<uuid>/planos') -> '<uuid>'.
 * @returns El UUID de ruta si es válido; null si hay identificador inválido (enlace antiguo); undefined si no hay proyecto.
 */
export function proyectoDesdeRuta(
  modulo: 'flow' | 'manage',
  proyectoId?: string,
  splat?: string,
): string | undefined | null {
  if (proyectoId) return esUuid(proyectoId) ? proyectoId : undefined;
  if (splat) {
    const ruta = modulo === 'flow' ? parseFlowSplat(splat) : parseManagerSplat(splat);
    // null = identificador presente pero inválido: distinto de "sin proyecto" (undefined).
    if (ruta.legacyId || ruta.invalido) return null;
    return ruta.proyectoId;
  }
  return undefined;
}
