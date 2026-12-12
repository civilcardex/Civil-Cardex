// Los precios entran por la entrada y el instante va inyectado (`ahoraMs`; sin él, el actual):
// sin estado global. La página conserva navegación, efectos y textos; aquí solo salen el
// desglose con la misma matemática del servidor (clasificarCompra + descuentos del catálogo +
// prorrateo de ampliaciones), el total y las decisiones de aviso (ampliación/cambio de plan/reducción).
/** Cotización pura de una compra en /pricing: clasifica el pedido contra las suscripciones vigentes y calcula el total en centavos de USD (dólares estadounidenses).
 *  Ej: manage activo con 3 puestos hasta dentro de 15 días y pedido de 5 → total 2125 centavos. */
import {
  CATALOGO,
  descuentoAplicado,
  descuentoPorPuestos,
  precioDePeriodo,
  type EstadoPrecios,
  type ModuloId,
  type Periodo,
  type PuestosPorModulo,
} from '../../lib/subscriptions/catalog.ts';
import { cotizarAmpliacion } from '../../lib/subscriptions/cotizacionCliente.ts';
import {
  ampliacionesDe,
  clasificarCompra,
  type ClasificacionCompra,
  type ModoCompra,
  type SuscripcionVigente,
  type TipoCompra,
} from '../../../supabase/functions/_shared/purchaseType.ts';

/** Equipo mínimo para cotizar: cupo efectivo, fin de la ampliación en curso y miembros (solo cuenta). */
export interface EquipoCotizable {
  cupo: number;
  fin_ampliacion?: string | null;
  miembros: readonly unknown[];
}

/** Entrada completa de la cotización; `ahoraMs` inyectado fija el reloj (tests) — si falta, se usa el instante actual, como en clasificarCompra. */
export interface PurchaseQuoteInput {
  modulos: ModuloId[];
  periodo: Periodo;
  modo: ModoCompra;
  puestos?: PuestosPorModulo;
  suscripciones: SuscripcionVigente[];
  equipos?: Partial<Record<ModuloId, EquipoCotizable>>;
  precios: EstadoPrecios;
  solicitudAmpliar?: boolean;
  ahoraMs?: number;
}

/** Renglón del desglose por módulo: precio unitario efectivo (prorrateado si amplía) y cantidad cobrada. */
export interface DesgloseModuloQuote {
  modulo: ModuloId;
  tipo: TipoCompra;
  puestosPedidos: number;
  puestosActuales: number;
  puestosAdicionales: number;
  fechaFinBase: string | null;
  reduceCupo: boolean;
  cambiaModalidad: boolean;
  precioUnitarioCentavos: number;
  cantidadCobrada: number;
  subtotalCentavos: number;
}

/** Decisión que dispara el aviso de tipo: cambio de plan (efecto hoy) o ampliación prorrateada. */
export type AvisoTipoQuote =
  | { tipo: 'cambio_plan'; modulo: ModuloId }
  | {
      tipo: 'ampliacion';
      modulo: ModuloId;
      puestosActuales: number;
      puestosPedidos: number;
      fechaFinBase: string;
    }
  | null;

/** Decisión de reducción de cupo por módulo, con los miembros que quedarían sin puesto. */
export interface ReduccionQuote {
  modulo: ModuloId;
  puestosPedidos: number;
  excedentes: number;
}

/** Resultado de cotizar: clasificación, desglose, total en centavos y decisiones de aviso. */
export interface PurchaseQuote {
  clasificacion: ClasificacionCompra | null;
  modulos: DesgloseModuloQuote[];
  totalCentavos: number;
  modo: ModoCompra | null;
  tipoCompra: TipoCompra | null;
  preciosConfirmados: boolean;
  descuentoBase: number;
  descuentoVolumen: number;
  avisoTipo: AvisoTipoQuote;
  reducciones: ReduccionQuote[];
  requiereConfirmacionReduccion: boolean;
  ampliacionesEsperadas: { modulo: ModuloId; cupo: number; fin: string }[] | undefined;
}

/** Precio vigente de un módulo desde la ENTRADA: confirmado por la BD si el estado lo avala; si no, el literal de referencia (mismo orden que precioVigenteDe en catalog.ts). */
function precioVigenteEntrada(id: ModuloId, periodo: Periodo, precios: EstadoPrecios): number {
  const modulo = CATALOGO.find((c) => c.id === id);
  if (!modulo) return 0;
  if (precios.estado !== 'confirmado') return precioDePeriodo(modulo, periodo);
  const bd = precios.precios[id]?.[periodo];
  return typeof bd === 'number' && Number.isFinite(bd) && bd > 0
    ? bd
    : precioDePeriodo(modulo, periodo);
}

/** Unitario de una ampliación: prorrateado a los días restantes del tramo base al instante inyectado; sin fecha válida, período completo (misma regla que precioUnitarioOrden). */
function precioUnitarioCotizado(
  unitarioPeriodoCentavos: number,
  periodo: Periodo,
  fechaFinBaseISO: string | null,
  ahoraISO: string,
): number {
  if (!fechaFinBaseISO) return unitarioPeriodoCentavos;
  const prorrateado = cotizarAmpliacion(
    unitarioPeriodoCentavos,
    periodo,
    fechaFinBaseISO,
    ahoraISO,
  );
  return prorrateado !== null ? prorrateado : unitarioPeriodoCentavos;
}

/**
 * Cotiza el pedido completo sin efectos: misma clasificación y mismos centavos que calculaba
 * PricingSuscripciones en línea. Ej: dos módulos anuales individuales → 40500 centavos.
 * @param entrada Selección, período, modo, puestos, suscripciones, equipos, estado de precios e instante.
 * @returns Desglose por módulo, total en centavos, tipo/modo y decisiones de aviso.
 */
export function purchaseQuote(entrada: PurchaseQuoteInput): PurchaseQuote {
  const ahoraMs = entrada.ahoraMs ?? Date.now();
  const preciosConfirmados = entrada.precios.estado === 'confirmado';
  if (entrada.modulos.length === 0) {
    return {
      clasificacion: null,
      modulos: [],
      totalCentavos: 0,
      modo: null,
      tipoCompra: null,
      preciosConfirmados,
      descuentoBase: 0,
      descuentoVolumen: 0,
      avisoTipo: null,
      reducciones: [],
      requiereConfirmacionReduccion: false,
      ampliacionesEsperadas: undefined,
    };
  }

  // El equipo leído manda sobre la fila: cupo efectivo y fin de la ampliación en curso.
  const suscripciones = entrada.suscripciones.map((fila) => {
    const equipo = entrada.equipos?.[fila.modulo];
    if (!equipo) return fila;
    return { ...fila, puestos: equipo.cupo, fecha_fin: equipo.fin_ampliacion ?? fila.fecha_fin };
  });
  const baseEntrada = {
    modulos: entrada.modulos,
    modoSolicitado: entrada.modo,
    puestos:
      entrada.modo === 'empresarial'
        ? (entrada.puestos as Record<string, number> | undefined)
        : undefined,
    suscripciones,
    ahoraMs,
  };
  let clasificacion = clasificarCompra(baseEntrada);
  // Segunda pasada: si algún módulo activo CRUZA individual↔empresarial, se MARCA cambio_plan
  // (salvo la entrada de ampliación pedida, que conserva su tipo prorrateado).
  if (
    clasificacion.esCambioPlan &&
    !(entrada.solicitudAmpliar && clasificacion.tipoCompra === 'ampliacion')
  ) {
    clasificacion = clasificarCompra({ ...baseEntrada, tipoSolicitado: 'cambio_plan' });
  }

  const ampliaciones = ampliacionesDe(clasificacion);
  const hayAmpliacion = Object.keys(ampliaciones).length > 0;
  const unicos = [...new Set(entrada.modulos)];
  const ahoraISO = new Date(ahoraMs).toISOString();

  const modulos: DesgloseModuloQuote[] = clasificacion.detalles.map((detalle) => {
    const amp = ampliaciones[detalle.modulo];
    const unitarioPeriodo = precioVigenteEntrada(detalle.modulo, entrada.periodo, entrada.precios);
    const precioUnitarioCentavos = amp
      ? precioUnitarioCotizado(unitarioPeriodo, entrada.periodo, amp.fechaFinBaseISO, ahoraISO)
      : unitarioPeriodo;
    // Con ampliación en la orden, el resto cobra 1 unidad; sin ella, los puestos pedidos de cada módulo.
    const cantidadCobrada = hayAmpliacion
      ? amp
        ? Math.max(1, amp.puestosAdicionales)
        : 1
      : detalle.puestosPedidos;
    return {
      modulo: detalle.modulo,
      tipo: detalle.tipo,
      puestosPedidos: detalle.puestosPedidos,
      puestosActuales: detalle.puestosActuales,
      puestosAdicionales: detalle.puestosAdicionales,
      fechaFinBase: detalle.fechaFinBase,
      reduceCupo: detalle.reduceCupo,
      cambiaModalidad: detalle.cambiaModalidad,
      precioUnitarioCentavos,
      cantidadCobrada,
      subtotalCentavos: precioUnitarioCentavos * cantidadCobrada,
    };
  });

  const bruto = modulos.reduce((s, m) => s + m.subtotalCentavos, 0);
  const descuentoBase = descuentoAplicado(unicos, entrada.periodo);
  let descuentoVolumen: number;
  if (!hayAmpliacion) {
    // Sin prorrateo el volumen se calcula sobre los puestos cobrados (como calcularTotalCentavos).
    const totalPuestos = modulos.reduce((s, m) => s + m.cantidadCobrada, 0);
    descuentoVolumen = descuentoPorPuestos(totalPuestos) ?? 0;
  } else {
    const totalPuestosOrden = unicos.reduce(
      (s, id) => s + (entrada.modo === 'empresarial' ? (entrada.puestos?.[id] ?? 1) : 1),
      0,
    );
    descuentoVolumen =
      entrada.modo === 'empresarial' ? (descuentoPorPuestos(totalPuestosOrden) ?? 0) : 0;
  }
  const totalCentavos = Math.round(bruto * (1 - descuentoBase) * (1 - descuentoVolumen));

  // Aviso de tipo: el cambio de plan gana; si no, la primera ampliación con fecha base conocida.
  let avisoTipo: AvisoTipoQuote = null;
  const cambio = clasificacion.detalles.find((d) => d.tipo === 'cambio_plan');
  if (cambio) {
    avisoTipo = { tipo: 'cambio_plan', modulo: cambio.modulo };
  } else {
    const amp = clasificacion.detalles.find((d) => d.tipo === 'ampliacion');
    if (amp && amp.fechaFinBase) {
      avisoTipo = {
        tipo: 'ampliacion',
        modulo: amp.modulo,
        puestosActuales: amp.puestosActuales,
        puestosPedidos: amp.puestosPedidos,
        fechaFinBase: amp.fechaFinBase,
      };
    }
  }

  const reducciones: ReduccionQuote[] = clasificacion.detalles
    .filter((d) => d.reduceCupo)
    .map((d) => {
      const equipo = entrada.equipos?.[d.modulo];
      const excedentes = equipo ? Math.max(0, equipo.miembros.length - (d.puestosPedidos - 1)) : 0;
      return { modulo: d.modulo, puestosPedidos: d.puestosPedidos, excedentes };
    });

  // Copia antes de ordenar: el orden de `detalles` queda intacto para el resto de la página.
  const ampliacionesEsperadas = [...clasificacion.detalles]
    .filter((detalle) => detalle.tipo === 'ampliacion')
    .sort((a, b) => a.modulo.localeCompare(b.modulo))
    .flatMap(({ modulo, puestosActuales, fechaFinBase }) =>
      fechaFinBase ? [{ modulo, cupo: puestosActuales, fin: fechaFinBase }] : [],
    );

  return {
    clasificacion,
    modulos,
    totalCentavos,
    modo: clasificacion.modo,
    tipoCompra: clasificacion.tipoCompra,
    preciosConfirmados,
    descuentoBase,
    descuentoVolumen,
    avisoTipo,
    reducciones,
    requiereConfirmacionReduccion: clasificacion.requiereConfirmacionReduccion,
    ampliacionesEsperadas,
  };
}
