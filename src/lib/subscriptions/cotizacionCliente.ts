/**
 * Cotización CLIENTE de /pricing para órdenes con tipos de compra (ronda compra-tipos).
 * Reproduce la matemática del server con las MISMAS fuentes: el precio unitario sale del
 * catálogo confirmado (catalog.ts, que lee app_precios) y el prorrateo usa la MISMA función
 * pura `cotizarAmpliacion` de supabase/functions/_shared/pricing.ts — pantalla y server
 * calculan el mismo centavo, y si difieren el 409 precio_cambiado lo atrapa.
 * Ej: ampliación a mitad de mes → unitario ≈ mitad del precio del período.
 */
import {
  CATALOGO,
  precioVigenteDe,
  type ModuloId,
  type ModuloVenta,
  type Periodo,
} from './catalog.ts';
import {
  cotizarAmpliacion,
  type AmpliacionModulo,
} from '../../../supabase/functions/_shared/pricing.ts';

export { cotizarAmpliacion };

/** Módulo del catálogo por id (los ids vendibles están validados aguas arriba). */
function moduloVenta(id: ModuloId): ModuloVenta {
  const m = CATALOGO.find((x) => x.id === id);
  if (!m) throw new Error(`modulo desconocido: ${id}`);
  return m;
}

/**
 * Precio unitario que esta orden cobra por UNA unidad del módulo: prorrateado a los días
 * restantes del tramo base si es ampliación con fecha conocida; el precio del período completo
 * en cualquier otro caso (compra/renovación/cambio de plan o ampliación sin fecha).
 * Ej: precioUnitarioOrden('flow', 'mensual', finEn15Dias) → ~1250 con precio mensual de 2500.
 * @param id Módulo vendible.
 * @param periodo Período elegido en /pricing.
 * @param fechaFinBaseISO Fin del tramo base (solo ampliaciones); null = período completo.
 * @returns Precio unitario en centavos de USD (0 si el base ya venció).
 */
export function precioUnitarioOrden(
  id: ModuloId,
  periodo: Periodo,
  fechaFinBaseISO: string | null,
): number {
  const unitarioPeriodo = precioVigenteDe(moduloVenta(id), periodo);
  if (!fechaFinBaseISO) return unitarioPeriodo;
  const prorrateado = cotizarAmpliacion(unitarioPeriodo, periodo, fechaFinBaseISO);
  return prorrateado !== null ? prorrateado : unitarioPeriodo;
}

/** Reexport del tipo de ampliación para consumidores del resumen (evita importar pricing dos veces). */
export type { AmpliacionModulo };
