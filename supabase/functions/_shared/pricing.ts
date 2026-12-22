// Matemática de precios en el servidor (agnóstica de la pasarela: la usó Lemon Squeezy y hoy Paddle).
// Las CONSTANTES viven en ./precios-data.ts, fuente única compartida con el cliente — ya no
// hay espejo a mano ni test de paridad que revisar. La verdad de precios sigue siendo
// la tabla app_precios en la Base de Datos (BD); estos literales solo son respaldo inicial.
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

/** Puestos licenciados del módulo `id`: sanea el valor del cliente
 *  (ausente, no finito o <1 → 1, el mínimo vendible; decimales → piso).
 *  Ej: puestosDe({flow: 2.9}, 'flow') → 2; sin valor para el módulo → 1. */
export function puestosDe(puestos: Record<string, number> | undefined, id: ModuloId): number {
  const n = puestos?.[id];
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/** Descuento por volumen de puestos: pct del tramo que cubre el total
 *  (0 si el total es inválido o <1; null si supera el tope automático → venta manual).
 *  Ej: 5 puestos totales → 0.15 (15 %); 25 puestos → null. */
export function descuentoPorPuestos(totalPuestos: number): number | null {
  if (!Number.isFinite(totalPuestos) || totalPuestos < 1) return 0;
  if (totalPuestos > PUESTOS_TOPE_AUTOMATICO) return null;
  const tramo = DESCUENTO_POR_PUESTOS.find((t) => totalPuestos >= t.min && totalPuestos <= t.max);
  return tramo ? tramo.pct : 0;
}

/** Precios vigentes de un módulo leídos de app_precios (la verdad está en la Base de Datos). Ausente o
 *  incompleto en un campo = ese periodo cae al literal de CATALOGO_LISTA (respaldo inicial). */
export interface PreciosBd {
  mensual: number;
  semestral: number;
  anual: number;
}

/** Precio unitario VIGENTE del módulo en el periodo: la fila de app_precios si trae un valor
 *  positivo; si falta o es inválido cae al literal de CATALOGO (solo para armar el desglose
 *  mostrable — el cobro queda bloqueado vía importeConfirmado=false si falta BD).
 *  Ej: precioVigente('flow', 'semestral', { flow: { mensual: 2500, semestral: 13500, anual: 27000 } }) → 13500. */
function precioVigente(
  id: ModuloId,
  periodo: Periodo,
  preciosBd?: Partial<Record<ModuloId, PreciosBd>>,
): number {
  const precio = preciosBd?.[id]?.[periodo];
  return precio !== undefined && precio > 0 ? precio : CATALOGO_LISTA[id][periodo];
}

/** Módulos pedidos que NO tienen los 3 precios válidos en app_precios (BD). Lista vacía = se
 *  puede cobrar; con algo, el literal embebido solo sirve para mostrar.
 *  Ej: BD con solo flow leída → modulosSinPrecioBd(['flow','manage'], bd) → ['manage']. */
export function modulosSinPrecioBd(
  modulos: ModuloId[],
  preciosBd: Partial<Record<ModuloId, PreciosBd>>,
): ModuloId[] {
  return [...new Set(modulos)].filter((id) => {
    const p = preciosBd[id];
    return !p || ![p.mensual, p.semestral, p.anual].every((n) => Number.isFinite(n) && n > 0);
  });
}

/** Días nominales de cada período de venta (base para el prorrateo de ampliaciones: 30, 180 y 365 días). */
export const DIAS_PERIODO: Record<Periodo, number> = {
  mensual: 30,
  semestral: 180,
  anual: 365,
};

/**
 * Cotiza una ampliación de cupo en proporción a los días restantes del tramo base.
 * Redondea los días restantes hacia arriba para no cobrar 0 centavos USD (dólares estadounidenses) mientras la licencia sigue vigente y para que pantalla y servidor no diverjan por segundos; sin fecha base devuelve null (se cotiza el período completo).
 * Ej: precio 2500, 'mensual', fin '2026-01-16T00:00:00.000Z' y ahora '2026-01-01T00:00:00.000Z' → 1250 centavos (15 de 30 días).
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

/** Total REAL calculado en el servidor, su desglose y si el importe que vio el cliente coincide.
 *  Ej: cliente esperaba 2500 centavos y el total real es 2500 → importeConfirmado: true. */
export interface TotalVerificado {
  totalCentavos: number;
  desglose: DesgloseOrden;
  /** null = el cliente no mandó importe esperado (compatibilidad con clientes viejos);
   *  true = el importe que el cliente mostró coincide con el total REAL server y todos los
   *  módulos pedidos tienen precio de BD; false = difiere O algún módulo pedido no tiene
   *  precio válido en BD (vacío o parcial, con o sin importe del cliente: el cobro usaría
   *  un literal no confirmado — el edge responde sin crear nada). */
  importeConfirmado: boolean | null;
}

/** Compara el importe mostrado al cliente con el total real, ambos en centavos USD (dólares estadounidenses):
 *  true si coinciden, false si difiere (el llamador responde 409 precio_cambiado) y null si no se envió importe.
 *  Ej: (2500, 2500) → true; (null, 2500) → null; (0, 2500) → false.
 * @param importeEsperadoCentavos Importe que mostró la pantalla, o null/undefined si no se envió.
 * @returns true/false según coincida, o null cuando se omite la comprobación. */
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

/**
 * Calcula el total REAL de una orden y lo contrasta con el importe que vio el cliente (409 si difiere).
 * Mezcla módulos en ampliación (solo puestos nuevos, prorrateados hasta el fin del tramo base) con módulos de período completo (compra, renovación o cambio de plan).
 * Ej: flow de 1 a 3 puestos con 15 de 30 días restantes, mensual y sin precios leídos de la tabla en la Base de Datos → subtotal prorrateado 2500 centavos menos 10 % por volumen = 2250 centavos USD (dólares estadounidenses).
 * @param modulos Módulos incluidos en la orden.
 * @param periodo Período de venta elegido.
 * @param puestos Puestos totales pedidos por módulo (define también el tramo de descuento por volumen).
 * @param preciosBd Precios vigentes leídos de `app_precios` en la Base de Datos (BD).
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
  // H-4 (ronda 4): catálogo BD vacío o parcial → no se confirma NUNCA, con o sin importe
  // del cliente: el cobro usaría el literal embebido (solo display en /pricing) y el edge
  // responde 409/500 antes de crear orden o transacción. El catálogo completo en BD sigue
  // usando verificarImporteEsperado (null = cliente viejo sin importe).
  const importeConfirmado =
    modulosSinPrecioBd(unicos, preciosBd).length > 0
      ? false
      : verificarImporteEsperado(importeEsperadoCentavos, totalCentavos);
  return {
    totalCentavos,
    desglose,
    importeConfirmado,
  };
}
