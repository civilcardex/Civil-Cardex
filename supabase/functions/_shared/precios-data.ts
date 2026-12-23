// FUENTE ÚNICA de precios LISTA y descuentos. Solo constantes y tipos: sin imports de Deno,
// sin import.meta.env, sin Supabase — así pueden importarla Vite (src/lib/subscriptions/catalog.ts)
// y Deno (supabase/functions/_shared/pricing.ts) sin duplicar números a mano.
//
// AVISO: estos números son solo el FALLBACK BOOTSTRAP. La verdad es la tabla app_precios (BD):
// cambiar un precio = UPDATE en SQL Editor, sin deploy. Si la lectura de app_precios falla entera,
// crear-checkout es fail-closed (ante la duda no cobra) y no usa estos literales.
export type ModuloId = 'flow' | 'manage';
export type Periodo = 'mensual' | 'semestral' | 'anual';

/** Precios LISTA por módulo y periodo, en centavos USD (dólares estadounidenses; la pasarela Paddle Billing cobra en USD).
 *  Ej: flow mensual → 2500 centavos USD. */
export const CATALOGO_LISTA: Record<
  ModuloId,
  { mensual: number; semestral: number; anual: number }
> = {
  flow: { mensual: 2500, semestral: 15000, anual: 30000 },
  manage: { mensual: 2500, semestral: 15000, anual: 30000 },
};

/** Descuento por pagar de una vez: 10 % a los 6 meses, 15 % al año (desde el primer módulo). */
export const DESCUENTO_BASE: Record<Periodo, number> = { mensual: 0, semestral: 0.1, anual: 0.15 };

/** 10 % extra por cada módulo adicional al primero (2 módulos → +10 %, 3 → +20 %…). */
export const DESCUENTO_POR_MODULO = 0.1;

/** Descuento por comprar VARIOS puestos (asientos) a la vez. Ej: 5 puestos totales → pct 0.15 (15 %). */
export const DESCUENTO_POR_PUESTOS: { min: number; max: number; pct: number }[] = [
  { min: 2, max: 4, pct: 0.1 },
  { min: 5, max: 9, pct: 0.15 },
  { min: 10, max: 24, pct: 0.2 },
];

/** A partir de estos puestos el precio se negocia con la empresa (25+ → venta manual). */
export const PUESTOS_TOPE_AUTOMATICO = 24;

/** Descuento por volumen según los puestos TOTALES de la compra: 1 → 0 % · 2-4 → 10 % ·
 *  5-9 → 15 % · 10-24 → 20 % · 25+ (más que el tope) → null (se habla con ventas).
 *  Vive aquí para que cliente y servidor usen LA MISMA operación.
 *  Ej: descuentoPorPuestos(5) → 0.15; descuentoPorPuestos(25) → null. */
export function descuentoPorPuestos(totalPuestos: number): number | null {
  if (!Number.isFinite(totalPuestos) || totalPuestos < 1) return 0;
  if (totalPuestos > PUESTOS_TOPE_AUTOMATICO) return null;
  const tramo = DESCUENTO_POR_PUESTOS.find((t) => totalPuestos >= t.min && totalPuestos <= t.max);
  return tramo ? tramo.pct : 0;
}
