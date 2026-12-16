/** Inventario de claves locales por origen (Fase 2D de ROUTING_MIGRATION.md).
 *  Lista estática de las claves que YA usa la app en localStorage, sessionStorage
 *  e IDB (IndexedDB, base de datos local del navegador), sin leer ni escribir
 *  ningún almacenamiento: solo clasifica nombres. Sirve para decidir qué se
 *  pierde al cambiar de origen y qué hay que exportar antes del corte.
 *  Ej: `clasificarClavesPorOrigen('https://www.civilcardex.com')` lista cada
 *  clave con su origen y su clasificación.
 *  La vista que lo muestra vive en /recuperacion-local (LocalRecoveryPage). */

export type AreaAlmacen = 'localStorage' | 'sessionStorage' | 'indexedDB';

export type ClasificacionClave = 'recuperable-servidor' | 'solo-local' | 'pendiente' | 'excluido';

export interface ClavePorOrigen {
  /** Origen normalizado del que saldría la clave (p. ej. 'https://www.civilcardex.com'). */
  origen: string;
  /** Nombre real de la clave (`*` = sufijo variable como `<planoId>` o `_<userId>`). */
  clave: string;
  area: AreaAlmacen;
  clasificacion: ClasificacionClave;
  /** Por qué importa al cambiar de origen (p. ej. 'puntero activo de Manager'). */
  detalle: string;
}

/** Normaliza un origen (esquema + host en minúsculas, sin barra final). Ej: 'https://WWW.civilcardex.com/' → 'https://www.civilcardex.com'. */
export function normalizarOrigen(origen: string): string | null {
  const limpio = origen.trim().toLowerCase().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+$/.test(limpio) ? limpio : null;
}

/** Claves conocidas del repo (nombres verificados en storage-keys.ts, session.ts,
 *  pendingOrder/pendingPayment, idb.ts, CookieBanner y useTour). Nunca valores. */
const CONOCIDAS: ReadonlyArray<Omit<ClavePorOrigen, 'origen'>> = [
  // localStorage — libros del dibujo (CivilFlow): espejo local, la verdad vive en el servidor.
  {
    clave: 'civilflow_trazos_*',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Dibujo por plano; si no se terminó de guardar, el rescate cubre el resto.',
  },
  {
    clave: 'civilflow_aps_v5',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Catálogo de aparatos del usuario (APS).',
  },
  {
    clave: 'civilflow_plans_meta',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Metadatos de los planos del proyecto.',
  },
  {
    clave: 'civilflow_gas_accesorios',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Accesorios de gas por tramo.',
  },
  {
    clave: 'civilflow_aparatos_by_tramo_v2',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Libro de aparatos por tramo.',
  },
  {
    clave: 'civilflow_aparatos_heredados_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Herencia de aparatos entre pisos.',
  },
  {
    clave: 'civilflow_aparatos_heredados_trib_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Plegados de tributarios de la propagación.',
  },
  {
    clave: 'civilflow_aparatos_residuo_bak_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Respaldo de conteos limpiados (recuperación manual).',
  },
  {
    clave: 'civilflow_aparatos_propio_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Foto de lo propio de cada bajante espejo.',
  },
  {
    clave: 'civilflow_bajadas_receptoras_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Marcadores de bajadas receptoras.',
  },
  {
    clave: 'civilflow_gas_datos_generales',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Datos generales del diseño de gas.',
  },
  {
    clave: 'civilflow_tramo_hidro_data_v3',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Ficha hidráulica por tramo.',
  },
  {
    clave: 'civilflow_dibujo_hidro_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Espejo de aparatos para redes hidráulicas (af/ac).',
  },
  {
    clave: 'civilflow_dibujo_sanitario_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Espejo de aparatos para redes sanitarias (san/ll/vent).',
  },
  {
    clave: 'civilflow_plan_crop_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Recorte vigente de la lámina en el visor.',
  },
  {
    clave: 'civilflow_active_nets',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Redes activas del proyecto.',
  },
  {
    clave: 'civilflow_pdf_hidden_nets',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Redes ocultadas en el visor.',
  },
  {
    clave: 'civilflow_pdf_locked_nets',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Redes bloqueadas en el visor.',
  },
  {
    clave: 'civilflow_chequeos_presion_v1',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Chequeos de presión persistidos (derivados, se recalculan).',
  },
  {
    clave: 'civilflow_ll_overrides_mirror_*',
    area: 'localStorage',
    clasificacion: 'recuperable-servidor',
    detalle: 'Espejo local de overrides de lluvias por proyecto.',
  },
  {
    clave: 'civilflow_rci_estado_vivo',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle:
      'Espejo en memoria del estado vivo de RCI (red contra incendio), fresco sin esperar la BD.',
  },
  // localStorage — puntero activo, borradores y pendientes.
  {
    clave: 'civilflow_active_proyecto_id',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Puntero activo del último proyecto abierto de Flow.',
  },
  {
    clave: 'cm_proyecto_activo_id',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Puntero activo del proyecto abierto de Manager.',
  },
  {
    clave: 'cm_proyecto_activo_nombre',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Nombre visible del proyecto activo de Manager.',
  },
  {
    clave: 'civilflow_plano_borrador_rescate_*',
    area: 'localStorage',
    clasificacion: 'pendiente',
    detalle: 'Borrador de rescate por plano y cuenta: trabajo aún no sincronizado.',
  },
  {
    clave: 'civilflow_pedido_pendiente',
    area: 'localStorage',
    clasificacion: 'pendiente',
    detalle: 'Borrador de compra de /pricing (24 h); se termina en el origen donde se inició.',
  },
  {
    clave: 'civilflow_pago_pendiente',
    area: 'localStorage',
    clasificacion: 'pendiente',
    detalle: 'Orden de pago viva; también con sufijo _<userId> por cuenta.',
  },
  // localStorage — preferencias del dispositivo.
  {
    clave: 'civilflow_no_recordar',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Preferencia «no recordar sesión» del login.',
  },
  {
    clave: 'civilflow_net_*',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Color elegido por red (preferencia del dispositivo).',
  },
  {
    clave: 'civilflow_visor_activePlanId',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Último plano abierto en el visor.',
  },
  {
    clave: 'civilflow_visor_activeIndex',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Índice del último plano abierto en el visor.',
  },
  {
    clave: 'civilflow_iso_collapsed',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Redes colapsadas en la vista isométrica.',
  },
  {
    clave: 'cardex_cookie_consent',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Consentimiento de cookies (fuera del prefijo civilflow_ para no reaparecer).',
  },
  {
    clave: 'cardex_tour_*',
    area: 'localStorage',
    clasificacion: 'solo-local',
    detalle: 'Marca de tour de ayuda ya visto por pantalla.',
  },
  // Credenciales: existen pero NUNCA se exportan ni se leen.
  {
    clave: 'sb-*-auth-token',
    area: 'localStorage',
    clasificacion: 'excluido',
    detalle:
      'Token de sesión del SDK (Software Development Kit, kit de Supabase); no es dato del usuario.',
  },
  // sessionStorage — intención transitoria de vista (no sobrevive como dato).
  {
    clave: 'openTab',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Pestaña a abrir al volver a una pantalla (se consume y se borra).',
  },
  {
    clave: 'civilflow_ui_tab',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Pestaña vista del área de trabajo.',
  },
  {
    clave: 'civilflow_ui_red',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Red vista del área de trabajo.',
  },
  {
    clave: 'civilflow_ui_pages',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Páginas vistas del área de trabajo.',
  },
  {
    clave: 'cf_nav_interna',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Marca de navegación interna (15 s).',
  },
  {
    clave: 'ayuda:abiertos:*',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Secciones abiertas del panel de ayuda.',
  },
  {
    clave: 'civilflow_visor_tipoTramo',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Tipo de tramo elegido para dibujar en el visor.',
  },
  {
    clave: 'civilflow_visor_snapOn',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Imán a rejilla encendido en el visor.',
  },
  {
    clave: 'civilflow_visor_gridOn',
    area: 'sessionStorage',
    clasificacion: 'solo-local',
    detalle: 'Cuadrícula visible en el visor.',
  },
  // IndexedDB (solo inventario en esta fase: no se lee ni se exporta).
  {
    clave: 'civilflow_plans/pdfs',
    area: 'indexedDB',
    clasificacion: 'solo-local',
    detalle: 'PDF de los planos, guardado solo en este navegador.',
  },
  {
    clave: 'CivilManagerDB/state',
    area: 'indexedDB',
    clasificacion: 'pendiente',
    detalle: 'Borrador de Manager por cuenta+proyecto, pendiente de confirmación en el servidor.',
  },
  {
    clave: 'CivilManagerDB/state (clave legado)',
    area: 'indexedDB',
    clasificacion: 'solo-local',
    detalle: 'Respaldo viejo sin alcance por proyecto (solo dispara aviso de rescate).',
  },
];

/** Avisos de claves que este navegador NO puede transferir (PDFs solo-locales, pendientes por
 *  terminar en el origen donde se iniciaron y sessionStorage efímero). La vista los muestra
 *  junto al inventario para que nadie espere un rescate total. */
export const AVISOS_NO_TRANSFERIBLES: ReadonlyArray<string> = [
  'civilflow_plans/pdfs (PDF de planos): vive solo en este navegador; bájalo aparte si lo necesitas.',
  'Pendientes (civilflow_pedido_pendiente, civilflow_pago_pendiente, borradores de rescate): se terminan en el origen donde se iniciaron; no se exportan.',
  'sessionStorage (openTab, pestañas y visor transitorio): efímero de la sesión; no se transfiere.',
  'Respaldo legado CivilManagerDB sin alcance por proyecto: solo dispara aviso de rescate manual.',
];

/** Devuelve el inventario de claves conocidas para un origen dado (lista nueva,
 *  sin tocar almacenamiento). Origen inválido → lista vacía.
 *  Ej: `clasificarClavesPorOrigen('https://www.civilcardex.com')[0].origen` → 'https://www.civilcardex.com'. */
export function clasificarClavesPorOrigen(origen: string): ClavePorOrigen[] {
  const normalizado = normalizarOrigen(origen);
  if (!normalizado) return [];
  return CONOCIDAS.map((c) => ({ ...c, origen: normalizado }));
}
