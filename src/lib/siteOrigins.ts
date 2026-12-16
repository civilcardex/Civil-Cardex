/**
 * Orígenes del producto: un solo código, tres despliegues de Cloudflare Pages.
 * www = sitio comercial · app = aplicación · docs = documentación.
 * El destino de compilación llega por VITE_SITE_TARGET; sin variable se asume www.
 * Ej: en el build de app, originDe('app') -> 'https://app.civilcardex.com'.
 */
export type SiteTarget = 'www' | 'app' | 'docs';

const TARGETS: readonly SiteTarget[] = ['www', 'app', 'docs'];

const ORIGENES: Record<SiteTarget, string> =
  import.meta.env.DEV && import.meta.env.VITE_E2E_LOCAL === 'true'
    ? { www: 'http://localhost:5200', app: 'http://localhost:5201', docs: 'http://localhost:5202' }
    : {
        www: 'https://www.civilcardex.com',
        app: 'https://app.civilcardex.com',
        docs: 'https://docs.civilcardex.com',
      };

/** Destino de este build, leído de VITE_SITE_TARGET; un valor desconocido cae en www. Ej: 'app'. */
export const SITE_TARGET: SiteTarget = (() => {
  const valor = import.meta.env.VITE_SITE_TARGET as string | undefined;
  return valor && (TARGETS as readonly string[]).includes(valor) ? (valor as SiteTarget) : 'www';
})();

/** Origen absoluto de un destino. Ej: originDe('docs') -> 'https://docs.civilcardex.com'. */
export function originDe(target: SiteTarget): string {
  return ORIGENES[target];
}

/** Enlace absoluto entre orígenes (navegación fuera del host actual). Ej: enlaceAbsoluto('app', '/login') -> 'https://app.civilcardex.com/login'. */
export function enlaceAbsoluto(target: SiteTarget, path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${ORIGENES[target]}${p === '/' ? '' : p}`;
}

/**
 * Familia de rutas que emite este build: www conserva las históricas; app y docs emiten las nuevas.
 * Los lectores aceptan siempre ambas. Ej: en www, 'antigua'; en app, 'nueva'.
 */
export function familiaActual(): 'antigua' | 'nueva' {
  return SITE_TARGET === 'www' ? 'antigua' : 'nueva';
}

/**
 * Enlace a otra responsabilidad del producto: relativo si vive en este mismo host, absoluto
 * si cruza de subdominio (las reglas HTTP de Pages no corren en una navegación de React Router).
 * Ej: en app, enlaceEntreHosts('docs', '/flow/gas') -> 'https://docs.civilcardex.com/flow/gas'.
 * @returns La ruta relativa o la URL completa del host destino.
 */
export function enlaceEntreHosts(target: SiteTarget, path: string): string {
  return SITE_TARGET === target ? path : enlaceAbsoluto(target, path);
}

// ── Resolvedor único ruta → destino (Fase 6.1) ─────────────────────────────────
// Una sola función pura: recibe host/ruta/consulta/fragmento y devuelve el destino
// (interno|external|legacy|error) para cada fila del contrato §3 de ROUTING_MIGRATION.md.
// No lee env ni storage: la intención pre-login vive en los helpers de abajo.

/** Tipo de destino que devuelve resolverDestino. Ej: 'external' = cambio de subdominio. */
export type TipoDestino = 'interno' | 'external' | 'legacy' | 'error';

/** Destino resuelto: host destino (cuando cruza o es legacy) + ruta con query/hash ya pegados. Ej: {tipo:'legacy', host:'app', destino:'/flow/<uuid>/planos'}. */
export interface DestinoResuelto {
  tipo: TipoDestino;
  host: SiteTarget;
  destino: string;
}

/**
 * Validador único de rutas de área de trabajo (unificación auditoría ponytail Fase 1, 2026-12):
 * resolverDestino, workspaceRoutes (constructores/lectores) y RequireModule comparten estos
 * catálogos y parsers estrictos — un builder nunca debe emitir una dirección que otro rechace o
 * ignore. workspaceRoutes reexporta todo esto; RequireModule lo importa desde allí.
 * Ej: parseFlowSplat('planos') → {tab:'planos'}; parseManagerSplat('catalogos/insumos') → {seccion:'catalogos', catalogoTab:'insumos'}.
 */
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ¿Es un UUID válido? Ej: esUuid('316b6fcc-57de-4e7c-a1d2-edf0a53e5fb5') → true. */
export function esUuid(valor: string): boolean {
  return ES_UUID.test(valor);
}

/** Ids internos de las pestañas del workarea flow (no cambian al migrar la URL). Ej: 'planos'. */
export const TABS_VALIDOS: readonly string[] = [
  'info',
  'planos',
  'datos',
  'visor',
  'redes',
  'iso',
  'inf',
  'crit',
];

/** Slug de URL explícito por pestaña (familia antigua). Ej: 'planos' -> 'cargaPlanos'. */
export const TAB_SLUGS: Record<string, string> = {
  info: 'informacionGeneral',
  planos: 'cargaPlanos',
  datos: 'parametrosDiseno',
  visor: 'dibujoRedes',
  redes: 'disenoRedes',
  iso: 'isometria',
  inf: 'informes',
  crit: 'normativa',
};

/** Slug de URL explícito por pestaña (familia nueva). Ej: 'planos' -> 'planos'. */
export const TAB_SLUGS_NUEVOS: Record<string, string> = {
  info: 'general',
  planos: 'planos',
  datos: 'parametros',
  visor: 'visor',
  redes: 'redes',
  iso: 'isometrico',
  inf: 'informes',
  crit: 'normativa',
};

/** Lectura acepta ambos vocabularios: slug (de cualquier familia) → id de pestaña. Ej: 'cargaPlanos' → 'planos'. */
export const TAB_DE_SLUG: Record<string, string> = Object.fromEntries([
  ...Object.entries(TAB_SLUGS).map(([id, slug]) => [slug, id]),
  ...Object.entries(TAB_SLUGS_NUEVOS).map(([id, slug]) => [slug, id]),
]);

/** Segmento que marca el visor independiente tras /flow/ (familia nueva). Ej: /flow/dibujo. */
export const SLUG_VISOR = 'dibujo';

/** Secciones válidas del workarea CivilManager en la URL (sin cambios entre familias). */
export const CM_SECCIONES: readonly string[] = ['catalogos', 'apus', 'presupuestos'];
/** Pestañas válidas dentro de la sección 'catalogos' de CivilManager. */
export const CM_CATALOGOS: readonly string[] = [
  'configuracion',
  'colaboradores',
  'cuadrillas',
  'equipos',
  'insumos',
  'proveedores',
];

/** Intención parseada de un splat de flow. `invalido` = segmento fuera de catálogo o sobrante; `legacyId` = primer segmento sin formato UUID ni pestaña. Ej: {proyectoId, tab:'planos'}. */
export interface FlowSplat {
  proyectoId?: string;
  tab?: string;
  visor?: boolean;
  legacyId?: string;
  invalido?: string;
}

/** Intención parseada de un splat de manager. `invalido` = segmento fuera de catálogo o sobrante; `legacyId` = primer segmento sin formato UUID ni sección. Ej: {proyectoId, seccion:'catalogos', catalogoTab:'equipos'}. */
export interface ManagerSplat {
  proyectoId?: string;
  seccion?: string;
  catalogoTab?: string;
  legacyId?: string;
  invalido?: string;
}

/**
 * Parser estricto compartido del splat de flow: base, solo-pestaña, UUID, UUID+pestaña y visor.
 * Ej: parseFlowSplat('<uuid>/unknown') → {proyectoId, invalido:'unknown'} (nunca se ignora en silencio).
 */
export function parseFlowSplat(splat: string | undefined): FlowSplat {
  const segs = (splat ?? '').split('/').filter(Boolean);
  if (segs.length === 0) return {};
  // Visor independiente: dibujo (sin proyecto) o <uuid>/dibujo.
  if (segs[0] === SLUG_VISOR) {
    return segs.length === 1 ? { visor: true } : { visor: true, invalido: segs[1] };
  }
  if (esUuid(segs[0]!)) {
    const r: FlowSplat = { proyectoId: segs[0] };
    if (segs.length >= 2) {
      if (segs[1] === SLUG_VISOR) {
        r.visor = true;
        if (segs.length > 2) r.invalido = segs[2];
        return r;
      }
      const tab = TAB_DE_SLUG[segs[1]!];
      if (tab) r.tab = tab;
      else r.invalido = segs[1];
      if (segs.length > 2 && !r.invalido) r.invalido = segs[2];
    }
    return r;
  }
  const tabSolo = TAB_DE_SLUG[segs[0]!];
  if (tabSolo) {
    return segs.length === 1 ? { tab: tabSolo } : { tab: tabSolo, invalido: segs[1] };
  }
  return { legacyId: segs[0] };
}

/**
 * Parser estricto compartido del splat de manager: base, solo-sección, UUID, UUID+sección(+catálogo).
 * Ej: parseManagerSplat('<uuid>/apus/insumos') → {proyectoId, seccion:'apus', invalido:'insumos'}.
 */
export function parseManagerSplat(splat: string | undefined): ManagerSplat {
  const segs = (splat ?? '').split('/').filter(Boolean);
  if (segs.length === 0) return {};
  const resto = (r: ManagerSplat, inicio: number): ManagerSplat => {
    if (segs.length === inicio) return r;
    if (!CM_SECCIONES.includes(segs[inicio]!)) {
      r.invalido = segs[inicio];
      return r;
    }
    r.seccion = segs[inicio];
    if (segs.length === inicio + 1) return r;
    if (r.seccion === 'catalogos' && CM_CATALOGOS.includes(segs[inicio + 1]!)) {
      r.catalogoTab = segs[inicio + 1];
      if (segs.length > inicio + 2) r.invalido = segs[inicio + 2];
    } else {
      r.invalido = segs[inicio + 1];
    }
    return r;
  };
  if (esUuid(segs[0]!)) return resto({ proyectoId: segs[0] }, 1);
  if (CM_SECCIONES.includes(segs[0]!)) return resto({}, 0);
  return { legacyId: segs[0] };
}

/**
 * Validez compartida para el guard y el resolvedor: sin proyecto, sin pestaña/sección ni
 * `invalido`/`legacyId` es válido (la vista resuelve el activo; el guard nunca navega por descarte).
 * Ej: esSplatAreaTrabajoValida('manage', undefined, 'catalogos/insumos') → true.
 */
export function esSplatAreaTrabajoValida(
  modulo: 'flow' | 'manage',
  proyectoId: string | undefined,
  splat: string | undefined,
): boolean {
  if (proyectoId && !esUuid(proyectoId)) return false;
  if (proyectoId) return true;
  const r = modulo === 'flow' ? parseFlowSplat(splat) : parseManagerSplat(splat);
  return !r.legacyId && !r.invalido;
}

/** Normaliza el host (tal cual o dominio completo) a SiteTarget; desconocido → SITE_TARGET. Ej: 'app.civilcardex.com' → 'app'. */
function normalizarHost(host: string): SiteTarget {
  const h = host.trim().toLowerCase();
  if ((TARGETS as readonly string[]).includes(h)) return h as SiteTarget;
  if (h.startsWith('www.')) return 'www';
  if (h.startsWith('app.')) return 'app';
  if (h.startsWith('docs.')) return 'docs';
  if (h === 'civilcardex.com') return 'www';
  return SITE_TARGET;
}

/** Pega query+hash ya validados al destino. Ej: ('/flow/x','?a=1','#s') → '/flow/x?a=1#s'. */
function conSufijo(destino: string, query: string, hash: string): string {
  return `${destino}${query}${hash}`;
}

/**
 * Resolvedor único de la migración (Fase 6.1/6.4): una sola función para cada fila de §3.
 * Ej: resolverDestino('www', '/civilflowareatrabajo/<uuid>/cargaPlanos') → {tipo:'legacy', host:'app', destino:'/flow/<uuid>/planos'}.
 * @returns Destino interno (mismo host), external (cambio de subdominio), legacy (traducción de alias, con reemplazo) o error (nada editable).
 */
export function resolverDestino(
  host: string,
  path: string,
  query = '',
  hash = '',
): DestinoResuelto {
  const origen = normalizarHost(host);
  const ruta = path.startsWith('/') ? path : `/${path}`;
  const ses = (tipo: TipoDestino, destino: SiteTarget, d: string): DestinoResuelto => ({
    tipo,
    host: destino,
    destino: d,
  });
  // ¿Esta ruta se traduce (forma histórica → nueva)? Si sí, el tipo es 'legacy' aunque cruce de host.
  const legacy = (destino: string): DestinoResuelto =>
    ses('legacy', 'app', conSufijo(destino, query, hash));
  const cross = (destino: SiteTarget, d: string): DestinoResuelto =>
    origen === destino
      ? ses('interno', destino, conSufijo(d, query, hash))
      : ses('external', destino, conSufijo(d, query, hash));
  const error = (): DestinoResuelto => ses('error', origen, conSufijo(ruta, query, hash));

  // Auth ordinario → app (misma ruta). Excepción: /restablecer conserva el lector histórico en el origen emisor.
  if (ruta === '/login' || ruta === '/register') return cross('app', ruta);
  if (ruta === '/restablecer') return cross('app', ruta);
  // Cuenta/equipo/catálogo → app.
  if (ruta === '/perfil' || ruta === '/proyectos') return legacy('/proyectos');
  if (ruta === '/empresa') return cross('app', '/empresa');
  if (ruta === '/catalogomaestro') return legacy('/catalogo');
  if (ruta === '/catalogo') return cross('app', '/catalogo');
  // Áreas de trabajo históricas → nuevas, traduciendo pestaña/sección con el parser compartido.
  // El dibujo independiente no es una pestaña del área de trabajo.
  const dibujo = ruta.match(/^\/flow\/(?:([^/]+)\/)?dibujo$/);
  if (dibujo) return !dibujo[1] || esUuid(dibujo[1]) ? cross('app', ruta) : error();
  const flow = ruta.match(/^\/(?:civilflowareatrabajo|flow)(?:\/(.*))?$/);
  if (flow) {
    const r = parseFlowSplat(flow[1] ?? '');
    if (r.legacyId || r.invalido) return error();
    if (r.visor) return cross('app', ruta);
    const partes: string[] = [];
    if (r.proyectoId) partes.push(r.proyectoId);
    if (r.tab) partes.push(TAB_SLUGS_NUEVOS[r.tab] ?? r.tab);
    return legacy(partes.length ? `/flow/${partes.join('/')}` : '/flow');
  }
  const manager = ruta.match(/^\/(?:civilmanagerareatrabajo|manager)(?:\/(.*))?$/);
  if (manager) {
    const r = parseManagerSplat(manager[1] ?? '');
    if (r.legacyId || r.invalido) return error();
    const partes: string[] = [];
    if (r.proyectoId) partes.push(r.proyectoId);
    if (r.seccion) partes.push(r.seccion);
    if (r.catalogoTab) partes.push(r.catalogoTab);
    return legacy(partes.length ? `/manager/${partes.join('/')}` : '/manager');
  }
  // Visor independiente → /flow/:id/dibujo o /flow/dibujo (sin interpretar sufijo arbitrario como UUID).
  const visor = ruta.match(/^\/(?:dibujoRedes|visor)(?:\/(.*))?$/);
  if (visor) {
    const segs = (visor[1] ?? '').split('/').filter(Boolean);
    if (segs.length === 0) return legacy('/flow/dibujo');
    if (segs.length === 1 && esUuid(segs[0]!)) return legacy(`/flow/${segs[0]}/dibujo`);
    return error();
  }
  // Áreas anteriores sin ID → app (la vista resuelve el activo; si hay ambigüedad, selección).
  if (ruta === '/planos' || ruta === '/dashboard') return legacy('/flow');
  // Rescate local: durante la preparación vive en el origen correspondiente; tras verificar, a app.
  if (ruta === '/recuperacion-local') return cross(origen === 'www' ? 'www' : 'app', ruta);
  // Precios públicos en www; con referencia de pago se queda donde nació la orden.
  if (ruta === '/pricing') {
    const q = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
    return q.has('ref')
      ? ses('interno', origen, conSufijo(ruta, query, hash))
      : cross('www', '/pricing');
  }
  if (ruta === '/welcome') {
    const q = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
    return q.has('ref')
      ? ses('interno', origen, conSufijo(ruta, query, hash))
      : cross('app', '/welcome');
  }
  // Documentación → docs (quita el prefijo /docs histórico).
  if (ruta === '/docs') return cross('docs', '/');
  if (ruta.startsWith('/docs/')) return cross('docs', `/${ruta.slice('/docs/'.length)}`);
  // Públicas de www (inicio, productos, aprendizaje, legales): mismo host si ya es www.
  if (
    ruta === '/' ||
    ruta.startsWith('/aprender') ||
    ruta.startsWith('/aprende') ||
    ['/civilflow', '/civilstructure', '/civilterrain', '/civilmanager', '/civilroads'].includes(
      ruta,
    ) ||
    ['/terminos', '/privacidad', '/reembolsos', '/cookies'].includes(ruta)
  ) {
    return cross('www', ruta);
  }
  return error();
}

// ── Intención pre-login (Fase 6.1): sessionStorage, una sola vez ──────────────────
/** Clave de la intención de navegación en sessionStorage. Ej: 'civilflow_intencion_navegacion'. */
export const CLAVE_INTENCION = 'civilflow_intencion_navegacion';

/** ¿Es una ruta interna válida con query/fragmento sanos? Ej: '/flow/<uuid>/planos?a=1#s' → true; 'https://otro' → false. */
export function esIntencionValida(valor: string): boolean {
  if (
    !valor.startsWith('/') ||
    valor.startsWith('//') ||
    valor.includes('\\') ||
    /[\s<>"]/.test(valor)
  )
    return false;
  const [path] = valor.split('#');
  const [ruta, query] = (path ?? '').split('?');
  if (!ruta || ruta.includes('..') || ruta.includes('//')) return false;
  // La intención solo vale si el resolvedor la acepta en app (nada de login/error).
  if (ruta === '/login' || ruta === '/register' || ruta === '/restablecer') return false;
  return resolverDestino('app', ruta, query ? `?${query}` : '').tipo !== 'error';
}

/** Guarda la intención ANTES de redirigir a /login (solo rutas internas válidas en app). Ej: guardarIntencionNavegacion('/perfil'). */
export function guardarIntencionNavegacion(destino: string): void {
  try {
    if (esIntencionValida(destino)) sessionStorage.setItem(CLAVE_INTENCION, destino);
  } catch {
    // Almacenamiento bloqueado: el login cae al destino por defecto, sin romper la navegación.
  }
}

/** Lee la intención sin consumirla. Ej: leerIntencionNavegacion() → '/proyectos' o null. */
export function leerIntencionNavegacion(): string | null {
  try {
    const v = sessionStorage.getItem(CLAVE_INTENCION);
    return v && esIntencionValida(v) ? v : null;
  } catch {
    return null;
  }
}

/** Consume la intención UNA sola vez (lee + borra). Ej: consumirIntencionNavegacion() → '/proyectos' y la segunda vez null. */
export function consumirIntencionNavegacion(): string | null {
  const v = leerIntencionNavegacion();
  limpiarIntencionNavegacion();
  return v;
}

/** Borra la intención (cancelar/salir/cambio de identidad). Ej: limpiarIntencionNavegacion(). */
export function limpiarIntencionNavegacion(): void {
  try {
    sessionStorage.removeItem(CLAVE_INTENCION);
  } catch {
    // Sin almacenamiento no hay nada que limpiar.
  }
}
