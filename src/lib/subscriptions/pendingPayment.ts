/** Orden de pago viva en este navegador (la referencia que devolvió crear-checkout + qué se
 *  pidió): /pricing y /welcome la leen para seguir el estado del pago tras RECARGAR o cerrar
 *  la pestaña — sin esto, la referencia solo vivía en el URL (?ref=) y en memoria, y una
 *  recarga a mitad de verificación la perdía. La VERDAD del estado siempre la comprueba el
 *  servidor (verificar-pago valida que la orden sea del usuario que pregunta), así que basta
 *  una clave simple sin userId. Ej: abrir el checkout guarda {referencia:'REF-42', modulos:
 *  ['flow'], periodo:'anual'}; al recargar /pricing el banner «Verificando tu pago» reaparece. */
import {
  PUESTOS_TOPE_AUTOMATICO,
  type ModuloId,
  type Periodo,
  type PuestosPorModulo,
} from './catalog.ts';
import { devError } from '../../utils/devError.ts';
import { crearBorradorStore } from './draftStore.ts';

/** Clave base en localStorage (el sufijo por cuenta se añade al guardar/leer con `cuenta`).
 *  A-03 (revisión 2026-12-11): la orden local se aísla por cuenta para que dos usuarios del
 *  mismo navegador no hereden la referencia del otro. */
export const CLAVE_PAGO_PENDIENTE = 'civilflow_pago_pendiente';

/** Días que vive el registro local de la orden (7 d en ms): el ledger app_pagos es la verdad,
 *  esto solo alimenta el banner; pasado el plazo se borra solo (Mis pagos sigue mostrándola). */
export const VIDA_PAGO_MS = 7 * 24 * 60 * 60 * 1000;

/** Horas sin resolver a partir de las cuales el banner ofrece «Descartar esta orden»
 *  (24 h en ms): una orden de hace días que nadie cobró merece poder salirse de la vista. */
export const DESCARTABLE_DESDE_MS = 24 * 60 * 60 * 1000;

/** Qué se está pagando y con qué referencia seguirlo: lo mínimo para volver a consultar y
 *  para anunciar «Activo hasta …» por módulo cuando se apruebe. `modulos` puede venir vacío
 *  (referencia que llega de otro navegador, donde no hay borrador ni orden guardada). */
export interface PagoGuardado {
  referencia: string;
  modulos: ModuloId[];
  periodo: Periodo;
  /** Modalidad elegida al ABRIR el checkout ('individual' | 'empresarial'); ausente en
   *  órdenes viejas: sin ella el reintento no tiene datos confiables y no se ofrece. */
  modo?: 'individual' | 'empresarial';
  /** Puestos por módulo de la orden empresarial (ausente = individual, 1 por módulo). */
  puestos?: PuestosPorModulo;
  /** Epoch en ms del momento del guardado (expira a VIDA_PAGO_MS). */
  guardadoEn: number;
}

/** ¿Es un módulo vendible? Ej: 'flow' → true; 'structure' o '' → false. */
function esModuloValido(v: unknown): v is ModuloId {
  return v === 'flow' || v === 'manage';
}

/** ¿Es uno de los 3 periodos de venta? Ej: 'semestral' → true; 'trimestral' → false. */
function esPeriodoValido(v: unknown): v is Periodo {
  return v === 'mensual' || v === 'semestral' || v === 'anual';
}

/** Sanea los puestos guardados: claves desconocidas fuera, valores a entero
 *  1..PUESTOS_TOPE_AUTOMATICO. Un valor inválido se DESCARTA (no invalida la orden):
 *  sin puestos confiables el reintento empresarial simplemente no se ofrece. */
function sanearPuestos(v: unknown): PuestosPorModulo | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const salida: PuestosPorModulo = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (!esModuloValido(k) || typeof n !== 'number' || !Number.isFinite(n)) continue;
    const entero = Math.floor(n);
    if (entero >= 1 && entero <= PUESTOS_TOPE_AUTOMATICO) salida[k] = entero;
  }
  return Object.keys(salida).length > 0 ? salida : undefined;
}

/** Interpretación/validación del borrador (compartida por todas las cuentas). */
const interpretar = (p: Record<string, unknown>): PagoGuardado | null => {
  const referencia = typeof p.referencia === 'string' ? p.referencia.trim() : '';
  const modulos = Array.isArray(p.modulos) ? [...new Set(p.modulos.filter(esModuloValido))] : [];
  const guardadoEn =
    typeof p.guardadoEn === 'number' && Number.isFinite(p.guardadoEn) ? p.guardadoEn : NaN;
  const valido = referencia.length > 0 && referencia.length <= 100 && esPeriodoValido(p.periodo);
  if (!valido || !Number.isFinite(guardadoEn)) return null;
  // modo/puestos son campos NUEVOS: válidos se conservan, inválidos se descartan sin
  // invalidar la orden (una orden vieja sin ellos sigue legible; solo pierde reintento).
  const modo = p.modo === 'individual' || p.modo === 'empresarial' ? p.modo : undefined;
  const puestos = sanearPuestos(p.puestos);
  return {
    referencia,
    modulos,
    periodo: p.periodo as Periodo,
    ...(modo ? { modo } : {}),
    ...(puestos ? { puestos } : {}),
    guardadoEn,
  };
};

/** Clave de storage de una cuenta (base + `_<userId>`); sin cuenta, la clave base. */
function claveDe(cuenta?: string | null): string {
  return cuenta ? `${CLAVE_PAGO_PENDIENTE}_${cuenta}` : CLAVE_PAGO_PENDIENTE;
}

/** Escribe la orden COMPLETA conservando su `guardadoEn` original: el `guardar` del
 *  borrador regenera `Date.now()` y reiniciaría la antigüedad (24 h descartable y los
 *  7 días de vida) en cada migración. false si localStorage está bloqueado. */
function escribirConGuardadoEn(cuenta: string, pago: PagoGuardado): boolean {
  try {
    localStorage.setItem(claveDe(cuenta), JSON.stringify(pago));
    return true;
  } catch (e) {
    devError('guardarPagoPendiente:', e);
    return false;
  }
}

/** Almacenes por cuenta (clave base + `_<userId>`); sin cuenta se usa la clave base. */
const almacenes = new Map<string, ReturnType<typeof crearBorradorStore<PagoGuardado>>>();
function almacen(cuenta?: string | null) {
  const clave = claveDe(cuenta);
  let store = almacenes.get(clave);
  if (!store) {
    store = crearBorradorStore<PagoGuardado>({
      clave,
      vidaMs: VIDA_PAGO_MS,
      etiqueta: 'guardarPagoPendiente',
      interpretar,
    });
    almacenes.set(clave, store);
  }
  return store;
}

/** Guarda (o pisa) la orden viva de este navegador. Con `cuenta` queda aislada por usuario;
 *  devuelve false si localStorage está bloqueado (la compra sigue, solo se pierde el banner).
 *  Ej: guardarPagoPendiente({referencia:'REF-42', modulos:['flow'], periodo:'anual'}, user.id). */
export function guardarPagoPendiente(
  cuerpo: Omit<PagoGuardado, 'guardadoEn'>,
  cuenta?: string | null,
): boolean {
  return almacen(cuenta).guardar(cuerpo);
}

/** Lee la orden vigente (≤7 días) y la valida campo por campo; expirada o corrupta se borra y
 *  devuelve null. Con `cuenta` migra una vez la orden genérica previa (clave sin sufijo).
 *  Ej: leerPagoPendiente(Date.now(), user.id) → {referencia:'REF-42', modulos:['flow'], …}. */
export function leerPagoPendiente(
  ahora: number = Date.now(),
  cuenta?: string | null,
): PagoGuardado | null {
  const propio = almacen(cuenta).leer(ahora);
  if (propio || !cuenta) return propio;
  /* Migración de la clave histórica sin cuenta: se adopta una vez y se retira, para no
   * dejarla visible a otro usuario de este navegador. */
  const heredado = almacen(null).leer(ahora);
  if (!heredado) return null;
  // H-10: se migra conservando el `guardadoEn` heredado (no uno nuevo) y la clave vieja
  // SOLO se borra si la escritura por cuenta salió bien; si falla (cuota llena), se
  // devuelve lo heredado sin borrar el legado — perderlo era perder la orden entera.
  if (!escribirConGuardadoEn(cuenta, heredado)) return heredado;
  almacen(null).borrar();
  return heredado;
}

/** Borra la orden local: al RESOLVER (aprobado/revisión/anulada) o cuando el usuario la
 *  descarta desde el banner. Con `cuenta` borra solo la de esa cuenta (y la histórica).
 *  Ej: onResuelta('aprobado') → limpiarPagoPendiente(user.id). */
export function limpiarPagoPendiente(cuenta?: string | null): void {
  almacen(cuenta).borrar();
  if (cuenta) almacen(null).borrar();
}

/** ¿Ya puede el usuario descartar el banner? Solo si lleva ≥24 h sin resolver: antes vale la
 *  pena seguir consultando (el webhook puede tardar). Ej: orden de hace 25 h → true. */
export function sePuedeDescartar(
  pago: Pick<PagoGuardado, 'guardadoEn'>,
  ahora: number = Date.now(),
): boolean {
  return ahora - pago.guardadoEn >= DESCARTABLE_DESDE_MS;
}
