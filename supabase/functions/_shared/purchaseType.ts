// Clasificación pura del tipo de compra (compra / renovación / ampliación / cambio de plan).
// Fuente única compartida entre el edge crear-checkout (Deno) y /pricing (Vite): garantiza que
// pantalla y servidor detecten exactamente el mismo tipo, los mismos puestos adicionales y el
// mismo prorrateo sin duplicar reglas a mano.
import type { ModuloId } from './precios-data.ts';
import { puestosDe, type AmpliacionModulo, type DesgloseOrden } from './pricing.ts';

/** Modalidad de venta persistida en app_pagos.modo. */
export type ModoCompra = 'individual' | 'empresarial';

/** Tipo de operación persistido en app_pagos.tipo_compra (CHECK de 20261203000004). */
export type TipoCompra = 'compra' | 'renovacion' | 'ampliacion' | 'cambio_plan';

/** Fila mínima de la licencia (suscripción) de la cuenta titular para clasificar el pedido (proyección de app_suscripciones).
 *  No habla de permisos de proyecto: solo módulo licenciado, estado, fin de vigencia (fecha_fin) y cupo (puestos). */
export interface SuscripcionVigente {
  modulo: ModuloId;
  estado: string;
  fecha_fin: string;
  puestos?: number | null;
}

/** Clasificación de UN módulo dentro de una orden. */
export interface DetalleTipoModulo {
  modulo: ModuloId;
  tipo: TipoCompra;
  /** Puestos pedidos en esta orden (en modalidad individual siempre 1). */
  puestosPedidos: number;
  /** Cupo actual de la suscripción vigente (0 si el módulo no está activo). */
  puestosActuales: number;
  /** Solo > 0 en 'ampliacion': puestos nuevos sobre el cupo actual (pedidos − actuales). */
  puestosAdicionales: number;
  /** Fecha de fin en formato ISO (estándar internacional de fecha) del tramo base vigente, o null. */
  fechaFinBase: string | null;
  /** true cuando el pedido reduce puestos de una suscripción empresarial activa. */
  reduceCupo: boolean;
  /** true cuando el módulo activo cambia entre individual ↔ empresarial. */
  cambiaModalidad: boolean;
}

/** Resultado consolidado de clasificar una orden completa (1 o más módulos). */
export interface ClasificacionCompra {
  modo: ModoCompra;
  /** Tipo consolidado de la orden para persistir en app_pagos.tipo_compra. */
  tipoCompra: TipoCompra;
  porModulo: Partial<Record<ModuloId, DetalleTipoModulo>>;
  detalles: DetalleTipoModulo[];
  /** true si al menos un módulo activo cambia entre individual ↔ empresarial. */
  esCambioPlan: boolean;
  /** true si algún módulo empresarial activo reduce cupo (exige confirmación explícita). */
  requiereConfirmacionReduccion: boolean;
  /** true cuando el cliente pidió 'cambio_plan' explícito sin ningún cambio de modalidad válido. */
  cambioPlanInvalido: boolean;
}

export function esModoCompra(v: unknown): v is ModoCompra {
  return v === 'individual' || v === 'empresarial';
}

export function esTipoCompra(v: unknown): v is TipoCompra {
  return v === 'compra' || v === 'renovacion' || v === 'ampliacion' || v === 'cambio_plan';
}

/**
 * Clasifica cada módulo de un pedido comparándolo contra las suscripciones activas del usuario:
 * sin fila activa → `compra`; activa con puestos ≤ actuales → `renovacion`; activa con puestos > actuales
 * → `ampliacion`; `cambio_plan` solo entra si el cliente lo pide explícitamente al cambiar individual ↔ empresarial.
 * Ej: flow activo con 3 puestos y pedido empresarial de 5 → `{ tipoCompra: 'ampliacion', puestosAdicionales: 2 }`.
 * @param entrada Módulos pedidos, modalidad opcional, puestos pedidos, suscripciones actuales y tipo solicitado.
 * @returns Clasificación por módulo, tipo consolidado y banderas de cambio de plan / reducción.
 */
export function clasificarCompra(entrada: {
  modulos: ModuloId[];
  modoSolicitado?: ModoCompra | null;
  puestos?: Record<string, number>;
  suscripciones: SuscripcionVigente[];
  tipoSolicitado?: TipoCompra | null;
  ahoraMs?: number;
}): ClasificacionCompra {
  const unicos = [...new Set(entrada.modulos)];
  const ahoraMs = entrada.ahoraMs ?? Date.now();
  const modo: ModoCompra = esModoCompra(entrada.modoSolicitado)
    ? entrada.modoSolicitado
    : unicos.some((m) => puestosDe(entrada.puestos, m) > 1)
      ? 'empresarial'
      : 'individual';

  const activas = new Map<ModuloId, SuscripcionVigente>();
  for (const s of entrada.suscripciones) {
    if (s.estado !== 'activa') continue;
    const finMs = Date.parse(s.fecha_fin);
    if (Number.isFinite(finMs) && finMs > ahoraMs) {
      activas.set(s.modulo, s);
    }
  }

  const porModulo: Partial<Record<ModuloId, DetalleTipoModulo>> = {};
  const detalles: DetalleTipoModulo[] = [];

  for (const modulo of unicos) {
    const sub = activas.get(modulo);
    const puestosPedidos = modo === 'individual' ? 1 : puestosDe(entrada.puestos, modulo);

    if (!sub) {
      const detalle: DetalleTipoModulo = {
        modulo,
        tipo: 'compra',
        puestosPedidos,
        puestosActuales: 0,
        puestosAdicionales: 0,
        fechaFinBase: null,
        reduceCupo: false,
        cambiaModalidad: false,
      };
      porModulo[modulo] = detalle;
      detalles.push(detalle);
      continue;
    }

    const puestosActuales =
      typeof sub.puestos === 'number' && Number.isFinite(sub.puestos) && sub.puestos >= 1
        ? Math.floor(sub.puestos)
        : 1;
    const modoActual: ModoCompra = puestosActuales > 1 ? 'empresarial' : 'individual';
    const cambiaModalidad = modo !== modoActual;
    const reduceCupo = puestosActuales > 1 && puestosPedidos < puestosActuales;

    let tipo: TipoCompra;
    let puestosAdicionales = 0;
    if (entrada.tipoSolicitado === 'cambio_plan' && cambiaModalidad) {
      tipo = 'cambio_plan';
    } else if (puestosPedidos > puestosActuales) {
      tipo = 'ampliacion';
      puestosAdicionales = puestosPedidos - puestosActuales;
    } else {
      tipo = 'renovacion';
    }

    const detalle: DetalleTipoModulo = {
      modulo,
      tipo,
      puestosPedidos,
      puestosActuales,
      puestosAdicionales,
      fechaFinBase: sub.fecha_fin,
      reduceCupo,
      cambiaModalidad,
    };
    porModulo[modulo] = detalle;
    detalles.push(detalle);
  }

  const hayCambioPlan = detalles.some((d) => d.tipo === 'cambio_plan');
  const hayAmpliacion = detalles.some((d) => d.tipo === 'ampliacion');
  const hayRenovacion = detalles.some((d) => d.tipo === 'renovacion');
  const tipoCompra: TipoCompra = hayCambioPlan
    ? 'cambio_plan'
    : hayAmpliacion
      ? 'ampliacion'
      : hayRenovacion
        ? 'renovacion'
        : 'compra';

  const cambioPlanInvalido =
    entrada.tipoSolicitado === 'cambio_plan' && !detalles.some((d) => d.cambiaModalidad);

  return {
    modo,
    tipoCompra,
    porModulo,
    detalles,
    esCambioPlan: detalles.some((d) => d.cambiaModalidad),
    requiereConfirmacionReduccion: detalles.some((d) => d.reduceCupo),
    cambioPlanInvalido,
  };
}

/**
 * Extrae el mapa de ampliaciones prorrateables desde una clasificación para pasarlo al cotizador.
 * Ej: orden con flow en ampliación (+2 puestos hasta 2027-01-01) → `{ flow: { puestosAdicionales: 2, fechaFinBaseISO: '2027-01-01' } }`.
 * @param clasificacion Resultado de `clasificarCompra`.
 * @returns Mapa por módulo solo para los módulos clasificados como `'ampliacion'`.
 */
export function ampliacionesDe(
  clasificacion: ClasificacionCompra,
): Partial<Record<ModuloId, AmpliacionModulo>> {
  const mapa: Partial<Record<ModuloId, AmpliacionModulo>> = {};
  for (const d of clasificacion.detalles) {
    if (d.tipo === 'ampliacion' && d.puestosAdicionales > 0) {
      mapa[d.modulo] = {
        puestosAdicionales: d.puestosAdicionales,
        fechaFinBaseISO: d.fechaFinBase,
      };
    }
  }
  return mapa;
}

/** Alcance ACEPTADO de un módulo: lo que la cuenta vio y aceptó al pagar (cupo, fecha y fin cotizados).
 *  Lo sella el edge en app_pagos.alcance y lo aplica o valida la Base de Datos (BD) al activar: si la vigencia real ya no cuadra con lo aceptado, la orden va a revisión en vez de activar con otro alcance. */
export interface AlcanceModulo {
  tipo: TipoCompra;
  cupoBase: number;
  incremento: number;
  cupoObjetivo: number;
  fechaEfecto: string;
  finCotizado: string | null;
  importeCentavos: number;
  moneda: string;
  entorno: 'sandbox' | 'production';
}

/** Alcance de la orden completa, por módulo. `version` permite evolucionar la forma guardada del alcance aceptado. */
export interface AlcanceOrden {
  version: 1;
  modulos: Partial<Record<ModuloId, AlcanceModulo>>;
}

/**
 * Construye el alcance aceptado desde la clasificación y el desglose de precio.
 * Ej: flow en ampliación de 3→5 puestos hasta 2027-01-01 → { tipo:'ampliacion',
 * cupoBase:3, incremento:2, cupoObjetivo:5, finCotizado:'2027-01-01', … }.
 * @param clasificacion Resultado de `clasificarCompra` (una entrada por módulo).
 * @param desglose Desglose del total (subtotal por módulo ya prorrateado).
 * @param entorno Entorno de pasarela de la orden ('sandbox' | 'production').
 * @param ahoraISO Instante de efecto aceptado (por defecto, ahora).
 * @returns Alcance aceptado versionado, listo para sellar en la orden antes del cobro.
 */
export function alcanceDe(
  clasificacion: ClasificacionCompra,
  desglose: DesgloseOrden,
  entorno: 'sandbox' | 'production',
  ahoraISO: string = new Date().toISOString(),
): AlcanceOrden {
  const modulos: Partial<Record<ModuloId, AlcanceModulo>> = {};
  for (const detalle of clasificacion.detalles) {
    const item = desglose.modulos.find((m) => m.modulo === detalle.modulo);
    modulos[detalle.modulo] = {
      tipo: detalle.tipo,
      cupoBase: detalle.puestosActuales,
      incremento: detalle.tipo === 'ampliacion' ? detalle.puestosAdicionales : 0,
      cupoObjetivo: detalle.puestosPedidos,
      fechaEfecto: ahoraISO,
      finCotizado: detalle.tipo === 'ampliacion' ? detalle.fechaFinBase : null,
      importeCentavos: item?.subtotalCentavos ?? 0,
      moneda: desglose.moneda,
      entorno,
    };
  }
  return { version: 1, modulos };
}
