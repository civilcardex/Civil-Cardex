import { devError } from '../utils/devError.ts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import Navbar from '../components/Navbar.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { metaDeRuta } from '../seo/routeMeta.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { MODULES_DATA, PAISES_PROYECTO_TEXTO } from './moduleData.ts';
import CheckoutModal from '../components/subscriptions/CheckoutModal.tsx';
import { cargarPaddle } from '../lib/subscriptions/paddleCheckout.ts';
import {
  SUSCRIPCIONES_ACTIVAS,
  calcularTotalCentavos,
  estadoPrecios,
  sincronizarPreciosBd,
  suscribirseAPreciosCambios,
  type EstadoPrecios,
  type ModuloId,
  type Periodo,
} from '../lib/subscriptions/catalog.ts';
import {
  guardarPedidoPendiente,
  limpiarPedidoPendiente,
} from '../lib/subscriptions/pendingOrder.ts';
import { useSuscripciones } from '../hooks/useSubscriptions.ts';
import { plans, FAQ_JSONLD, PRODUCT_JSONLD } from './pricingData.ts';
import PricingHero from './pricing/PricingHero.tsx';
import { PricingPlans, PricingResumen } from './pricing/PricingPlans.tsx';
import PricingFaq from './pricing/PricingFaq.tsx';
import { usePaymentRecovery } from './pricing/usePaymentRecovery.ts';
import {
  derivadosSeleccion,
  usePricingDraft,
  type EfectivosSeleccion,
} from './pricing/usePricingDraft.ts';
import { usePricingTeam } from './pricing/usePricingTeam.ts';
import PricingOrderStatus, {
  PricingEquipoAvisos,
  clasificarOrdenAnulada,
  ordenConDatosConfiables,
  textoAvisoReduccion,
  textoAvisoTipo,
  type PedidoPago,
} from './pricing/PricingOrderStatus.tsx';
import { purchaseQuote } from './pricing/purchaseQuote.ts';

// Banner EstadoPago: verifica ?ref= o la orden guardada (localStorage), sondea con UNA
// consulta en vuelo y distingue pendiente/aprobado/revisión/anulada/error. ?ref= NO se borra
// hasta resolver la orden — recargar a mitad de verificación no la pierde.
// El total solo se paga con precios confirmados en app_precios; mientras, «≈ (precio de
// referencia)». El pedido se clasifica contra las suscripciones activas (compra/renovación/
// ampliación prorrateada/cambio de plan) con la misma lógica del servidor (purchaseType.ts);
// reducir el cupo exige confirmación explícita antes de pagar.
/** Contenido real de /pricing con suscripciones activas: selección de módulos y puestos con descuentos, banner del estado del pago y borrador de compra que sobrevive al viaje a login/registro.
 *  Ej: /pricing?ref=X tras pagar muestra «¡Pago aprobado!» con «Activo hasta …»; al recargar, el mismo banner sin ?ref=. */
function PricingSuscripciones({ avisoEnlace }: { avisoEnlace: ReactNode }) {
  usePageMeta(metaDeRuta('/pricing')?.title, metaDeRuta('/pricing')?.description);
  const { user, loading: authLoading } = useAuth();
  const { rows, loading, errorFilas, reintentar } = useSuscripciones();
  const location = useLocation();
  const navigate = useNavigate();
  /** ?modulo / ?tipo / ?ref: se parsea UNA vez por cambio de URL en vez de 7 veces por render. */
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  // Borrador + parámetros URL (usePricingDraft): lectura única al montar, con precedencia
  // borrador > ?modulo=/?tipo= hasta la primera interacción del usuario.
  const {
    periodo,
    ignoraUrl,
    renovacionPeriodo,
    seleccionEfectiva,
    solicitudAmpliar,
    moduloAmpliar,
    puestosLocales,
    modoLocal,
    avisoRecuperacion,
    setAvisoRecuperacion,
    tipoEfectivo,
    vigente,
    setPuestos,
    conservarCon,
    toggleCon,
    cambiarPeriodoCon,
    cambiarModoCon,
    guardarBorradorCuentaCon,
  } = usePricingDraft(searchParams, rows);
  const [pedido, setPedido] = useState<PedidoPago | null>(null);
  // Estado de precios (referencia vs confirmado por app_precios): mientras no esté confirmado,
  // el total se muestra con «≈ (precio de referencia)» y Pagar queda deshabilitado.
  const [precios, setPrecios] = useState<EstadoPrecios>(estadoPrecios);
  // Confirmación explícita de la reducción de cupo (solo aplica a cambio de plan con menos
  // asientos): mientras no esté marcada, Pagar queda deshabilitado.
  const [confirmaReduccion, setConfirmaReduccion] = useState(false);
  // Consulta de equipo (usePricingTeam): firma usuario+intento+filas elegidas; respuesta
  // tardía de otra firma descartada. Declara su efecto ANTES del de precios, como antes.
  const { equipos, equipoListo, filaAmpliar, equipoAmpliar, modo, puestos, reintentarEquipo } =
    usePricingTeam({
      userId: user?.id ?? null,
      rows,
      seleccionEfectiva,
      moduloAmpliar,
      modoLocal,
      puestosLocales,
    });

  // Sincroniza precios de BD (dedup interno; useSubscriptions también lo llama) y se entera de
  // cada cambio: suscribirse ANTES de disparar el fetch para no perder la transición 'cargando'.
  useEffect(() => {
    const baja = suscribirseAPreciosCambios(setPrecios);
    void sincronizarPreciosBd();
    return baja;
  }, []);

  // ── Orden de pago viva (recuperación tras recarga / cierre de pestaña / ?ref=) ──
  // Identidad y adopción de referencia en usePaymentRecovery (M-07): una referencia nueva
  // no hereda módulos/período de otra orden de la misma cuenta.
  const { refPagoActiva, ordenActual, alAbrirCheckout, alResolverOrden, alDescartarOrden } =
    usePaymentRecovery(searchParams, user?.id ?? null, authLoading);

  const datosOrdenActiva =
    ordenActual && ordenActual.referencia === refPagoActiva ? ordenActual : null;
  const clasificacionOrden =
    datosOrdenActiva && ordenConDatosConfiables(datosOrdenActiva)
      ? clasificarOrdenAnulada(datosOrdenActiva, rows, equipos?.equipos)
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
    const clasificacion = clasificarOrdenAnulada(datos, rows, equipos?.equipos);
    if (clasificacion.requiereConfirmacionReduccion || clasificacion.cambioPlanInvalido) return;
    const puestosOrden = datos.modo === 'empresarial' ? datos.puestos : undefined;
    setPedido({
      modulos: datos.modulos,
      periodo: datos.periodo,
      puestos: puestosOrden,
      importeEsperadoCentavos: calcularTotalCentavos(datos.modulos, datos.periodo, puestosOrden),
      modo: clasificacion.modo,
      tipoCompra: clasificacion.tipoCompra,
    });
  };

  const modulosProx = useMemo(
    () => (['structure', 'terrain', 'roads'] as const).map((id) => MODULES_DATA[id]?.title ?? id),
    [],
  );

  // ?tipo=renovacion también siembra el período vigente de la fila (hasta 1a interacción).
  const periodoActualAmpliacion = filaAmpliar?.periodo;
  const periodoEfectivo = !ignoraUrl
    ? (renovacionPeriodo ??
      (periodoActualAmpliacion === 'mensual' ||
      periodoActualAmpliacion === 'semestral' ||
      periodoActualAmpliacion === 'anual'
        ? periodoActualAmpliacion
        : periodo))
    : periodo;
  const puedeCotizar =
    !user ||
    (!loading &&
      !errorFilas &&
      equipoListo &&
      (!moduloAmpliar || Boolean(equipoAmpliar?.fin_ampliacion)));
  const preciosConfirmados = precios.estado === 'confirmado';

  // ── Cotización del pedido (pura, pricing/purchaseQuote.ts) ──
  // Clasificación con la MISMA lógica que el server (purchaseType.ts; el cliente MARCA
  // cambio_plan al cruzar individual↔empresarial y el edge lo valida contra la BD) y total
  // con prorrateo POR MÓDULO de las ampliaciones (cotizarAmpliacion del server). Vacía sin
  // selección. Los precios entran como estado confirmado o de referencia y la página solo
  // los pinta (Pagar se bloquea sin confirmar, más abajo).
  const cotizacion = useMemo(
    () =>
      purchaseQuote({
        modulos: [...seleccionEfectiva],
        periodo: periodoEfectivo,
        modo,
        puestos,
        suscripciones: rows,
        equipos: equipos?.equipos,
        precios,
        solicitudAmpliar,
      }),
    [seleccionEfectiva, periodoEfectivo, modo, puestos, rows, equipos, solicitudAmpliar, precios],
  );
  const clasificacion = cotizacion.clasificacion;
  const total = cotizacion.totalCentavos;

  // Textos de aviso de la cotización (PricingOrderStatus): puros, sin recalcular importes.
  const avisoTipo = textoAvisoTipo(cotizacion);
  const avisoReduccion = textoAvisoReduccion(cotizacion);

  // Un cambio de selección/modo revoca la confirmación previa (el pedido ya no es el mismo):
  // patrón de ajuste de estado durante render (setState en effect lo prohíbe react-hooks).
  const firmaPedido = `${[...seleccionEfectiva].join(',')}|${modo}|${puestos.flow}|${puestos.manage}|${periodoEfectivo}|${total}|${avisoReduccion}`;
  const [prevFirmaPedido, setPrevFirmaPedido] = useState(firmaPedido);
  if (firmaPedido !== prevFirmaPedido) {
    setPrevFirmaPedido(firmaPedido);
    if (confirmaReduccion) setConfirmaReduccion(false);
  }

  // Los efectivos (período/modo/puestos finales) dependen de la consulta de equipo, ya
  // resuelta arriba: los helpers del borrador los reciben al llamarse, sin cerrar valores viejos.
  const efectivos: EfectivosSeleccion = { seleccionEfectiva, periodoEfectivo, modo, puestos };
  const { totalPuestos, negociado, dtoVolumen, descPct, hayPago } = derivadosSeleccion(efectivos);

  function conservarSeleccionInicial() {
    conservarCon(efectivos);
  }

  function toggle(id: ModuloId) {
    toggleCon(id, efectivos);
  }

  function cambiarPeriodo(p: Periodo) {
    cambiarPeriodoCon(p, efectivos);
  }

  function cambiarModo(m: 'individual' | 'empresarial') {
    cambiarModoCon(m, efectivos);
  }

  function alCrearCuenta() {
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
    if (!user) {
      // Visitante: guarda el borrador ANTES de ir a login (o a crear cuenta) para que /pricing
      // restaure la selección al volver. La verdad del cobro la recalcula el server siempre.
      guardarPedidoPendiente({
        modulos: [...seleccionEfectiva],
        periodo: periodoEfectivo,
        modo,
        puestos: modo === 'empresarial' ? puestos : undefined,
        tipo: tipoEfectivo,
        ...(clasificacion ? { tipoCompra: clasificacion.tipoCompra } : {}),
        ...(avisoTipo ? { fechaEfectoAviso: new Date().toISOString() } : {}),
      });
      navigate('/login', { state: { from: '/pricing' } });
      return;
    }
    setPedido({
      modulos: [...seleccionEfectiva],
      periodo: periodoEfectivo,
      puestos: modo === 'empresarial' ? puestos : undefined,
      importeEsperadoCentavos: total,
      modo: cotizacion.modo ?? modo,
      tipoCompra: cotizacion.tipoCompra ?? 'compra',
      ampliacionesEsperadas: cotizacion.ampliacionesEsperadas,
    });
  }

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

/** Página de planes y enlace de pago de Paddle. Ej: ?_ptxn=txn_… reabre una orden existente. */
function PricingPage() {
  usePageMeta(metaDeRuta('/pricing')?.title, metaDeRuta('/pricing')?.description);
  const { search } = useLocation();
  const transaccion = new URLSearchParams(search).get('_ptxn');
  const [errorEnlace, setErrorEnlace] = useState<string | null>(null);
  useEffect(() => {
    if (!transaccion || !/^txn_[a-z0-9]{26}$/.test(transaccion)) return;
    let ignorar = false;
    void cargarPaddle().catch((error: unknown) => {
      devError('enlace de pago Paddle:', error);
      if (!ignorar) setErrorEnlace(transaccion);
    });
    return () => {
      ignorar = true;
    };
  }, [transaccion]);

  const avisoEnlace = errorEnlace && errorEnlace === transaccion && (
    <p role="alert" className="pricing-aviso max-w-4xl mx-auto mb-8 text-center">
      No pudimos abrir el enlace de pago de Paddle. Recarga la página para reintentar.
    </p>
  );
  if (SUSCRIPCIONES_ACTIVAS) return <PricingSuscripciones avisoEnlace={avisoEnlace} />;
  return (
    <>
      <script type="application/ld+json">{JSON.stringify(FAQ_JSONLD)}</script>
      <script type="application/ld+json">{JSON.stringify(PRODUCT_JSONLD)}</script>
      <div className="landing-root pricing-root">
        <Navbar />
        <main className="container mx-auto px-6 lg:px-8 py-24 pt-28">
          {avisoEnlace}
          <section className="text-center space-y-4 mb-20">
            <h1 className="pricing-title text-primary uppercase">Planes y Precios</h1>
            <p className="text-base text-on-surface-variant max-w-xl mx-auto">
              Civil Flow y Civil Manager admiten proyectos en {PAISES_PROYECTO_TEXTO}. Los criterios
              de diseño y los perfiles de costos se configuran según el país del proyecto.
            </p>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {plans.map((plan) => (
              <div
                key={plan.id}
                data-plan={plan.id}
                data-destacado={plan.destacado ? 'true' : 'false'}
                className="pricing-plan border p-8 flex flex-col relative"
              >
                {plan.destacado && (
                  <div className="pricing-plan-ribbon absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 text-[10px] font-bold uppercase tracking-widest">
                    Recomendado
                  </div>
                )}
                <div className="text-center mb-8">
                  <h2 className="pricing-plan-name uppercase tracking-widest mb-2">
                    {plan.nombre}
                  </h2>
                  <div className="flex items-baseline justify-center gap-1">
                    <span className="pricing-plan-price">{plan.precio}</span>
                    {plan.periodo && (
                      <span className="pricing-plan-period text-on-surface-variant">
                        {plan.periodo}
                      </span>
                    )}
                  </div>
                  <p className="pricing-plan-desc text-sm text-on-surface-variant mt-3">
                    {plan.desc}
                  </p>
                </div>
                <ul className="list-reset flex-1 space-y-3 mb-8">
                  {plan.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="pricing-plan-check material-symbols-outlined text-sm! mt-0.5"
                      >
                        check_circle
                      </span>
                      <span className="text-[13px] text-on-surface-variant">{f}</span>
                    </li>
                  ))}
                  {plan.missing.map((f, i) => (
                    <li key={'m' + i} className="flex items-start gap-2 opacity-40">
                      <span
                        aria-hidden="true"
                        className="pricing-plan-minus material-symbols-outlined text-sm! mt-0.5"
                      >
                        remove
                      </span>
                      <span className="text-[13px] text-on-surface-variant">{f}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={plan.to}
                  data-destacado={plan.destacado ? 'true' : 'false'}
                  className="pricing-plan-cta block text-center py-3 uppercase tracking-widest font-bold transition-all"
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </section>

          {/* FAQ visible: la misma lista FAQ_ITEMS que alimenta el JSON-LD de arriba */}
          <PricingFaq />
        </main>
      </div>
    </>
  );
}

export default PricingPage;
