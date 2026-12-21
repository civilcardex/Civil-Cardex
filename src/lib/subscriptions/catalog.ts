/** Precios y descuentos de venta por módulo — copia CANÓNICA de la matemática. AVISO: estos números son solo el respaldo — el precio real vive en la tabla app_precios (BD) y se expone como estado con sincronizarPreciosBd (estado 'confirmado'); cambiarlo en SQL no necesita deploy. Las CONSTANTES (precios lista, descuentos y topes) viven en supabase/functions/_shared/precios-data.ts — fuente única compartida con el edge Deno, sin espejo a mano. */
import { devError } from '../../utils/devError.ts';
import { rutaFlow, rutaManager } from '../workspaceRoutes.ts';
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

/** Los módulos que se venden, con montos en centavos de USD (la pasarela Paddle Billing cobra USD). Estos montos son de REFERENCIA — la verdad es app_precios en BD (sincronizarPreciosBd la expone como estado sin tocar este arreglo); cambiar precio = UPDATE en SQL Editor. */
export const CATALOGO: ModuloVenta[] = [
  {
    id: 'flow',
    nombre: 'Civil Flow',
    descripcion:
      'Diseño hidrosanitario completo: agua potable, sanitaria, gas, lluvias y ventilación con memorias de cálculo.',
    workarea: rutaFlow(undefined, undefined),
    precioMensualCentavos: CATALOGO_LISTA.flow.mensual, // $25.00
    precioSemestralCentavos: CATALOGO_LISTA.flow.semestral, // $150.00 (6× mensual; −10% base → $135)
    precioAnualCentavos: CATALOGO_LISTA.flow.anual, // $300.00 (12× mensual; −15% base → $255)
  },
  {
    id: 'manage',
    nombre: 'Civil Manager',
    descripcion:
      'Presupuestos y administración de obra: APU, insumos, factores prestacionales y control de costos.',
    workarea: rutaManager(undefined, undefined),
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

/** Precio VIGENTE del módulo para mostrar y calcular: el confirmado de app_precios si existe,
 *  o el literal de referencia. Es el mismo orden de fallback que usa el server (pricing.ts).
 *  Ej: con BD confirmada, precioVigenteDe(flow, 'semestral') devuelve el precio de la BD. */
export function precioVigenteDe(m: ModuloVenta, p: Periodo): number {
  const confirmado = preciosConfirmados()[m.id];
  if (!confirmado) return precioDePeriodo(m, p);
  const bd =
    p === 'anual'
      ? confirmado.anual
      : p === 'semestral'
        ? confirmado.semestral
        : confirmado.mensual;
  return Number.isFinite(bd) && bd > 0 ? bd : precioDePeriodo(m, p);
}

/** Descuento total en fracción: el del periodo + 10 % por cada módulo extra (nunca más del 100 %). */
export function descuentoAplicado(modulos: ModuloId[], periodo: Periodo): number {
  const n = new Set(modulos).size;
  return Math.min(1, DESCUENTO_BASE[periodo] + Math.max(0, n - 1) * DESCUENTO_POR_MODULO);
}

/** Total a cobrar en centavos de USD (dólares estadounidenses): Σ(precio×puestos) × (1−dto. periodo/módulos) × (1−dto. puestos), con precio vigente (confirmado en BD (Base de Datos) o literal, el mismo que ve la tarjeta).
 *  Sin puestos se cobra 1 por módulo. Ej: calcularTotalCentavos(['flow','manage'], 'anual') → 40500 con los literales. */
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
    return s + precioVigenteDe(m, periodo) * puestosDe(puestos, id);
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

// ── Estado de precios: referencia (literales) vs confirmado (app_precios en BD) ──
// La BD es la verdad del precio; estos literales solo la respaldan. Antes sincronizarPreciosBd
// MUTABA el singleton CATALOGO: el visitante sin sesión (RPC obtener_catalogo revocado a anon,
// hoy público) nunca confirmaba y veía literales sin saberlo. Ahora el estado es EXPLÍCITO:
// mientras no esté 'confirmado' el total se muestra con «≈ (precio de referencia)» y Pagar
// queda deshabilitado — jamás se cobra contra un precio no confirmado por el server.

// ponytail: forma LOCAL de la fila de app_precios que devuelve el RPC (llamada a procedimiento
// remoto de Supabase) obtener_catalogo: el SQL (20261001000000) serializa claves camelCase
// (precioMensualCentavos), mientras database.types.ts aún declara snake_case. Quitar al regenerar database.types.
interface FilaCatalogoRpc {
  precioMensualCentavos?: number;
  precioSemestralCentavos?: number;
  precioAnualCentavos?: number;
  precio_mensual_centavos?: number;
  precio_semestral_centavos?: number;
  precio_anual_centavos?: number;
}

/** Precios en centavos USD (dólares estadounidenses) de un módulo para los tres períodos. */
export interface PreciosBdCliente {
  mensual: number;
  semestral: number;
  anual: number;
}

/** Estado del catálogo para pintar /pricing: 'referencia' = literales del código (BD aún no
 *  respondió o falló); 'cargando' = consulta en vuelo; 'confirmado' = app_precios contestó.
 *  En 'confirmado' `precios` trae SOLO los módulos con fila válida de BD (el resto se muestra
 *  con su literal); en 'referencia'/'cargando' trae los literales completos para pintar. */
export type EstadoPrecios = {
  estado: 'referencia' | 'cargando' | 'confirmado';
  precios: Partial<Record<ModuloId, PreciosBdCliente>>;
};

/** Copia fresca de los precios de referencia (literales de CATALOGO_LISTA) sin compartir mutabilidad. */
function preciosDeReferencia(): Record<ModuloId, PreciosBdCliente> {
  return {
    flow: { ...CATALOGO_LISTA.flow },
    manage: { ...CATALOGO_LISTA.manage },
  };
}

let estadoPreciosActual: EstadoPrecios = {
  estado: 'referencia',
  precios: preciosDeReferencia(),
};
const oyentesPrecios = new Set<(e: EstadoPrecios) => void>();

/** Snapshot actual del estado de precios (puro de leer; para UI y cálculos). */
export function estadoPrecios(): EstadoPrecios {
  return estadoPreciosActual;
}

/** Precios confirmados por la BD; vacío si aún son de referencia. Ej: preciosConfirmados().flow?.mensual. */
function preciosConfirmados(): Partial<Record<ModuloId, PreciosBdCliente>> {
  return estadoPreciosActual.estado === 'confirmado' ? estadoPreciosActual.precios : {};
}

/** ¿TODOS los módulos pedidos tienen sus 3 precios válidos de app_precios (BD)? Es el candado
 *  para cobrar: el literal embebido solo sirve para mostrar. Ej: BD con flow y sin manage →
 *  preciosBdCompletos(e, ['flow']) true; con ['flow','manage'] false (no se abre checkout). */
export function preciosBdCompletos(estado: EstadoPrecios, modulos: ModuloId[]): boolean {
  if (estado.estado !== 'confirmado') return false;
  return [...new Set(modulos)].every((id) => {
    const p = estado.precios[id];
    return (
      p !== undefined && [p.mensual, p.semestral, p.anual].every((n) => Number.isFinite(n) && n > 0)
    );
  });
}

/** Se entera de cada cambio del estado de precios (referencia→cargando→confirmado). Devuelve la
 *  baja. Ej: useEffect(() => suscribirseAPreciosCambios(setPrecios), []) en /pricing. */
export function suscribirseAPreciosCambios(fn: (e: EstadoPrecios) => void): () => void {
  oyentesPrecios.add(fn);
  return () => {
    oyentesPrecios.delete(fn);
  };
}

function fijarEstadoPrecios(e: EstadoPrecios): void {
  estadoPreciosActual = e;
  for (const fn of oyentesPrecios) fn(e);
}

// Dedup de sincronizaciones concurrentes (useSubscriptions + /pricing montan a la vez):
// una sola consulta RPC por ráfaga.
let syncEnVuelo: Promise<EstadoPrecios> | null = null;

/** Extrae y valida los 3 precios de una entrada del RPC obtener_catalogo (camelCase del SQL real). */
function leerPreciosFila(crudo: unknown): PreciosBdCliente | null {
  if (!crudo || typeof crudo !== 'object') return null;
  const f = crudo as FilaCatalogoRpc;
  const mensual = Number(f.precioMensualCentavos ?? f.precio_mensual_centavos);
  const semestral = Number(f.precioSemestralCentavos ?? f.precio_semestral_centavos);
  const anual = Number(f.precioAnualCentavos ?? f.precio_anual_centavos);
  if (![mensual, semestral, anual].every((n) => Number.isFinite(n) && n > 0)) return null;
  return { mensual, semestral, anual };
}

/** Baja los precios reales desde la tabla app_precios (BD = Base de Datos) y los expone como estado —
 *  SIN mutar CATALOGO. En 'confirmado' solo entran los módulos con los 3 precios válidos; si ninguno
 *  llegó, vuelve a 'referencia' (reintentable). Para cobrar usa preciosBdCompletos: un módulo
 *  confirmado NO avala a otro. Ej: const e = await sincronizarPreciosBd(); e.estado === 'confirmado'. */
export function sincronizarPreciosBd(): Promise<EstadoPrecios> {
  if (syncEnVuelo) return syncEnVuelo;
  fijarEstadoPrecios({ estado: 'cargando', precios: estadoPreciosActual.precios });
  syncEnVuelo = (async () => {
    try {
      const { data, error } = await supabase.rpc('obtener_catalogo');
      if (error || !data || typeof data !== 'object') {
        fijarEstadoPrecios({ estado: 'referencia', precios: preciosDeReferencia() });
        return estadoPreciosActual;
      }
      const mapa = data as Record<string, unknown>;
      const precios: Partial<Record<ModuloId, PreciosBdCliente>> = {};
      for (const m of CATALOGO) {
        const fila = leerPreciosFila(mapa[m.id]);
        if (fila) precios[m.id] = fila;
      }
      fijarEstadoPrecios(
        Object.keys(precios).length > 0
          ? { estado: 'confirmado', precios }
          : { estado: 'referencia', precios: preciosDeReferencia() },
      );
      return estadoPreciosActual;
    } catch {
      fijarEstadoPrecios({ estado: 'referencia', precios: preciosDeReferencia() });
      return estadoPreciosActual;
    } finally {
      syncEnVuelo = null;
    }
  })();
  return syncEnVuelo;
}
