/** Orden de pago viva en este navegador (la referencia que devolvió crear-checkout + qué se
 *  pidió): /pricing y /welcome la leen para seguir el estado del pago tras RECARGAR o cerrar
 *  la pestaña — sin esto, la referencia solo vivía en el URL (?ref=) y en memoria, y una
 *  recarga a mitad de verificación la perdía. La VERDAD del estado siempre la comprueba el
 *  servidor (verificar-pago valida que la orden sea del usuario que pregunta), así que basta
 *  una clave simple sin userId. Ej: abrir el checkout guarda {referencia:'REF-42', modulos:
 *  ['flow'], periodo:'anual'}; al recargar /pricing el banner «Verificando tu pago» reaparece. */
import { type ModuloId, type Periodo } from './catalog.ts';
import { crearBorradorStore } from './draftStore.ts';

/** Clave en localStorage (mismo prefijo civilflow_ del resto del estado de app). */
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

const borrador = crearBorradorStore<PagoGuardado>({
  clave: CLAVE_PAGO_PENDIENTE,
  vidaMs: VIDA_PAGO_MS,
  etiqueta: 'guardarPagoPendiente',
  interpretar: (p) => {
    const referencia = typeof p.referencia === 'string' ? p.referencia.trim() : '';
    const modulos = Array.isArray(p.modulos) ? [...new Set(p.modulos.filter(esModuloValido))] : [];
    const guardadoEn =
      typeof p.guardadoEn === 'number' && Number.isFinite(p.guardadoEn) ? p.guardadoEn : NaN;
    const valido = referencia.length > 0 && referencia.length <= 100 && esPeriodoValido(p.periodo);
    if (!valido || !Number.isFinite(guardadoEn)) return null;
    return { referencia, modulos, periodo: p.periodo as Periodo, guardadoEn };
  },
});

/** Guarda (o pisa) la orden viva de este navegador. Devuelve false si localStorage está
 *  bloqueado: la compra sigue, solo se pierde el banner tras recargar.
 *  Ej: guardarPagoPendiente({referencia:'REF-42', modulos:['flow'], periodo:'anual'}). */
export const guardarPagoPendiente = borrador.guardar;

/** Lee la orden vigente (≤7 días) y la valida campo por campo; expirada o corrupta se borra y
 *  devuelve null. Ej: leerPagoPendiente() → {referencia:'REF-42', modulos:['flow'], …}. */
export const leerPagoPendiente = (ahora: number = Date.now()): PagoGuardado | null =>
  borrador.leer(ahora);

/** Borra la orden local: al RESOLVER (aprobado/revisión/anulada) o cuando el usuario la
 *  descarta desde el banner. Ej: onResuelta('aprobado') → limpiarPagoPendiente(). */
export const limpiarPagoPendiente = borrador.borrar;

/** ¿Ya puede el usuario descartar el banner? Solo si lleva ≥24 h sin resolver: antes vale la
 *  pena seguir consultando (el webhook puede tardar). Ej: orden de hace 25 h → true. */
export function sePuedeDescartar(
  pago: Pick<PagoGuardado, 'guardadoEn'>,
  ahora: number = Date.now(),
): boolean {
  return ahora - pago.guardadoEn >= DESCARTABLE_DESDE_MS;
}
