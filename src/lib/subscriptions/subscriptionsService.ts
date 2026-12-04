/** Suscripciones del usuario (la base de datos solo le devuelve las suyas). La app confía en la fecha de vencimiento (fecha_fin), no en promesas: si venció, se bloquea al toque. */
import { supabase } from '../supabase';
import type { ModuloId, Periodo, PuestosPorModulo } from './catalog.ts';
import { devError } from '../../utils/devError.ts';
import { leerDetalleAcceso } from './accessState.ts';

/** Fila de app_suscripciones (una compra vigente de un módulo). Ej: {modulo:'flow', periodo:'mensual', fecha_fin:'2026-11-01'} -> acceso a flow hasta esa fecha. */
export interface SuscripcionRow {
  id: number;
  modulo: ModuloId;
  periodo: string;
  estado: string;
  fecha_fin: string;
  puestos?: number;
  user_id?: string;
}

/** Evento DOM para pedir refetch tras un pago aprobado. */
export const EV_SUSCRIPCIONES = 'civilflow_suscripciones_changed';

/** Pide a todos los hooks de suscripciones que recarguen disparando `EV_SUSCRIPCIONES`. Ej: la pantalla de vuelta del pago la llama al confirmar con `verificarPago` para abrir los módulos sin recargar. */
export function dispararRefetchSuscripciones(): void {
  window.dispatchEvent(new Event(EV_SUSCRIPCIONES));
}

/** Distingue una lista vacía de un fallo de consulta. Ej: `null` permite mostrar un reintento después de perder conexión. */
export async function leerSuscripciones(): Promise<SuscripcionRow[] | null> {
  try {
    const { data, error } = await supabase
      .from('app_suscripciones')
      .select('id, modulo, periodo, estado, fecha_fin, puestos, user_id')
      .limit(100);
    if (error) {
      devError('fetchSuscripciones:', error.message);
      return null;
    }
    return (data ?? []) as SuscripcionRow[];
  } catch (e) {
    devError('fetchSuscripciones:', e);
    return null;
  }
}

/** Trae filas de suscripción cuando son información adicional. Ej: omite el detalle de fechas si la lectura falla después de mostrar el pago aprobado. */
export async function fetchSuscripciones(): Promise<SuscripcionRow[]> {
  return (await leerSuscripciones()) ?? [];
}

/** ¿La suscripción sigue al día? Debe estar marcada como activa y su fecha de fin tiene que ser futura. Ej: fecha_fin '2026-11-01' con hoy 2026-10-14 → true. */
export function estaActiva(
  s: Pick<SuscripcionRow, 'estado' | 'fecha_fin'>,
  ahora: Date = new Date(),
): boolean {
  if (s.estado !== 'activa') return false;
  return new Date(s.fecha_fin).getTime() > ahora.getTime();
}

/** Días completos que faltan para llegar a una fecha (reloj del cliente, igual que estaActiva). Sale negativo si la fecha ya pasó; 0 si falta o pasó menos de un día. Ej: fecha_fin en 3,1 días -> 3; hace 2 horas -> 0. */
export function diasHasta(fecha: string, ahora: Date = new Date()): number {
  const ms = new Date(fecha).getTime() - ahora.getTime();
  return ms >= 0 ? Math.floor(ms / 86_400_000) : Math.ceil(ms / 86_400_000);
}

/** ¿Caen dos fechas en el mismo día del calendario local? Evita decir «hoy» cuando la fecha mostrada es de mañana. */
function mismoDiaLocal(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Días para la fecha de fin más próxima entre varias suscripciones. Ej: flow vence en 20 días y manage en 3 -> 3. */
export function diasParaVencer(fechasFin: string[], ahora: Date = new Date()): number {
  return Math.min(...fechasFin.map((f) => diasHasta(f, ahora)));
}

// Zona de referencia del NEGOCIO para vencimientos (la misma de los correos de suscripción).
// fecha_fin es un instante con hora arbitraria (now + periodo), así que el día que se muestra
// depende de la zona: fijarla en Bogotá da el mismo número para todos los usuarios.
const FORMATO_VENCIMIENTO = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota' });

/** Fecha de VENCIMIENTO de una suscripción lista para pintar, en hora de Bogotá y con etiqueta
 *  explícita — quien está en otro país no debe leerla como su hora local (H-08). Solo para
 *  vencimientos: las fechas civiles (creación, informes) se quedan en la zona del visitante.
 *  Ej: '2026-03-01T02:30:00Z' -> '28/2/2026 (hora de Bogotá)' — 21:30 del 28 en Bogotá. */
export function fechaVencimiento(fechaFin: string): string {
  return `${FORMATO_VENCIMIENTO.format(new Date(fechaFin))} (hora de Bogotá)`;
}

/** Cómo decirle al usuario cuánto le queda a UNA suscripción: texto listo para pintar y un tono (ok / ambar si vence en 7 días o menos / rojo si ya venció o está cancelada). Ej: fecha_fin dentro de 3 días -> 'Vence en 3 días · 18/12/2026 (hora de Bogotá)', tono ambar. */
export function vigenciaDe(
  s: Pick<SuscripcionRow, 'estado' | 'fecha_fin'>,
  ahora: Date = new Date(),
): { texto: string; tono: 'ok' | 'ambar' | 'rojo' } {
  const fin = new Date(s.fecha_fin);
  const cuando = fechaVencimiento(s.fecha_fin);
  const ms = fin.getTime() - ahora.getTime();
  const horas = Math.abs(ms) / 3_600_000;
  const dias = Math.floor(horas / 24);
  const plural = (n: number) => (n === 1 ? '' : 's');
  const hoy = mismoDiaLocal(fin, ahora);
  // Al vencer, la fila sigue con estado 'activa' (nadie la cambia): la fecha manda.
  if (ms <= 0) {
    const texto =
      horas < 24
        ? hoy
          ? `Venció hoy · ${cuando}`
          : `Venció hace menos de 24 horas · ${cuando}`
        : `Venció hace ${dias} día${plural(dias)} · ${cuando}`;
    return { tono: 'rojo', texto };
  }
  if (s.estado !== 'activa') return { tono: 'rojo', texto: `Cancelada · ${cuando}` };
  if (horas < 24) {
    return {
      tono: 'ambar',
      texto: hoy ? `Vence hoy · ${cuando}` : `Vence en menos de 24 horas · ${cuando}`,
    };
  }
  return {
    tono: dias <= 7 ? 'ambar' : 'ok',
    texto: `Vence en ${dias} día${plural(dias)} · ${cuando}`,
  };
}

/** Consulta vía RPC (llamada a procedimiento remoto de Supabase) `mis_accesos` los módulos propios y por asiento empresarial; devuelve `null` ante fallo de red o RPC ausente. */
async function consultarModulosConAcceso(): Promise<ModuloId[] | null> {
  try {
    const { data, error } = await supabase.rpc('mis_accesos');
    if (error || !Array.isArray(data)) return null;
    return data.filter((m: unknown): m is ModuloId => typeof m === 'string');
  } catch {
    return null;
  }
}

/**
 * Trae los módulos con acceso vigente (suscripciones propias más asientos de equipo) vía RPC (llamada a procedimiento remoto de Supabase) `mis_accesos`.
 * Ante fallo de lectura devuelve `[]` sin lanzar. Ej: `await fetchModulosConAcceso()` → `['flow', 'manage']`.
 */
export async function fetchModulosConAcceso(): Promise<ModuloId[]> {
  return (await consultarModulosConAcceso()) ?? [];
}

/**
 * Consulta el acceso efectivo del usuario al módulo, propio o por un asiento dentro del cupo.
 * Devuelve `null` si falla la consulta para que el consumidor distinga fallo de red de `false` (sin acceso). Ej: `await verificarAccesoModulo('manage')` → `true | false | null`.
 */
export async function verificarAccesoModulo(modulo: ModuloId): Promise<boolean | null> {
  return (await leerDetalleAcceso({ modulo }))?.modulos[modulo]?.acceso ?? null;
}

/** Lista rápida de módulos con suscripción al día (sin repetidos). */
export function modulosActivos(rows: SuscripcionRow[], ahora: Date = new Date()): Set<ModuloId> {
  const activos = new Set<ModuloId>();
  for (const r of rows) {
    if (estaActiva(r, ahora)) activos.add(r.modulo);
  }
  return activos;
}

/** Detecta que la pasarela de pagos no está desplegada (error 404): la app lo usa para avisar "pagos aún no disponibles" en vez de mostrar un error crudo. */
export function edgePagoNoDesplegada(err: unknown): boolean {
  const e = err as { message?: string; status?: number; context?: { status?: number } } | null;
  const status = e?.status ?? e?.context?.status;
  return /not found|404/i.test(e?.message ?? '') || status === 404;
}

// Caché del flag con TTL: un valor cacheado PARA SIEMPRE escondía un cambio del
// interruptor (encender/apagar suscripciones_activas) hasta recargar la página.
let promiseHabilitadas: Promise<boolean> | null = null;
let habilitadasDesde = 0;
const HABILITADAS_TTL_MS = 5 * 60 * 1000;

/** Interruptor maestro guardado en la BD (función suscripciones_habilitadas): mientras esté en off, la app funciona como siempre y nadie se bloquea. Si la lectura falla devuelve false SIN guardarlo (se reintenta). */
export function suscripcionesHabilitadas(): Promise<boolean> {
  // El TTL es del RESULTADO, no de la promesa: un error no se cachea (lo maneja el body).
  if (promiseHabilitadas && Date.now() - habilitadasDesde < HABILITADAS_TTL_MS)
    return promiseHabilitadas;
  habilitadasDesde = Date.now();
  promiseHabilitadas = (async () => {
    try {
      const { data, error } = await supabase.rpc('suscripciones_habilitadas');
      if (error) {
        devError('suscripciones_habilitadas:', error.message);
        promiseHabilitadas = null; // fallo transitorio: reintentable en el próximo fetch
        return false;
      }
      return data === true;
    } catch (e) {
      devError('suscripciones_habilitadas:', e);
      promiseHabilitadas = null; // fallo transitorio: reintentable en el próximo fetch
      return false;
    }
  })();
  return promiseHabilitadas;
}

// ─── Empresa: puestos de una suscripción (miembros del equipo) ───

/** Miembros del equipo de una suscripción empresarial (RPC mis_miembros; RPC = función de la BD que se invoca por nombre). Ej: fetchMiembros(12) -> [{user_id, email, puede_editar, asignado_en}] o {error} con el código del server. */
export async function fetchMiembros(suscripcionId: number) {
  return await supabase.rpc('mis_miembros', { p_suscripcion_id: suscripcionId });
}

/** Asigna un puesto (asiento de un plan empresarial) a un correo con cuenta registrada (RPC asignar_puesto). Ej: asignarPuesto(12, 'ana@x.com'). El error.message es un código ('usuario_no_encontrado', 'sin_puestos_disponibles', ...) que la UI traduce. */
export async function asignarPuesto(suscripcionId: number, email: string) {
  return await supabase.rpc('asignar_puesto', {
    p_suscripcion_id: suscripcionId,
    p_email: email,
  });
}

/** Quita a un miembro del equipo de una suscripción empresarial (RPC quitar_puesto). Ej: quitarPuesto(12, 'uuid-del-miembro'). */
export async function quitarPuesto(suscripcionId: number, userId: string) {
  return await supabase.rpc('quitar_puesto', {
    p_suscripcion_id: suscripcionId,
    p_user_id: userId,
  });
}

/** Cambia si un miembro puede editar los proyectos de la empresa (RPC cambiar_permiso_miembro). Ej: cambiarPermisoMiembro(12, 'uuid', false) -> el miembro queda en solo lectura. */
export async function cambiarPermisoMiembro(
  suscripcionId: number,
  userId: string,
  puedeEditar: boolean,
) {
  return await supabase.rpc('cambiar_permiso_miembro', {
    p_suscripcion_id: suscripcionId,
    p_user_id: userId,
    p_puede_editar: puedeEditar,
  });
}

// ─── Pago: edge functions de Paddle ───

/** Timeout de los invokes de pago (20 s): un edge colgado no puede dejar la UI eterna en
 *  «verificando». El race devuelve `{ data: null, error: { message: 'timeout-pago' } }`:
 *  `edgePagoNoDesplegada` NO matchea ese mensaje, así que la página lo trata como «webhook
 *  aún en vuelo» y el polling de 15 s sigue intentando. */
const EDGE_TIMEOUT_MS = 20000;

async function edgeConTimeout<T>(
  invocar: () => Promise<{ data: T | null; error: { message: string } | null }>,
): Promise<{ data: T | null; error: { message: string } | null }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ data: null; error: { message: string } | null }>((resolve) => {
    timer = setTimeout(
      () => resolve({ data: null, error: { message: 'timeout-pago' } }),
      EDGE_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([invocar(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Consulta el estado de un pago al volver del checkout vía edge function `verificar-pago` (solo lectura de la fila propia, nunca activa).
 * Aplica timeout de 20 s (`error.message === 'timeout-pago'`) para que el consumidor siga sondeando en vez de mostrar pasarela caída.
 * `estado` distingue pendiente/aprobado/revision/anulada; SIN `estado` (o con error) el lector debe mostrar fallo de consulta, no «verificando».
 * Ej: `verificarPago('REF-123')` → `{ data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' }, error: null }`.
 */
export async function verificarPago(referencia: string) {
  return edgeConTimeout(() =>
    supabase.functions.invoke<{
      aprobado?: boolean;
      estado?: string;
      entorno?: string | null;
    }>('verificar-pago', {
      body: { referencia },
    }),
  );
}

/**
 * Solicita a la edge function `crear-checkout` una transacción de Paddle con precios calculados en servidor desde `app_precios` (timeout 20 s → `'timeout-pago'`).
 * `importeEsperadoCentavos` es lo que el cliente MOSTRÓ en /pricing: si difiere del total REAL,
 * la edge responde 409 `{error:'precio_cambiado', totalCentavos, moneda, desglose}` sin crear
 * transacción (FunctionsHttpError con `context.json()`). `modo` y `tipoCompra` (opcionales)
 * acompañan la clasificación del server: la edge valida ambos contra las suscripciones reales.
 * Ej: `crearCheckout(['flow'], 'anual', { flow: 3 }, 25500, 'empresarial', 'ampliacion')` → `{ data: { transactionId, referencia, totalCentavos, tipoCompra }, error: null }`.
 */
export async function crearCheckout(
  modulos: ModuloId[],
  periodo: Periodo,
  puestos?: PuestosPorModulo,
  importeEsperadoCentavos?: number,
  modo?: 'individual' | 'empresarial',
  tipoCompra?: 'compra' | 'renovacion' | 'ampliacion' | 'cambio_plan',
  ampliacionesEsperadas?: { modulo: ModuloId; cupo: number; fin: string }[],
) {
  return edgeConTimeout(() =>
    supabase.functions.invoke<{
      transactionId: string;
      referencia: string;
      totalCentavos?: number;
      moneda?: string;
      tipoCompra?: string;
    }>('crear-checkout', {
      body: {
        modulos,
        periodo,
        puestosPorModulo: puestos ?? {},
        ...(typeof importeEsperadoCentavos === 'number' ? { importeEsperadoCentavos } : {}),
        ...(modo ? { modo } : {}),
        ...(tipoCompra ? { tipoCompra } : {}),
        ...(ampliacionesEsperadas?.length ? { ampliacionesEsperadas } : {}),
      },
    }),
  );
}

/**
 * Pide a la edge function `paddle-portal` una URL temporal del portal de facturación del usuario autenticado (timeout 20 s → `'timeout-pago'`).
 * Ej: `await abrirPortalFacturacion()` → `{ data: { url: 'https://...' }, error: null }`.
 */
export function abrirPortalFacturacion() {
  return edgeConTimeout(() =>
    supabase.functions.invoke<{ url: string }>('paddle-portal', { method: 'POST' }),
  );
}

// ─── Órdenes: «Mis pagos» del perfil ───

/** Fila de app_pagos (una orden de compra, cobrada o no) lista para pintar en el perfil.
 *  Ej: {referencia:'REF-42', modulos:['flow'], estado:'aprobado', monto_centavos:25500}. */
export interface PagoRow {
  referencia: string;
  modulos: string[];
  periodo: string;
  monto_centavos: number;
  moneda: string;
  estado: string;
  created_at: string;
  aprobado_at: string | null;
}

/**
 * Trae las ÓRDENES del usuario (RLS: solo las suyas) más recientes primero, tope 20.
 * Ante fallo de lectura devuelve [] sin lanzar (la sección muestra su vacío, no un error crudo).
 * Ej: `fetchPagos(user.id)` → [{referencia:'REF-42', estado:'pendiente', …}].
 */
export async function fetchPagos(userId: string): Promise<PagoRow[]> {
  try {
    const { data, error } = await supabase
      .from('app_pagos')
      .select(
        'referencia, modulos, periodo, monto_centavos, moneda, estado, created_at, aprobado_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) {
      devError('fetchPagos:', error.message);
      return [];
    }
    // Cast por el debt de database.types (modulos text[] llega tipado como string).
    return (data ?? []) as unknown as PagoRow[];
  } catch (e) {
    devError('fetchPagos:', e);
    return [];
  }
}
