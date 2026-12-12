/** Cotización CLIENTE de /pricing para órdenes con tipos de compra: reproduce la matemática del servidor con las mismas fuentes (catálogo confirmado de app_precios + `cotizarAmpliacion` pura compartida), así pantalla y servidor calculan el mismo centavo y el 409 precio_cambiado atrapa cualquier diferencia.
 *  Ej: ampliación a mitad de mes → precio unitario ≈ mitad del precio del período. */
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
 * Precio unitario que esta orden cobra por UNA unidad del módulo: prorrateado a los días restantes del tramo base si es ampliación con fecha conocida; el precio del período completo en cualquier otro caso.
 * Ej: precioUnitarioOrden('flow', 'mensual', finEn15Dias) → ~1250 centavos USD con precio mensual de 2500.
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
