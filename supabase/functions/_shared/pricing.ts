// Matemática de precios server-side (gateway-agnóstica: la usó Lemon Squeezy y hoy Paddle).
// Las CONSTANTES viven en ./precios-data.ts, fuente única compartida con el cliente — ya no
// hay espejo a mano ni test de paridad que revisar. La verdad de precios sigue siendo
// app_precios en BD; estos literales solo son fallback bootstrap.
import {
  CATALOGO_LISTA,
  DESCUENTO_BASE,
  DESCUENTO_POR_MODULO,
  DESCUENTO_POR_PUESTOS,
  PUESTOS_TOPE_AUTOMATICO,
  type ModuloId,
  type Periodo,
} from './precios-data.ts';

// La firma pública de pricing.ts no cambia: los llamadores siguen importando de aquí.
export {
  CATALOGO_LISTA,
  DESCUENTO_BASE,
  DESCUENTO_POR_MODULO,
  DESCUENTO_POR_PUESTOS,
  PUESTOS_TOPE_AUTOMATICO,
  type ModuloId,
  type Periodo,
};

type PreciosCompat = {
  precioMensualCentavos: number;
  precioSemestralCentavos: number;
  precioAnualCentavos: number;
};

/** Nombre anterior del catálogo server, conservado por compatibilidad; los montos salen de la fuente única. */
function deLista(id: ModuloId): PreciosCompat {
  const p = CATALOGO_LISTA[id];
  return {
    precioMensualCentavos: p.mensual,
    precioSemestralCentavos: p.semestral,
    precioAnualCentavos: p.anual,
  };
}

export const CATALOGO: Record<ModuloId, PreciosCompat> = {
  flow: deLista('flow'),
  manage: deLista('manage'),
};

/** Puestos licenciados del módulo `id`: sanea el valor del cliente
 *  (ausente, no finito o <1 → 1, el mínimo vendible; decimales → piso). */
export function puestosDe(puestos: Record<string, number> | undefined, id: ModuloId): number {
  const n = puestos?.[id];
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/** Descuento por volumen de puestos: pct del tramo que cubre el total
 *  (0 si el total es inválido o <1; null si supera el tope automático → venta manual). */
export function descuentoPorPuestos(totalPuestos: number): number | null {
  if (!Number.isFinite(totalPuestos) || totalPuestos < 1) return 0;
  if (totalPuestos > PUESTOS_TOPE_AUTOMATICO) return null;
  const tramo = DESCUENTO_POR_PUESTOS.find((t) => totalPuestos >= t.min && totalPuestos <= t.max);
  return tramo ? tramo.pct : 0;
}

/** Precios vigentes de un módulo leídos de app_precios (la verdad en BD). Ausente o
 *  incompleto en un campo = ese periodo cae al literal de CATALOGO (fallback bootstrap). */
export interface PreciosBd {
  mensual: number;
  semestral: number;
  anual: number;
}

export function calcularTotalCentavos(
  modulos: ModuloId[],
  periodo: Periodo,
  puestos?: Record<string, number>,
  preciosBd?: Partial<Record<ModuloId, PreciosBd>>,
): number {
  const unicos = [...new Set(modulos)];
  const bruto = unicos.reduce((s, id) => {
    const m = CATALOGO[id];
    const pb = preciosBd?.[id];
    const lista =
      periodo === 'anual'
        ? pb && pb.anual > 0
          ? pb.anual
          : m.precioAnualCentavos
        : periodo === 'semestral'
          ? pb && pb.semestral > 0
            ? pb.semestral
            : m.precioSemestralCentavos
          : pb && pb.mensual > 0
            ? pb.mensual
            : m.precioMensualCentavos;
    return s + lista * puestosDe(puestos, id);
  }, 0);
  const n = unicos.length;
  const dtoBase = Math.min(1, DESCUENTO_BASE[periodo] + Math.max(0, n - 1) * DESCUENTO_POR_MODULO);
  const totalPuestos = unicos.reduce((s, id) => s + puestosDe(puestos, id), 0);
  const dtoVolumen = descuentoPorPuestos(totalPuestos) ?? 0;
  return Math.round(bruto * (1 - dtoBase) * (1 - dtoVolumen));
}
