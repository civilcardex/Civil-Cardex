/** Precios y descuentos de venta por módulo — copia CANÓNICA de la matemática. AVISO: estos números son solo el respaldo — el precio real vive en la tabla app_precios (BD) y se baja con sincronizarPreciosBd; cambiarlo en SQL no necesita deploy. Las CONSTANTES (precios lista, descuentos y topes) viven en supabase/functions/_shared/precios-data.ts — fuente única compartida con el edge Deno, sin espejo a mano. */
import { devError } from '../../utils/devError.ts';
import {
  CATALOGO_LISTA,
  DESCUENTO_BASE,
  DESCUENTO_POR_MODULO,
  DESCUENTO_POR_PUESTOS,
  PUESTOS_TOPE_AUTOMATICO,
  type ModuloId,
  type Periodo,
} from '../../../supabase/functions/_shared/precios-data.ts';

// Misma firma pública de siempre: los llamadores siguen importando de catalog.ts.
export {
  DESCUENTO_BASE,
  DESCUENTO_POR_MODULO,
  DESCUENTO_POR_PUESTOS,
  PUESTOS_TOPE_AUTOMATICO,
  type ModuloId,
  type Periodo,
};

/** Un módulo tal como se vende: nombre, ruta de su área de trabajo y los 3 precios en centavos de USD. */
export interface ModuloVenta {
  id: ModuloId;
  nombre: string;
  descripcion: string;
  workarea: string;
  precioMensualCentavos: number;
  precioSemestralCentavos: number;
  precioAnualCentavos: number;
}

/** Los módulos que se venden, con montos en centavos de USD (la pasarela Paddle Billing cobra USD). La verdad es app_precios en BD (sincronizarPreciosBd los pisa); cambiar precio = UPDATE en SQL Editor. */
export const CATALOGO: ModuloVenta[] = [
  {
    id: 'flow',
    nombre: 'Civil Flow',
    descripcion:
      'Diseño hidrosanitario completo: agua potable, sanitaria, gas, lluvias y ventilación con memorias de cálculo.',
    workarea: '/civilflowareatrabajo',
    precioMensualCentavos: CATALOGO_LISTA.flow.mensual, // $25.00
    precioSemestralCentavos: CATALOGO_LISTA.flow.semestral, // $150.00 (6× mensual; −10% base → $135)
    precioAnualCentavos: CATALOGO_LISTA.flow.anual, // $300.00 (12× mensual; −15% base → $255)
  },
  {
    id: 'manage',
    nombre: 'Civil Manager',
    descripcion:
      'Presupuestos y administración de obra: APU, insumos, factores prestacionales y control de costos.',
    workarea: '/civilmanagerareatrabajo',
    precioMensualCentavos: CATALOGO_LISTA.manage.mensual, // $25.00
    precioSemestralCentavos: CATALOGO_LISTA.manage.semestral, // $150.00
    precioAnualCentavos: CATALOGO_LISTA.manage.anual, // $300.00
  },
];

/** Cuántos puestos (asientos de equipo) se pidieron por módulo; lo que no se llena vale 1. */
export type PuestosPorModulo = Partial<Record<ModuloId, number>>;

/** Puestos efectivos de un módulo (mínimo 1). */
function puestosDe(puestos: PuestosPorModulo | undefined, id: ModuloId): number {
  const n = puestos?.[id];
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/** Descuento por volumen según los puestos TOTALES de la compra: 1 → 0 % · 2-4 → 10 % · 5-9 → 15 % · 10-24 → 20 % · 25+ (más que el tope) → null (se habla con ventas). */
export function descuentoPorPuestos(totalPuestos: number): number | null {
  if (!Number.isFinite(totalPuestos) || totalPuestos < 1) return 0;
  if (totalPuestos > PUESTOS_TOPE_AUTOMATICO) return null;
  const tramo = DESCUENTO_POR_PUESTOS.find((t) => totalPuestos >= t.min && totalPuestos <= t.max);
  return tramo ? tramo.pct : 0;
}

/** Interruptor global del sistema de suscripciones. OFF = app como siempre. */
export const SUSCRIPCIONES_ACTIVAS = import.meta.env.VITE_SUSCRIPCIONES === 'true';

/** Busca un módulo en el catálogo. Devuelve null a propósito si el id no existe (antes un error de tipeo cobraba/mostraba otro módulo sin avisar). */
function moduloVenta(id: ModuloId): ModuloVenta | null {
  return CATALOGO.find((x) => x.id === id) ?? null;
}

/** Cuánto cuesta el módulo en el periodo elegido (en centavos de dólar). */
export function precioDePeriodo(m: ModuloVenta, p: Periodo): number {
  return p === 'anual'
    ? m.precioAnualCentavos
    : p === 'semestral'
      ? m.precioSemestralCentavos
      : m.precioMensualCentavos;
}

/** Descuento total en fracción: el del periodo + 10 % por cada módulo extra (nunca más del 100 %). */
export function descuentoAplicado(modulos: ModuloId[], periodo: Periodo): number {
  const n = new Set(modulos).size;
  return Math.min(1, DESCUENTO_BASE[periodo] + Math.max(0, n - 1) * DESCUENTO_POR_MODULO);
}

/** Total a cobrar en centavos: Σ(precio×puestos) × (1 − descuento por periodo/módulos) × (1 − descuento por puestos).
 *  Sin puestos se cobra 1 por módulo (compatible con los llamados viejos). */
export function calcularTotalCentavos(
  modulos: ModuloId[],
  periodo: Periodo,
  puestos?: PuestosPorModulo,
): number {
  const unicos = [...new Set(modulos)];
  const bruto = unicos.reduce((s, id) => {
    const m = moduloVenta(id);
    if (!m) {
      devError('calcularTotalCentavos: id desconocido:', id);
      return s;
    }
    return s + precioDePeriodo(m, periodo) * puestosDe(puestos, id);
  }, 0);
  const totalPuestos = unicos.reduce((s, id) => s + puestosDe(puestos, id), 0);
  const dtoVolumen = descuentoPorPuestos(totalPuestos) ?? 0;
  return Math.round(bruto * (1 - descuentoAplicado(unicos, periodo)) * (1 - dtoVolumen));
}

/** Centavos de USD a texto: "US$25.00". Lleva el prefijo US$ a propósito — en países con peso (CO, MX, AR…) cobrar con "$" suelto se lee como la moneda local. */
// ponytail: sin try/catch — el constructor Intl con locale/options válidos nunca lanza.
export function formatUSD(centavos: number): string {
  return `US$${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(centavos / 100)}`;
}

import { supabase } from '../supabase';

/** Baja los precios reales desde la tabla app_precios (BD) y pisa estos literales, así el precio se cambia con un UPDATE en SQL sin tocar código. Se llama una vez al abrir la app. */
export async function sincronizarPreciosBd(): Promise<void> {
  try {
    const { data, error } = await supabase.rpc('obtener_catalogo');
    if (error || !data) return;
    for (const m of CATALOGO) {
      const bd = data[m.id] as
        | {
            precioMensualCentavos?: number;
            precioSemestralCentavos?: number;
            precioAnualCentavos?: number;
          }
        | undefined;
      if (bd?.precioMensualCentavos) m.precioMensualCentavos = bd.precioMensualCentavos;
      if (bd?.precioSemestralCentavos) m.precioSemestralCentavos = bd.precioSemestralCentavos;
      if (bd?.precioAnualCentavos) m.precioAnualCentavos = bd.precioAnualCentavos;
    }
  } catch {
    /* sin BD accesible: literales */
  }
}
