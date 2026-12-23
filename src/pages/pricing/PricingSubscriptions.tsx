// Sección de suscripciones de /pricing: compone la selección (usePricingSelection) y el
// checkout (usePricingCheckout) y pinta héroe, tarjetas, resumen, avisos de equipo, modal de
// pago y FAQ. El JSX es el que vivía inline en PricingPage, sin cambios de texto ni estilo.
import { useMemo, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import Navbar from '../../components/Navbar.tsx';
import CheckoutModal from '../../components/subscriptions/CheckoutModal.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { usePageMeta } from '../../hooks/usePageMeta.ts';
import { useSuscripciones } from '../../hooks/useSubscriptions.ts';
import { limpiarPedidoPendiente } from '../../lib/subscriptions/pendingOrder.ts';
import { metaDeRuta } from '../../seo/routeMeta.ts';
import { MODULES_DATA, PAISES_PROYECTO_TEXTO } from '../moduleData.ts';
import PricingFaq from './PricingFaq.tsx';
import PricingHero from './PricingHero.tsx';
import PricingOrderStatus, { PricingEquipoAvisos } from './PricingOrderStatus.tsx';
import { PricingPlans, PricingResumen } from './PricingPlans.tsx';
import { usePricingCheckout } from './usePricingCheckout.ts';
import { usePricingSelection } from './usePricingSelection.ts';

/** Props de la sección de suscripciones: aviso del enlace de pago Paddle ya decidido por PricingPage. */
export interface PricingSubscriptionsProps {
  /** Aviso «No pudimos abrir el enlace de pago de Paddle…» o valor falsy si no aplica. */
  avisoEnlace: ReactNode;
}

/** Contenido real de /pricing con suscripciones activas: selección de módulos y puestos con descuentos, banner del estado del pago y borrador de compra que sobrevive al viaje a login/registro.
 *  Ej: /pricing?ref=X tras pagar muestra «¡Pago aprobado!» con «Activo hasta …»; al recargar, el mismo banner sin ?ref=. */
export default function PricingSubscriptions({ avisoEnlace }: PricingSubscriptionsProps) {
  usePageMeta(metaDeRuta('/pricing')?.title, metaDeRuta('/pricing')?.description);
  const { user, loading: authLoading } = useAuth();
  const { rows, loading, errorFilas, reintentar } = useSuscripciones();
  const location = useLocation();
  /** ?modulo / ?tipo / ?ref: se parsea UNA vez por cambio de URL en vez de 7 veces por render. */
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);

  // Borrador + parámetros URL, equipo, precios y cotización (en ese orden de efectos).
  const seleccion = usePricingSelection({
    searchParams,
    rows,
    userId: user?.id ?? null,
    loading,
    errorFilas,
  });
  const {
    seleccionEfectiva,
    periodoEfectivo,
    modo,
    puestos,
    vigente,
    avisoRecuperacion,
    setAvisoRecuperacion,
    setPuestos,
    equipos,
    filaAmpliar,
    moduloAmpliar,
    reintentarEquipo,
    preciosConfirmados,
    confirmaReduccion,
    setConfirmaReduccion,
    puedeCotizar,
    cotizacion,
    clasificacion,
    total,
    avisoTipo,
    avisoReduccion,
    efectivos,
    totalPuestos,
    negociado,
    dtoVolumen,
    descPct,
    hayPago,
    conservarSeleccionInicial,
    toggle,
    cambiarPeriodo,
    cambiarModo,
  } = seleccion;

  // Recuperación de la orden viva, reintento de anuladas, enlaces de acceso y checkout.
  const {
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
  } = usePricingCheckout({
    searchParams,
    user,
    authLoading,
    rows,
    efectivos,
    tipoEfectivo: seleccion.tipoEfectivo,
    equipos: equipos?.equipos,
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
    guardarBorradorCuentaCon: seleccion.guardarBorradorCuentaCon,
  });

  const modulosProx = useMemo(
    () => (['structure', 'terrain', 'roads'] as const).map((id) => MODULES_DATA[id]?.title ?? id),
    [],
  );

  return (
    <div className="landing-root pricing-root">
      <Navbar />
      <main className="container mx-auto px-6 lg:px-8 py-24 pt-28">
        {avisoEnlace}
        <PricingOrderStatus
          referencia={refPagoActiva}
          orden={ordenActual?.referencia === refPagoActiva ? ordenActual : null}
          onResuelta={alResolverOrden}
          onDescartar={alDescartarOrden}
          onReintentar={puedeReintentarAnulada ? reintentarPagoAnulado : undefined}
          avisoRecuperacion={avisoRecuperacion}
          avisoTipo={avisoTipo}
        />
        {/* Encabezado */}
        <PricingHero
          modo={modo}
          setModo={cambiarModo}
          periodo={periodoEfectivo}
          setPeriodo={cambiarPeriodo}
        />
        <p className="text-center text-sm text-on-surface-variant max-w-xl mx-auto mb-8">
          Civil Flow y Civil Manager admiten proyectos en {PAISES_PROYECTO_TEXTO}.
        </p>

        {/* Tarjetas de módulo */}
        <PricingPlans
          periodo={periodoEfectivo}
          seleccion={seleccionEfectiva}
          loading={loading}
          toggle={toggle}
          empresarial={modo === 'empresarial'}
          puestos={puestos}
          onPuestos={(id, n) => {
            conservarSeleccionInicial();
            setPuestos((pr) => ({ ...pr, [id]: n }));
          }}
          vigente={vigente}
          tiposPorModulo={clasificacion?.porModulo}
        />

        {/* Resumen + compra */}
        <PricingResumen
          seleccion={seleccionEfectiva}
          empresarial={modo === 'empresarial'}
          puestos={puestos}
          periodo={periodoEfectivo}
          descPct={descPct}
          dtoVolumen={dtoVolumen}
          totalPuestos={totalPuestos}
          total={total}
          negociado={negociado}
          hayPago={hayPago}
          abriendoCheckout={pedido !== null}
          preciosConfirmados={preciosConfirmados && puedeCotizar}
          alCrearCuenta={alCrearCuenta}
          user={user}
          pagar={pagar}
          vigente={vigente}
          tiposPorModulo={clasificacion?.porModulo}
          avisoReduccion={avisoReduccion}
          confirmaReduccion={confirmaReduccion}
          onConfirmaReduccion={setConfirmaReduccion}
        />
        <PricingEquipoAvisos
          errorEquipo={Boolean(user && (errorFilas || equipos?.fallida))}
          onReintentarConsultaEquipo={() => {
            reintentar();
            reintentarEquipo();
          }}
          mostrarAmpliarSinPlan={Boolean(
            user && moduloAmpliar && !loading && !errorFilas && !filaAmpliar,
          )}
          moduloAmpliar={moduloAmpliar}
        />

        {pedido && (
          <CheckoutModal
            open
            onClose={() => setPedido(null)}
            onCupoCambiado={() => {
              reintentar?.();
              reintentarEquipo();
            }}
            onExitoso={({ referencia }) => {
              // El checkout ABRIÓ: la orden queda registrada localmente (el banner sobrevive
              // recargas/cierres) y el borrador deja de ser necesario.
              alAbrirCheckout({
                referencia,
                // H-09: se persiste lo que el checkout ABRIÓ (`pedido`: en un reintento la
                // selección viva de la página puede ser de otra compra), con su modo/puestos
                // para que un reintentar posterior conserve la orden empresarial intacta.
                modulos: pedido?.modulos ?? [...seleccionEfectiva],
                periodo: pedido?.periodo ?? periodoEfectivo,
                modo: pedido?.modo ?? modo,
                ...(pedido?.puestos ? { puestos: pedido.puestos } : {}),
              });
              limpiarPedidoPendiente();
              setAvisoRecuperacion('');
            }}
            email={user?.email}
            {...pedido}
          />
        )}

        <PricingFaq modulosProx={modulosProx} />
      </main>
    </div>
  );
}
