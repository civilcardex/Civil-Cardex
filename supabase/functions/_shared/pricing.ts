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
  const bruto = unicos.reduce(
    (s, id) => s + precioVigente(id, periodo, preciosBd) * puestosDe(puestos, id),
    0,
  );
  const n = unicos.length;
  const dtoBase = Math.min(1, DESCUENTO_BASE[periodo] + Math.max(0, n - 1) * DESCUENTO_POR_MODULO);
  const totalPuestos = unicos.reduce((s, id) => s + puestosDe(puestos, id), 0);
  const dtoVolumen = descuentoPorPuestos(totalPuestos) ?? 0;
  return Math.round(bruto * (1 - dtoBase) * (1 - dtoVolumen));
}

/** Precio unitario VIGENTE del módulo en el periodo: la fila de app_precios si trae un valor
 *  positivo; si falta o es inválido cae al literal de CATALOGO (fallback bootstrap).
 *  Ej: precioVigente('flow', 'semestral', { flow: { mensual: 2500, semestral: 13500, anual: 27000 } }) → 13500. */
function precioVigente(
  id: ModuloId,
  periodo: Periodo,
  preciosBd?: Partial<Record<ModuloId, PreciosBd>>,
): number {
  const m = CATALOGO[id];
  const pb = preciosBd?.[id];
  if (periodo === 'anual') return pb && pb.anual > 0 ? pb.anual : m.precioAnualCentavos;
  if (periodo === 'semestral')
    return pb && pb.semestral > 0 ? pb.semestral : m.precioSemestralCentavos;
  return pb && pb.mensual > 0 ? pb.mensual : m.precioMensualCentavos;
}

/** Días nominales de cada período de venta (base para el prorrateo de ampliaciones: 30, 180 y 365 días). */
export const DIAS_PERIODO: Record<Periodo, number> = {
  mensual: 30,
  semestral: 180,
  anual: 365,
};

/**
 * Cotiza una ampliación de cupo de forma proporcional a los días restantes del tramo base.
 * Redondea los días restantes hacia arriba (enteros) para evitar cobrar 0 USD (dólares estadounidenses) mientras siga activa y evitar deriva por segundos entre pantalla y servidor; sin fecha base devuelve null para cotizar el período completo.
 * Ej: cotizarAmpliacion(2500, 'mensual', '+15 días', hoy) → 1250 centavos.
 * @param precioPeriodoCentavos Precio del período completo en centavos USD (≥0).
 * @param periodo Período de venta ('mensual' | 'semestral' | 'anual').
 * @param fechaFinBaseISO Fecha de fin en formato ISO (estándar internacional de fecha) del tramo base, o null si no existe.
 * @param ahoraISO Instante de referencia ISO (por defecto, la hora actual).
 * @returns Monto prorrateado en centavos (0 si el base ya venció), o null si no hay fecha base válida.
 */
export function cotizarAmpliacion(
  precioPeriodoCentavos: number,
  periodo: Periodo,
  fechaFinBaseISO: string | null,
  ahoraISO: string = new Date().toISOString(),
): number | null {
  if (!fechaFinBaseISO) return null;
  if (!Number.isFinite(precioPeriodoCentavos) || precioPeriodoCentavos < 0) return null;
  const finMs = Date.parse(fechaFinBaseISO);
  const ahoraMs = Date.parse(ahoraISO);
  if (!Number.isFinite(finMs) || !Number.isFinite(ahoraMs)) return null;
  const diffMs = finMs - ahoraMs;
  if (diffMs <= 0) return 0;
  const diasRestantes = Math.ceil(diffMs / 86_400_000);
  const diasPeriodo = DIAS_PERIODO[periodo];
  return Math.round((diasRestantes / diasPeriodo) * precioPeriodoCentavos);
}

/** Datos para prorratear un módulo en ampliación: puestos nuevos (pedidos − actuales) y fin del tramo base. */
export interface AmpliacionModulo {
  puestosAdicionales: number;
  fechaFinBaseISO: string | null;
}

/** Desglose legible de una orden (para la respuesta y el 409 precio_cambiado): precio unitario
 *  vigente por módulo, puestos, subtotales y descuentos aplicados. Moneda fija USD (dólares estadounidenses). */
export interface DesgloseOrden {
  modulos: {
    modulo: ModuloId;
    puestos: number;
    precioUnitarioCentavos: number;
    subtotalCentavos: number;
    /** Presente solo en ampliaciones: puestos nuevos cobrados (pedidos − actuales). */
    puestosAdicionales?: number;
    /** Presente solo en ampliaciones: true si el precio unitario se prorrateó a días restantes. */
    prorrateado?: boolean;
    /** Presente solo en ampliaciones: fecha de vencimiento ISO hasta la que cubre el cupo extra. */
    prorrateadoHasta?: string;
  }[];
  descuentoBasePct: number;
  descuentoVolumenPct: number;
  totalCentavos: number;
  moneda: 'USD';
}

export interface TotalVerificado {
  totalCentavos: number;
  desglose: DesgloseOrden;
  /** null = el cliente no mandó importe esperado (compatibilidad con clientes viejos);
   *  true/false = el importe que el cliente mostró coincide o no con el total REAL server. */
  importeConfirmado: boolean | null;
}

/** Verifica si el importe mostrado por el cliente coincide con el total real en centavos. */
function verificarImporteEsperado(
  importeEsperadoCentavos: unknown,
  totalCentavos: number,
): boolean | null {
  // Solo null/undefined omiten la verificación (clientes antiguos); cualquier otro valor
  // inválido (0, negativo, NaN, texto) dispara 409 en vez de saltarse el candado.
  return importeEsperadoCentavos === undefined || importeEsperadoCentavos === null
    ? null
    : typeof importeEsperadoCentavos === 'number' &&
        Number.isFinite(importeEsperadoCentavos) &&
        importeEsperadoCentavos > 0 &&
        Math.round(importeEsperadoCentavos) === totalCentavos;
}

/** Calcula el total REAL (server-side, desde app_precios) y verifica el importe que el cliente
 *  cree estar pagando (importeEsperadoCentavos del body — valor crudo, se sanea aquí).
 *  Difieren → el edge responde 409 precio_cambiado SIN crear transacción ni fila de pago.
 *  Ej: calcularTotalConVerificacion(['flow'], 'mensual', {}, {}, 2500).importeConfirmado → true. */
export function calcularTotalConVerificacion(
  modulos: ModuloId[],
  periodo: Periodo,
  puestos: Record<string, number> | undefined,
  preciosBd: Partial<Record<ModuloId, PreciosBd>>,
  importeEsperadoCentavos: unknown,
): TotalVerificado {
  const totalCentavos = calcularTotalCentavos(modulos, periodo, puestos, preciosBd);
  const unicos = [...new Set(modulos)];
  const desglose: DesgloseOrden = {
    modulos: unicos.map((id) => {
      const unitario = precioVigente(id, periodo, preciosBd);
      const p = puestosDe(puestos, id);
      return {
        modulo: id,
        puestos: p,
        precioUnitarioCentavos: unitario,
        subtotalCentavos: unitario * p,
      };
    }),
    descuentoBasePct: Math.round(
      Math.min(1, DESCUENTO_BASE[periodo] + Math.max(0, unicos.length - 1) * DESCUENTO_POR_MODULO) *
        100,
    ),
    descuentoVolumenPct: Math.round(
      (descuentoPorPuestos(unicos.reduce((s, id) => s + puestosDe(puestos, id), 0)) ?? 0) * 100,
    ),
    totalCentavos,
    moneda: 'USD',
  };
  return {
    totalCentavos,
    desglose,
    importeConfirmado: verificarImporteEsperado(importeEsperadoCentavos, totalCentavos),
  };
}

/**
 * Calcula el total real de una orden que puede mezclar módulos en ampliación (solo puestos adicionales
 * prorrateados hasta el fin del tramo base) con módulos de período completo (compra/renovación/cambio de plan),
 * y verifica el importe esperado por el cliente (409 si difiere).
 * Ej: flow ampliando +2 puestos a mitad de mes + manage nuevo mensual → suma prorrateo + período completo.
 * @param modulos Módulos incluidos en la orden.
 * @param periodo Período de venta elegido.
 * @param puestos Puestos totales pedidos por módulo (define también el tramo de descuento por volumen).
 * @param preciosBd Precios vigentes leídos de `app_precios` en BD (Base de Datos).
 * @param importeEsperadoCentavos Total mostrado al usuario en `/pricing` (null/undefined omite el check).
 * @param ampliaciones Mapa por módulo con puestos adicionales y fecha fin base para los módulos en ampliación.
 * @param ahoraISO Instante de referencia ISO para el cálculo de días restantes.
 * @returns Total verificado y desglose por módulo listo para respuesta 200 o 409.
 */
export function calcularTotalOrdenConVerificacion(
  modulos: ModuloId[],
  periodo: Periodo,
  puestos: Record<string, number> | undefined,
  preciosBd: Partial<Record<ModuloId, PreciosBd>>,
  importeEsperadoCentavos: unknown,
  ampliaciones?: Partial<Record<ModuloId, AmpliacionModulo>>,
  ahoraISO: string = new Date().toISOString(),
): TotalVerificado {
  const unicos = [...new Set(modulos)];
  const hayAmpliacion = Boolean(ampliaciones && unicos.some((id) => ampliaciones[id]));
  if (!hayAmpliacion) {
    return calcularTotalConVerificacion(
      unicos,
      periodo,
      puestos,
      preciosBd,
      importeEsperadoCentavos,
    );
  }
  const items: DesgloseOrden['modulos'] = unicos.map((id) => {
    const unitarioPeriodo = precioVigente(id, periodo, preciosBd);
    const pTotal = puestosDe(puestos, id);
    const amp = ampliaciones?.[id];
    if (amp) {
      const pAdicionales = Math.max(1, Math.floor(amp.puestosAdicionales));
      const unitarioProrrateado = cotizarAmpliacion(
        unitarioPeriodo,
        periodo,
        amp.fechaFinBaseISO,
        ahoraISO,
      );
      const unitarioEfectivo = unitarioProrrateado !== null ? unitarioProrrateado : unitarioPeriodo;
      return {
        modulo: id,
        puestos: pTotal,
        precioUnitarioCentavos: unitarioEfectivo,
        subtotalCentavos: unitarioEfectivo * pAdicionales,
        puestosAdicionales: pAdicionales,
        prorrateado: unitarioProrrateado !== null,
        ...(amp.fechaFinBaseISO ? { prorrateadoHasta: amp.fechaFinBaseISO } : {}),
      };
    }
    return {
      modulo: id,
      puestos: pTotal,
      precioUnitarioCentavos: unitarioPeriodo,
      subtotalCentavos: unitarioPeriodo * pTotal,
    };
  });
  const bruto = items.reduce((s, it) => s + it.subtotalCentavos, 0);
  const dtoBase = Math.min(
    1,
    DESCUENTO_BASE[periodo] + Math.max(0, unicos.length - 1) * DESCUENTO_POR_MODULO,
  );
  const totalPuestos = unicos.reduce((s, id) => s + puestosDe(puestos, id), 0);
  const dtoVolumen = descuentoPorPuestos(totalPuestos) ?? 0;
  const totalCentavos = Math.round(bruto * (1 - dtoBase) * (1 - dtoVolumen));
  const desglose: DesgloseOrden = {
    modulos: items,
    descuentoBasePct: Math.round(dtoBase * 100),
    descuentoVolumenPct: Math.round(dtoVolumen * 100),
    totalCentavos,
    moneda: 'USD',
  };
  return {
    totalCentavos,
    desglose,
    importeConfirmado: verificarImporteEsperado(importeEsperadoCentavos, totalCentavos),
  };
}
