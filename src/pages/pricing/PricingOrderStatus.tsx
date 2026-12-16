// Presentación del resultado/estado de la orden viva en /pricing: el banner EstadoPago
// (verificación/sondeo) y los avisos de estado de la compra que van debajo de él. El dueño
// de la orden sigue siendo PricingPage: reintentarPagoAnulado y la confirmación de reducción
// viven SOLO allí; aquí solo se pinta lo ya decidido y se clasifica la orden anulada.
import { Link } from 'react-router';
import EstadoPago from '../../components/subscriptions/EstadoPago.tsx';
import {
  CATALOGO,
  type ModuloId,
  type Periodo,
  type PuestosPorModulo,
} from '../../lib/subscriptions/catalog.ts';
import { type EquipoSuscripcion } from '../../lib/subscriptions/companyService.ts';
import type { PagoGuardado } from '../../lib/subscriptions/pendingPayment.ts';
import {
  fechaVencimiento,
  type SuscripcionRow,
} from '../../lib/subscriptions/subscriptionsService.ts';
import type { PurchaseQuote } from './purchaseQuote.ts';
import {
  clasificarCompra,
  type ClasificacionCompra,
} from '../../../supabase/functions/_shared/purchaseType.ts';

// Individual basta con su modalidad; empresarial exige puestos válidos (enteros ≥ 1) en TODOS
// sus módulos: una orden vieja sin `modo`, o empresarial sin `puestos`, reabriría el checkout
// por 1 puesto — queda fuera.
/** ¿La orden guardada trae los datos confiables para reintentar sin teclear nada?
 *  Ej: { modo: 'empresarial', puestos: { flow: 3 } } → true; { modo: 'empresarial' } → false. */
export function ordenConDatosConfiables(datos: PagoGuardado): boolean {
  if (datos.modulos.length === 0) return false;
  if (datos.modo === 'individual') return true;
  if (datos.modo !== 'empresarial') return false;
  return datos.modulos.every((m) => {
    const n = datos.puestos?.[m];
    return typeof n === 'number' && Number.isFinite(n) && Math.floor(n) >= 1;
  });
}

// H-09: antes se pasaba el `modo` actual + `puestos: undefined` y una orden empresarial se
// reabría por 1 puesto saltándose la confirmación de reducción.
/** Clasifica la orden anulada con SUS propios modo/puestos guardados, enriqueciendo las filas con el equipo leído como en la clasificación normal.
 *  Ej: orden empresarial guardada con 3 puestos → se clasifica con 3, no con los de la página. */
export function clasificarOrdenAnulada(
  datos: PagoGuardado,
  rows: SuscripcionRow[],
  equipos: Partial<Record<ModuloId, EquipoSuscripcion>> | undefined,
): ClasificacionCompra {
  const suscripciones = rows.map((fila) => {
    const equipo = equipos?.[fila.modulo];
    if (!equipo) return fila;
    return { ...fila, puestos: equipo.cupo, fecha_fin: equipo.fin_ampliacion ?? fila.fecha_fin };
  });
  const entrada = {
    modulos: datos.modulos,
    modoSolicitado: datos.modo,
    puestos: datos.modo === 'empresarial' ? (datos.puestos as Record<string, number>) : undefined,
    suscripciones,
  } as const;
  const base = clasificarCompra(entrada);
  return base.esCambioPlan ? clasificarCompra({ ...entrada, tipoSolicitado: 'cambio_plan' }) : base;
}

/** Aviso de CAMBIO DE PLAN (efecto hoy) si algún módulo activo cruza individual↔empresarial,
 *  o de AMPLIACIÓN (prorrateada hasta el fin del tramo base) si sube cupo.
 *  Ej: avisoTipo cambio_plan de flow → «Cambio de plan para Civil Flow: …». */
export function textoAvisoTipo(cotizacion: PurchaseQuote): string {
  const aviso = cotizacion.avisoTipo;
  if (!aviso) return '';
  const nombre = CATALOGO.find((c) => c.id === aviso.modulo)?.nombre ?? aviso.modulo;
  if (aviso.tipo === 'cambio_plan') {
    return `Cambio de plan para ${nombre}: el nuevo plan comienza al aprobarse el pago por el período completo y reemplaza el anterior; los días restantes del plan actual no se suman.`;
  }
  return `Ampliación de ${nombre} de ${aviso.puestosActuales} a ${aviso.puestosPedidos} puestos. Pagas los puestos adicionales hasta el ${fechaVencimiento(aviso.fechaFinBase)}.`;
}

// Los miembros con la asignación más nueva quedan fuera primero (los demás pasan a solo
// lectura/sin asiento); el aviso lista los excedentes por módulo.
/** Aviso y bloqueo por reducción de cupo: bajar puestos de una suscripción empresarial activa recorta asientos hoy; exige el checkbox «Entiendo el efecto» antes de habilitar Pagar.
 *  Ej: cambio de plan a individual con miembros de más → aviso con los excedentes y Pagar bloqueado hasta confirmar. */
export function textoAvisoReduccion(cotizacion: PurchaseQuote): string | null {
  if (cotizacion.reducciones.length === 0) return null;
  const resumen = cotizacion.reducciones.map(({ modulo, excedentes }) => {
    const nombre = CATALOGO.find((c) => c.id === modulo)?.nombre ?? modulo;
    return `${nombre}: ${excedentes} ${excedentes === 1 ? 'miembro quedará' : 'miembros quedarán'} sin puesto por cupo`;
  });
  return `${resumen.join('. ')}. El cambio se aplica al aprobarse el pago. Los miembros asignados más recientemente pierden acceso primero.`;
}

/** Pedido que abre el checkout de Paddle: selección, total esperado en centavos de USD y clasificación.
 *  Ej: reintentar una anulada empresarial → puestos guardados de la orden, no los de la página. */
export interface PedidoPago {
  modulos: ModuloId[];
  periodo: Periodo;
  puestos?: PuestosPorModulo;
  importeEsperadoCentavos: number;
  modo: 'individual' | 'empresarial';
  tipoCompra: ClasificacionCompra['tipoCompra'];
  ampliacionesEsperadas?: { modulo: ModuloId; cupo: number; fin: string }[];
}

/** Props del estado de la orden: referencia viva, orden local y callbacks del dueño (PricingPage). */
export interface PricingOrderStatusProps {
  /** Referencia efectiva (?ref= o guardada); sin referencia no se pinta el banner. */
  referencia: string | null;
  /** Orden local de esa referencia (null si no corresponde). */
  orden: PagoGuardado | null;
  onResuelta: () => void;
  onDescartar: () => void;
  /** Reintento SOLO con datos confiables de la orden activa (lo decide PricingPage): ausente = sin CTA. */
  onReintentar?: () => void;
  /** Aviso de borrador recuperado tras login/registro ('' = ninguno). */
  avisoRecuperacion?: string;
  /** Aviso de tipo de compra especial (cambio de plan / ampliación prorrateada). */
  avisoTipo?: string;
}

/** Banner del estado del pago y avisos de la compra en /pricing: verificación + sondeo con guard (EstadoPago) y textos de estado ya calculados por la página.
 *  Ej: ?ref=X tras pagar → «¡Pago aprobado!» con «Activo hasta …»; al recargar, el mismo banner sin ?ref=. */
export default function PricingOrderStatus({
  referencia,
  orden,
  onResuelta,
  onDescartar,
  onReintentar,
  avisoRecuperacion = '',
  avisoTipo = '',
}: PricingOrderStatusProps) {
  return (
    <>
      {/* Banner del estado del pago (verificación + sondeo con guard): pendiente con spinner
          y referencia, aprobado con «Activo hasta», revisión, anulada con «Intentar de
          nuevo», o ERROR reintentable si la consulta falla. La referencia efectiva sale del
          URL (?ref=) o de la orden guardada localmente. */}
      {referencia && (
        <EstadoPago
          /* key por referencia (F3): remontar limpio al cambiar de orden — fase, líneas,
             intentos y guarda en vuelo NO se heredan de la orden anterior. */
          key={referencia}
          referencia={referencia}
          orden={orden}
          onResuelta={onResuelta}
          onDescartar={onDescartar}
          /* Reintento SOLO con datos confiables de la orden activa (modo/puestos guardados,
             sin reducción por confirmar): con módulos desconocidos o datos viejos no hay
             CTA y se pide reseleccionar el pedido en la página. */
          onReintentar={onReintentar}
        />
      )}
      {/* Borrador de compra restaurado tras volver de login/registro. */}
      {avisoRecuperacion && (
        <p role="status" className="pricing-aviso max-w-4xl mx-auto mb-8 text-center">
          {avisoRecuperacion}
        </p>
      )}
      {/* Aviso de tipo de compra especial (cambio de plan con efecto hoy / ampliación
          prorrateada): lo calcula la clasificación cliente con la lógica del server. */}
      {avisoTipo && (
        <p role="status" className="pricing-aviso max-w-4xl mx-auto mb-8 text-center">
          <strong>{avisoTipo}</strong>
        </p>
      )}
    </>
  );
}

/** Props de los avisos de equipo/ampliación que van tras el resumen de compra. */
export interface PricingEquipoAvisosProps {
  /** true si no se pudo verificar cupo/vigencia (filas o equipo con fallo). */
  errorEquipo: boolean;
  /** Reintenta filas y consulta de equipo, en ese orden. */
  onReintentarConsultaEquipo: () => void;
  /** true si se pidió ampliar un módulo sin plan vigente. */
  mostrarAmpliarSinPlan: boolean;
  moduloAmpliar?: ModuloId;
}

/** Avisos de estado de la compra tras el resumen: cupo no verificado (reintentable) y ampliar sin plan vigente.
 *  Ej: error de red al leer el equipo → alerta con «Reintentar» bajo el resumen. */
export function PricingEquipoAvisos({
  errorEquipo,
  onReintentarConsultaEquipo,
  mostrarAmpliarSinPlan,
  moduloAmpliar,
}: PricingEquipoAvisosProps) {
  return (
    <>
      {errorEquipo && (
        <p role="alert" className="pricing-aviso">
          No pudimos verificar el cupo y la vigencia para esta compra.{' '}
          <button type="button" onClick={onReintentarConsultaEquipo}>
            Reintentar
          </button>
        </p>
      )}
      {mostrarAmpliarSinPlan && moduloAmpliar && (
        <p role="status" className="pricing-aviso">
          Este módulo necesita un plan vigente para ampliar puestos.{' '}
          <Link to={`/pricing?modulo=${moduloAmpliar}&tipo=renovacion`}>Renovar plan</Link>
        </p>
      )}
    </>
  );
}
