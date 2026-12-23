// Acciones de compra de /pricing: recuperación de la orden de pago viva (usePaymentRecovery),
// reintento de una orden anulada, enlaces a login/registro que conservan el borrador y apertura
// del CheckoutModal. La selección y su cotización entran como entrada; el servidor siempre
// recalcula el importe del cobro.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { calcularTotalCentavos, type ModuloId } from '../../lib/subscriptions/catalog.ts';
import {
  guardarPedidoPendiente,
  type PedidoPendiente,
} from '../../lib/subscriptions/pendingOrder.ts';
import type { EquipoSuscripcion } from '../../lib/subscriptions/companyService.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';
import { SITE_TARGET, enlaceAbsoluto, guardarIntencionNavegacion } from '../../lib/siteOrigins.ts';
import type { ClasificacionCompra } from '../../../supabase/functions/_shared/purchaseType.ts';
import {
  clasificarOrdenAnulada,
  ordenConDatosConfiables,
  type PedidoPago,
} from './PricingOrderStatus.tsx';
import { rutaPedido } from './OrderHandoff.tsx';
import type { PurchaseQuote } from './purchaseQuote.ts';
import { usePaymentRecovery } from './usePaymentRecovery.ts';
import type { EfectivosSeleccion } from './usePricingDraft.ts';

/** Entrada del checkout de /pricing: URL, usuario y la selección cotizada por usePricingSelection. */
export interface EntradaCheckoutPricing {
  /** ?ref= y demás parámetros de la URL para recuperar/adoptar la orden viva. */
  searchParams: URLSearchParams;
  /** Usuario autenticado (id/email) o null para visitante. */
  user: { id: string; email?: string } | null;
  /** true mientras la sesión hidrata: la adopción de ?ref= espera. */
  authLoading: boolean;
  rows: SuscripcionRow[];
  /** Selección efectiva: módulos, período efectivo, modo y puestos. */
  efectivos: EfectivosSeleccion;
  /** Borrador restaurado → 'renovacion', si no 'nueva'; viaja en los enlaces a login/registro. */
  tipoEfectivo: PedidoPendiente['tipo'];
  /** Equipos leídos por módulo para enriquecer la clasificación de una orden anulada. */
  equipos: Partial<Record<ModuloId, EquipoSuscripcion>> | undefined;
  /** Cotización vigente (centavos de USD) de la selección actual. */
  cotizacion: PurchaseQuote;
  /** Clasificación de la compra actual (o null sin suscripciones activas). */
  clasificacion: ClasificacionCompra | null;
  /** Total cotizado en centavos de USD. */
  total: number;
  /** Aviso de tipo de compra especial (cambio de plan / ampliación prorrateada); '' si no aplica. */
  avisoTipo: string;
  /** Aviso de reducción de cupo o null; exige confirmación antes de pagar. */
  avisoReduccion: string | null;
  /** Checkbox «Entiendo el efecto» marcado. */
  confirmaReduccion: boolean;
  /** ¿app_precios confirmó el precio de todos los módulos seleccionados? */
  preciosConfirmados: boolean;
  /** ¿La consulta de suscripciones/equipo permite cotizar? */
  puedeCotizar: boolean;
  /** ¿Hay al menos un módulo seleccionado? */
  hayPago: boolean;
  /** ¿25+ puestos (venta negociada, sin checkout automático)? */
  negociado: boolean;
  /** Guarda el borrador de compra para visitante (enlace «Crear cuenta»). */
  guardarBorradorCuentaCon: (
    efectivos: EfectivosSeleccion,
    clasificacion: ClasificacionCompra | null,
    avisoTipo: string,
  ) => void;
}

/** Acciones de compra de /pricing: recuperación de la orden viva, reintento de anuladas, enlaces a login/registro y apertura del CheckoutModal.
 *  Separa navegación y estado del modal de la cotización; el servidor siempre recalcula el importe del cobro.
 *  Ej: visitante con Civil Flow mensual toca Pagar → guarda el borrador, marca intención y navega a /login. */
export function usePricingCheckout({
  searchParams,
  user,
  authLoading,
  rows,
  efectivos,
  tipoEfectivo,
  equipos,
  cotizacion,
  clasificacion,
  total,
  avisoTipo,
  avisoReduccion,
  confirmaReduccion,
  preciosConfirmados,
  puedeCotizar,
  hayPago,
  negociado,
  guardarBorradorCuentaCon,
}: EntradaCheckoutPricing) {
  const navigate = useNavigate();
  // ── Orden de pago viva (recuperación tras recarga / cierre de pestaña / ?ref=) ──
  // Identidad y adopción de referencia en usePaymentRecovery (M-07): una referencia nueva
  // no hereda módulos/período de otra orden de la misma cuenta.
  const { refPagoActiva, ordenActual, alAbrirCheckout, alResolverOrden, alDescartarOrden } =
    usePaymentRecovery(searchParams, user?.id ?? null, authLoading);
  const [pedido, setPedido] = useState<PedidoPago | null>(null);

  const datosOrdenActiva =
    ordenActual && ordenActual.referencia === refPagoActiva ? ordenActual : null;
  const clasificacionOrden =
    datosOrdenActiva && ordenConDatosConfiables(datosOrdenActiva)
      ? clasificarOrdenAnulada(datosOrdenActiva, rows, equipos)
      : null;
  // CTA solo con datos confiables Y sin reducción pendiente de confirmación: una reducción
  // exige el checkbox de la página, así que aquí no hay atajo (se reselecciona el pedido).
  const puedeReintentarAnulada = Boolean(
    clasificacionOrden &&
    !clasificacionOrden.requiereConfirmacionReduccion &&
    !clasificacionOrden.cambioPlanInvalido,
  );

  // El borrador vivo puede ser de otra compra y no se reutiliza; sin datos confiables no hay
  // CTA: hay que volver a seleccionar el pedido.
  /** «Intentar de nuevo» del estado anulada: relanza el checkout SOLO con los datos de la orden de la referencia activa.
   *  Ej: el servidor (crear-checkout) reutiliza la orden abierta del mismo intento. */
  const reintentarPagoAnulado = () => {
    const datos = ordenActual && ordenActual.referencia === refPagoActiva ? ordenActual : null;
    if (!user || !datos || !ordenConDatosConfiables(datos)) return;
    const clasificacionAnulada = clasificarOrdenAnulada(datos, rows, equipos);
    if (
      clasificacionAnulada.requiereConfirmacionReduccion ||
      clasificacionAnulada.cambioPlanInvalido
    )
      return;
    const puestosOrden = datos.modo === 'empresarial' ? datos.puestos : undefined;
    setPedido({
      modulos: datos.modulos,
      periodo: datos.periodo,
      puestos: puestosOrden,
      importeEsperadoCentavos: calcularTotalCentavos(datos.modulos, datos.periodo, puestosOrden),
      modo: clasificacionAnulada.modo,
      tipoCompra: clasificacionAnulada.tipoCompra,
    });
  };

  /** Enlace «Crear cuenta» (visitante): en www manda a la app con la selección en el hash; en app guarda el mismo borrador que pagar().
   *  Ej: tocar «Crear cuenta» con flow anual guarda el borrador y /register lo restaura al volver. */
  function alCrearCuenta(event: React.MouseEvent<HTMLAnchorElement>) {
    if (SITE_TARGET === 'www') {
      event.preventDefault();
      window.location.href = enlaceAbsoluto('app', rutaPedido('register', efectivos, tipoEfectivo));
      return;
    }
    guardarBorradorCuentaCon(efectivos, clasificacion, avisoTipo);
  }

  /** Inicia la compra: con sesión abre el modal de pago con el total cotizado en centavos de USD; sin sesión guarda el borrador y va a /login.
   *  No arranca si no hay selección, si es negociado (25+ puestos), sin precios confirmados en app_precios o con reducción de cupo sin confirmar. Ej: visitante toca Pagar → borrador guardado y ruta /login. */
  function pagar() {
    if (!hayPago || negociado || pedido) return;
    // Sin precios confirmados por la BD no se inicia cobro alguno (el botón ya está
    // deshabilitado; este guard cubre invocación por teclado/programática).
    if (!preciosConfirmados || !puedeCotizar) return;
    // La reducción de cupo exige la confirmación explícita (checkbox) — doble guard.
    if (avisoReduccion && !confirmaReduccion) return;
    if (SITE_TARGET === 'www') {
      window.location.href = enlaceAbsoluto('app', rutaPedido('login', efectivos, tipoEfectivo));
      return;
    }
    if (!user) {
      // Visitante: guarda el borrador ANTES de ir a login (o a crear cuenta) para que /pricing
      // restaure la selección al volver. La verdad del cobro la recalcula el server siempre.
      guardarPedidoPendiente({
        modulos: [...efectivos.seleccionEfectiva],
        periodo: efectivos.periodoEfectivo,
        modo: efectivos.modo,
        puestos: efectivos.modo === 'empresarial' ? efectivos.puestos : undefined,
        tipo: tipoEfectivo,
        ...(clasificacion ? { tipoCompra: clasificacion.tipoCompra } : {}),
        ...(avisoTipo ? { fechaEfectoAviso: new Date().toISOString() } : {}),
      });
      guardarIntencionNavegacion('/pricing');
      navigate('/login');
      return;
    }
    setPedido({
      modulos: [...efectivos.seleccionEfectiva],
      periodo: efectivos.periodoEfectivo,
      puestos: efectivos.modo === 'empresarial' ? efectivos.puestos : undefined,
      importeEsperadoCentavos: total,
      modo: cotizacion.modo ?? efectivos.modo,
      tipoCompra: cotizacion.tipoCompra ?? 'compra',
      ampliacionesEsperadas: cotizacion.ampliacionesEsperadas,
    });
  }

  return {
    refPagoActiva,
    ordenActual,
    alAbrirCheckout,
    alResolverOrden,
    alDescartarOrden,
    pedido,
    setPedido,
    puedeReintentarAnulada,
    reintentarPagoAnulado,
    alCrearCuenta,
    pagar,
  };
}
