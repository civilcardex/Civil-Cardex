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
  CATALOGO,
  PUESTOS_TOPE_AUTOMATICO,
  SUSCRIPCIONES_ACTIVAS,
  calcularTotalCentavos,
  descuentoAplicado,
  descuentoPorPuestos,
  estadoPrecios,
  sincronizarPreciosBd,
  suscribirseAPreciosCambios,
  type EstadoPrecios,
  type ModuloId,
  type Periodo,
  type PuestosPorModulo,
} from '../lib/subscriptions/catalog.ts';
import {
  guardarPedidoPendiente,
  leerPedidoPendiente,
  limpiarPedidoPendiente,
  type PedidoPendiente,
} from '../lib/subscriptions/pendingOrder.ts';
import { estaActiva, fechaVencimiento } from '../lib/subscriptions/subscriptionsService.ts';
import EstadoPago from '../components/subscriptions/EstadoPago.tsx';
import { useSuscripciones } from '../hooks/useSubscriptions.ts';
import { plans, FAQ_JSONLD, PRODUCT_JSONLD } from './pricingData.ts';
import PricingHero from './pricing/PricingHero.tsx';
import { PricingPlans, PricingResumen } from './pricing/PricingPlans.tsx';
import PricingFaq from './pricing/PricingFaq.tsx';
import { usePaymentRecovery } from './pricing/usePaymentRecovery.ts';
import {
  ampliacionesDe,
  clasificarCompra,
  type ClasificacionCompra,
} from '../../supabase/functions/_shared/purchaseType.ts';
import { precioUnitarioOrden } from '../lib/subscriptions/cotizacionCliente.ts';
import { leerEquipo, type EquipoSuscripcion } from '../lib/subscriptions/companyService.ts';
import type { PagoGuardado } from '../lib/subscriptions/pendingPayment.ts';

/** ¿La orden guardada trae los datos CONFIABLES para reintentar sin teclear nada? Individual
 *  basta con su modalidad; empresarial exige puestos válidos en TODOS sus módulos (una orden
 *  vieja sin `modo`, o empresarial sin `puestos`, reabriría el checkout por 1 puesto: fuera).
 *  Ej: {modo:'empresarial', puestos:{flow:3}} → true; {modo:'empresarial'} → false. */
function ordenConDatosConfiables(datos: PagoGuardado): boolean {
  if (datos.modulos.length === 0) return false;
  if (datos.modo === 'individual') return true;
  if (datos.modo !== 'empresarial') return false;
  return datos.modulos.every((m) => {
    const n = datos.puestos?.[m];
    return typeof n === 'number' && Number.isFinite(n) && Math.floor(n) >= 1;
  });
}

/** Contenido real de /pricing cuando las suscripciones están activas: selección de módulos y
 *  puestos (con descuentos), el banner del ESTADO del pago (EstadoPago: verifica ?ref= o la
 *  orden guardada en localStorage, sondea con UNA consulta en vuelo y distingue pendiente/
 *  aprobado/revisión/anulada/error), y el borrador de compra (pedido pendiente) que sobrevive
 *  el viaje a login/registro sin sesión. ?ref= NO se borra hasta RESOLVER la orden — recargar
 *  a mitad de verificación no la pierde. El total solo se paga con precios CONFIRMADOS por
 *  app_precios; mientras, se muestra «≈ (precio de referencia)». Ronda compra-tipos: el pedido
 *  se CLASIFICA contra las suscripciones activas (compra/renovación/ampliación prorrateada/
 *  cambio de plan) con la MISMA lógica del server (purchaseType.ts), las tarjetas y el resumen
 *  muestran el tipo, y la reducción de cupo exige confirmación explícita antes de pagar.
 *  Ej: /pricing?ref=X tras pagar muestra «¡Pago aprobado!» con «Activo hasta …»; recargar
 *  muestra el mismo banner sin ?ref=. */
function PricingSuscripciones({ avisoEnlace }: { avisoEnlace: ReactNode }) {
  usePageMeta(metaDeRuta('/pricing')?.title, metaDeRuta('/pricing')?.description);
  const { user, loading: authLoading } = useAuth();
  const { rows, loading, errorFilas, reintentar } = useSuscripciones();
  const location = useLocation();
  const navigate = useNavigate();
  /** ?modulo / ?tipo / ?ref: se parsea UNA vez por cambio de URL en vez de 7 veces por render. */
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  // Borrador de compra (pedido pendiente): se lee UNA vez de forma síncrona al montar y
  // siembra el estado inicial con prioridad sobre el URL (evita cascada de setState en effect
  // y parpadeo de tarjetas vacías). Se limpia SOLO cuando el checkout abre con éxito.
  const [borradorInicial] = useState<PedidoPendiente | null>(() => leerPedidoPendiente());
  const [periodo, setPeriodo] = useState<Periodo>(() => borradorInicial?.periodo ?? 'mensual');
  const [seleccion, setSeleccion] = useState<Set<ModuloId>>(() => {
    if (borradorInicial) return new Set(borradorInicial.modulos);
    const q = searchParams.get('modulo');
    const inicial = new Set<ModuloId>();
    if (q && CATALOGO.some((m) => m.id === q)) inicial.add(q as ModuloId);
    return inicial;
  });
  const [ignoraUrl, setIgnoraUrl] = useState(() => borradorInicial !== null);
  // ?modulo= reactivo: RequireModule redirige a /pricing?modulo=X con la página YA montada
  // (desde "Ver planes" con otro módulo) — el useState inicial no corre de nuevo. Derivado
  // en render (patrón repo: setState en effect dispara cascada).
  const seleccionMemo = useMemo(() => {
    const q = searchParams.get('modulo');
    if (q && CATALOGO.some((m) => m.id === q)) return new Set([q as ModuloId]);
    return null;
  }, [searchParams]);
  // ?tipo=renovacion: los enlaces "Renovar" (toolbar del visor) y el chip de vencimiento del
  // perfil llegan aquí con el módulo a renovar; siembra módulo + período actual (de la fila
  // activa o, si ya venció, de la fila del módulo) y marca el pedido como renovación.
  const renovacionMemo = useMemo(() => {
    const q = searchParams;
    if (q.get('tipo') !== 'renovacion') return null;
    const modulo = q.get('modulo');
    if (!modulo || !CATALOGO.some((m) => m.id === modulo)) return null;
    const fila =
      rows.find((r) => r.modulo === modulo && estaActiva(r)) ??
      rows.find((r) => r.modulo === modulo);
    const periodoFila =
      fila && ['mensual', 'semestral', 'anual'].includes(fila.periodo)
        ? (fila.periodo as Periodo)
        : null;
    return { modulo: modulo as ModuloId, periodo: periodoFila };
  }, [searchParams, rows]);
  const solicitudAmpliar = searchParams.get('tipo') === 'ampliacion';
  const moduloAmpliar =
    solicitudAmpliar && !ignoraUrl && !borradorInicial
      ? seleccionMemo?.values().next().value
      : undefined;
  /** ?modulo= siembra la selección SOLO hasta que el usuario interactúa: tras el primer toggle la elección es del usuario y el override del URL
   * debe morir, si no total/checkbox/modal leen conjuntos distintos. */
  const seleccionEfectiva = !ignoraUrl && seleccionMemo ? seleccionMemo : seleccion;
  const [pedido, setPedido] = useState<{
    modulos: ModuloId[];
    periodo: Periodo;
    puestos?: PuestosPorModulo;
    importeEsperadoCentavos: number;
    modo: 'individual' | 'empresarial';
    tipoCompra: ClasificacionCompra['tipoCompra'];
    ampliacionesEsperadas?: { modulo: ModuloId; cupo: number; fin: string }[];
  } | null>(null);
  // Puestos por modulo (empresarial): 1 = individual. Tope automatico 24; 25+ negociado.
  const [puestosLocales, setPuestos] = useState<Record<ModuloId, number>>(() => ({
    flow: 1,
    manage: 1,
    ...borradorInicial?.puestos,
  }));
  // Individual = 1 puesto por módulo (sin volumen). Empresarial = steppers + descuento por volumen.
  const [modoLocal, setModo] = useState<'individual' | 'empresarial'>(
    () => borradorInicial?.modo ?? 'individual',
  );
  // Aviso discreto al volver de login/registro con un borrador de compra recuperado.
  const [avisoRecuperacion, setAvisoRecuperacion] = useState(() =>
    borradorInicial ? 'Recuperamos tu pedido; confirma el precio vigente antes de pagar.' : '',
  );
  // ¿El pedido es renovación de una suscripción (enlace Renovar / chip)? El borrador restaurado
  // conserva su tipo; sin borrador, ?tipo=renovacion lo fija aunque el usuario cambie el período.
  const tipoEfectivo: PedidoPendiente['tipo'] =
    borradorInicial?.tipo ?? (renovacionMemo ? 'renovacion' : 'nueva');
  // Estado de precios (referencia vs confirmado por app_precios): mientras no esté confirmado,
  // el total se muestra con «≈ (precio de referencia)» y Pagar queda deshabilitado.
  const [precios, setPrecios] = useState<EstadoPrecios>(estadoPrecios);
  // Confirmación explícita de la reducción de cupo (solo aplica a cambio de plan con menos
  // asientos): mientras no esté marcada, Pagar queda deshabilitado.
  const [confirmaReduccion, setConfirmaReduccion] = useState(false);
  const [intentoEquipo, setIntentoEquipo] = useState(0);
  const [consultaEquipo, setConsultaEquipo] = useState<{
    firma: string;
    equipos: Partial<Record<ModuloId, EquipoSuscripcion>>;
    fallida: boolean;
  }>();

  const filasEquipo = rows.filter((fila) => seleccionEfectiva.has(fila.modulo) && estaActiva(fila));
  const firmaEquipo = JSON.stringify([
    user?.id ?? null,
    intentoEquipo,
    ...filasEquipo.map(({ id, modulo, puestos, fecha_fin }) => [id, modulo, puestos, fecha_fin]),
  ]);
  const equipoRequerido = filasEquipo.length > 0;
  const equipos = consultaEquipo?.firma === firmaEquipo ? consultaEquipo : undefined;
  useEffect(() => {
    const [, , ...filas] = JSON.parse(firmaEquipo) as [
      string | null,
      number,
      ...[number, ModuloId, number | undefined, string][],
    ];
    if (!filas.length) return;
    let vigente = true;
    void Promise.all(
      filas.map(async ([id, modulo]) => [modulo, (await leerEquipo(id)).data] as const),
    )
      .then((resultados) => {
        if (!vigente) return;
        const disponibles: Partial<Record<ModuloId, EquipoSuscripcion>> = {};
        for (const [modulo, equipo] of resultados) {
          if (equipo) disponibles[modulo] = equipo;
        }
        setConsultaEquipo({
          firma: firmaEquipo,
          equipos: disponibles,
          fallida: resultados.some(([, equipo]) => !equipo),
        });
      })
      .catch(() => {
        if (vigente) setConsultaEquipo({ firma: firmaEquipo, equipos: {}, fallida: true });
      });
    return () => {
      vigente = false;
    };
  }, [firmaEquipo]);

  const filaAmpliar = filasEquipo.find((fila) => fila.modulo === moduloAmpliar);
  const equipoAmpliar = moduloAmpliar ? equipos?.equipos[moduloAmpliar] : undefined;
  const modo = moduloAmpliar ? 'empresarial' : modoLocal;
  const puestos = useMemo(
    () =>
      moduloAmpliar && equipoAmpliar
        ? { ...puestosLocales, [moduloAmpliar]: Math.max(2, equipoAmpliar.cupo + 1) }
        : puestosLocales,
    [moduloAmpliar, equipoAmpliar, puestosLocales],
  );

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

  /** Clasifica la orden ANULADA con SUS propios modo/puestos guardados (no los de la página),
   *  enriqueciendo las filas con el equipo leído igual que la clasificación normal de abajo.
   *  H-09: antes se pasaba `modo` actual + `puestos: undefined` y una orden empresarial se
   *  reabría por 1 puesto saltándose la confirmación de reducción. */
  const clasificarOrdenAnulada = (datos: PagoGuardado): ClasificacionCompra => {
    const suscripciones = rows.map((fila) => {
      const equipo = equipos?.equipos[fila.modulo];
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
    return base.esCambioPlan
      ? clasificarCompra({ ...entrada, tipoSolicitado: 'cambio_plan' })
      : base;
  };

  const datosOrdenActiva =
    ordenActual && ordenActual.referencia === refPagoActiva ? ordenActual : null;
  const clasificacionOrden =
    datosOrdenActiva && ordenConDatosConfiables(datosOrdenActiva)
      ? clasificarOrdenAnulada(datosOrdenActiva)
      : null;
  // CTA solo con datos confiables Y sin reducción pendiente de confirmación: una reducción
  // exige el checkbox de la página, así que aquí no hay atajo (se reselecciona el pedido).
  const puedeReintentarAnulada = Boolean(
    clasificacionOrden &&
    !clasificacionOrden.requiereConfirmacionReduccion &&
    !clasificacionOrden.cambioPlanInvalido,
  );

  /** «Intentar de nuevo» del estado anulada: relanza el checkout SOLO con los datos de la
   *  orden que corresponde a la referencia activa (crear-checkout reutiliza la orden abierta
   *  del mismo intento). El borrador vivo puede ser de otra compra y no se reutiliza; sin
   *  datos confiables no hay CTA: hay que volver a seleccionar el pedido. */
  const reintentarPagoAnulado = () => {
    const datos = ordenActual && ordenActual.referencia === refPagoActiva ? ordenActual : null;
    if (!user || !datos || !ordenConDatosConfiables(datos)) return;
    const clasificacion = clasificarOrdenAnulada(datos);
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
    ? (renovacionMemo?.periodo ??
      (periodoActualAmpliacion === 'mensual' ||
      periodoActualAmpliacion === 'semestral' ||
      periodoActualAmpliacion === 'anual'
        ? periodoActualAmpliacion
        : periodo))
    : periodo;
  const equipoListo = !equipoRequerido || Boolean(equipos && !equipos.fallida);
  const puedeCotizar =
    !user ||
    (!loading &&
      !errorFilas &&
      equipoListo &&
      (!moduloAmpliar || Boolean(equipoAmpliar?.fin_ampliacion)));
  const preciosConfirmados = precios.estado === 'confirmado';

  const modulosSel = [...seleccionEfectiva];
  // ── Clasificación del pedido (misma lógica que el server, purchaseType.ts) ──
  // Vacía sin selección (y el modo del toggle entra como pista de la modalidad pedida).
  // Segunda pasada: si algún módulo activo CRUZA individual↔empresarial, el cliente MARCA
  // cambio_plan (el edge lo valida contra la BD; sin cruce real responde 400).
  const clasificacion = useMemo(() => {
    if (modulosSel.length === 0) return null;
    const suscripciones = rows.map((fila) => {
      const equipo = equipos?.equipos[fila.modulo];
      if (!equipo) return fila;
      return { ...fila, puestos: equipo.cupo, fecha_fin: equipo.fin_ampliacion ?? fila.fecha_fin };
    });
    const base = clasificarCompra({
      modulos: modulosSel,
      modoSolicitado: modo,
      puestos: modo === 'empresarial' ? (puestos as Record<string, number>) : undefined,
      suscripciones,
    });
    if (!base.esCambioPlan || (solicitudAmpliar && base.tipoCompra === 'ampliacion')) return base;
    return clasificarCompra({
      modulos: modulosSel,
      modoSolicitado: modo,
      puestos: modo === 'empresarial' ? (puestos as Record<string, number>) : undefined,
      suscripciones,
      tipoSolicitado: 'cambio_plan',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionEfectiva, modo, puestos, rows, equipos, solicitudAmpliar]);

  // ── Total: prorrateo POR MÓDULO de las ampliaciones + período completo del resto ──
  // Cada ampliación cobra SOLO los puestos adicionales a los días restantes del tramo base
  // (misma fórmula cotizarAmpliacion que usa el server); sin fecha base se cotiza completo.
  const total = useMemo(() => {
    if (!clasificacion) return 0;
    const ampliaciones = ampliacionesDe(clasificacion);
    const hayAmpliacion = Object.keys(ampliaciones).length > 0;
    if (!hayAmpliacion) {
      return calcularTotalCentavos(
        modulosSel,
        periodoEfectivo,
        modo === 'empresarial' ? puestos : undefined,
      );
    }
    const bruto = modulosSel.reduce((s, id) => {
      const amp = ampliaciones[id];
      const unitario = precioUnitarioOrden(id, periodoEfectivo, amp?.fechaFinBaseISO ?? null);
      const cantidad = amp ? Math.max(1, amp.puestosAdicionales) : 1;
      return s + unitario * cantidad;
    }, 0);
    const dtoBase = descuentoAplicado(modulosSel, periodoEfectivo);
    const totalPuestosOrden = modulosSel.reduce(
      (s2, id) => s2 + (modo === 'empresarial' ? (puestos[id] ?? 1) : 1),
      0,
    );
    const dtoVolumen = modo === 'empresarial' ? (descuentoPorPuestos(totalPuestosOrden) ?? 0) : 0;
    return Math.round(bruto * (1 - dtoBase) * (1 - dtoVolumen));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clasificacion, periodoEfectivo, modo, puestos, precios]);

  const totalPuestos =
    modo === 'empresarial'
      ? [...seleccionEfectiva].reduce((s2, id) => s2 + (puestos[id] ?? 1), 0)
      : 0;
  const negociado = modo === 'empresarial' && totalPuestos > PUESTOS_TOPE_AUTOMATICO;
  const dtoVolumen = modo === 'empresarial' ? descuentoPorPuestos(totalPuestos) : null;
  const descPct = seleccionEfectiva.size
    ? Math.round(descuentoAplicado([...seleccionEfectiva], periodoEfectivo) * 100)
    : 0;
  const hayPago = seleccionEfectiva.size > 0;

  /** Aviso de CAMBIO DE PLAN (efecto hoy) si algún módulo activo cruza individual↔empresarial,
   *  o de AMPLIACIÓN (prorrateada hasta el fin del tramo base) si sube cupo. */
  const avisoTipo = useMemo(() => {
    if (!clasificacion) return '';
    const cambio = clasificacion.detalles.find((d) => d.tipo === 'cambio_plan');
    if (cambio) {
      const nombre = CATALOGO.find((c) => c.id === cambio.modulo)?.nombre ?? cambio.modulo;
      return `Cambio de plan para ${nombre}: el nuevo plan comienza al aprobarse el pago y reemplaza el período anterior.`;
    }
    const amp = clasificacion.detalles.find((d) => d.tipo === 'ampliacion');
    if (amp && amp.fechaFinBase) {
      const nombre = CATALOGO.find((c) => c.id === amp.modulo)?.nombre ?? amp.modulo;
      return `Ampliación de ${nombre} de ${amp.puestosActuales} a ${amp.puestosPedidos} puestos. Pagas los puestos adicionales hasta el ${fechaVencimiento(amp.fechaFinBase)}.`;
    }
    return '';
  }, [clasificacion]);

  /** Aviso + bloqueo por REDUCCIÓN de cupo: bajar puestos de una suscripción empresarial
   *  activa (cambio de plan a individual o menos puestos) recorta asientos HOY — los miembros
   *  con asignación más nueva quedan fuera y los que sobren pasan a solo lectura/sin asiento.
   *  Exige el checkbox «Entiendo el efecto» antes de habilitar Pagar. */
  const avisoReduccion = useMemo(() => {
    if (!clasificacion) return null;
    const reducciones = clasificacion.detalles.filter((d) => d.reduceCupo);
    if (reducciones.length === 0) return null;
    const resumen = reducciones.map(({ modulo, puestosPedidos }) => {
      const nombre = CATALOGO.find((c) => c.id === modulo)?.nombre ?? modulo;
      const equipo = equipos?.equipos[modulo];
      const excedentes = equipo ? Math.max(0, equipo.miembros.length - (puestosPedidos - 1)) : 0;
      return `${nombre}: ${excedentes} ${excedentes === 1 ? 'miembro quedará' : 'miembros quedarán'} sin puesto por cupo`;
    });
    return `${resumen.join('. ')}. El cambio se aplica al aprobarse el pago. Los miembros asignados más recientemente pierden acceso primero.`;
  }, [clasificacion, equipos]);

  // Un cambio de selección/modo revoca la confirmación previa (el pedido ya no es el mismo):
  // patrón de ajuste de estado durante render (setState en effect lo prohíbe react-hooks).
  const firmaPedido = `${[...seleccionEfectiva].join(',')}|${modo}|${puestos.flow}|${puestos.manage}|${periodoEfectivo}|${total}|${avisoReduccion}`;
  const [prevFirmaPedido, setPrevFirmaPedido] = useState(firmaPedido);
  if (firmaPedido !== prevFirmaPedido) {
    setPrevFirmaPedido(firmaPedido);
    if (confirmaReduccion) setConfirmaReduccion(false);
  }

  function conservarSeleccionInicial() {
    if (ignoraUrl) return;
    setIgnoraUrl(true);
    setSeleccion(new Set(seleccionEfectiva));
    setPeriodo(periodoEfectivo);
    setPuestos(puestos);
    setModo(modo);
  }

  function toggle(id: ModuloId) {
    if (!ignoraUrl) {
      // Primera interacción: materializa lo sembrado por el URL antes de apagar el override
      // (sin esto, ?tipo=renovacion perdería el período sembrado al tocar otro módulo).
      conservarSeleccionInicial();
      const next = new Set(seleccionEfectiva);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setSeleccion(next);
      return;
    }
    setSeleccion((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Envolturas del héroe: tocar período/modo también materializa la selección del URL antes de
   *  apagar el override, así el segmento y el resumen nunca divergen. */
  function cambiarPeriodo(p: Periodo) {
    if (!ignoraUrl) {
      conservarSeleccionInicial();
    }
    setPeriodo(p);
  }

  function cambiarModo(m: 'individual' | 'empresarial') {
    if (!ignoraUrl) {
      conservarSeleccionInicial();
    }
    setModo(m);
  }

  /** Enlace "Crear cuenta" (visitante sin sesión): guarda el MISMO borrador que pagar() — al
   *  crear la cuenta, Registro devuelve a /pricing y la selección está intacta. */
  function alCrearCuenta() {
    if (!hayPago || negociado) return;
    guardarPedidoPendiente({
      modulos: [...seleccionEfectiva],
      periodo: periodoEfectivo,
      modo,
      puestos: modo === 'empresarial' ? puestos : undefined,
      tipo: tipoEfectivo,
      ...(clasificacion ? { tipoCompra: clasificacion.tipoCompra } : {}),
      ...(avisoTipo ? { fechaEfectoAviso: new Date().toISOString() } : {}),
    });
  }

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
      modo: clasificacion?.modo ?? modo,
      tipoCompra: clasificacion?.tipoCompra ?? 'compra',
      ampliacionesEsperadas: clasificacion?.detalles
        .filter((detalle) => detalle.tipo === 'ampliacion')
        .sort((a, b) => a.modulo.localeCompare(b.modulo))
        .flatMap(({ modulo, puestosActuales, fechaFinBase }) =>
          fechaFinBase ? [{ modulo, cupo: puestosActuales, fin: fechaFinBase }] : [],
        ),
    });
  }

  function vigente(id: ModuloId) {
    return rows.find((r) => r.modulo === id && estaActiva(r));
  }

  return (
    <div className="landing-root pricing-root">
      <Navbar />
      <main className="container mx-auto px-6 lg:px-8 py-24 pt-28">
        {avisoEnlace}
        {/* Banner del estado del pago (verificación + sondeo con guard): pendiente con spinner
            y referencia, aprobado con «Activo hasta», revisión, anulada con «Intentar de
            nuevo», o ERROR reintentable si la consulta falla. La referencia efectiva sale del
            URL (?ref=) o de la orden guardada localmente. */}
        {refPagoActiva && (
          <EstadoPago
            referencia={refPagoActiva}
            orden={ordenActual?.referencia === refPagoActiva ? ordenActual : null}
            onResuelta={alResolverOrden}
            onDescartar={alDescartarOrden}
            /* Reintento SOLO con datos confiables de la orden activa (modo/puestos guardados,
               sin reducción por confirmar): con módulos desconocidos o datos viejos no hay
               CTA y se pide reseleccionar el pedido en la página. */
            onReintentar={puedeReintentarAnulada ? reintentarPagoAnulado : undefined}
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
            {avisoTipo}
          </p>
        )}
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
        {user && (errorFilas || equipos?.fallida) && (
          <p role="alert" className="pricing-aviso">
            No pudimos verificar el cupo y la vigencia para esta compra.{' '}
            <button
              type="button"
              onClick={() => {
                reintentar();
                setIntentoEquipo((anterior) => anterior + 1);
              }}
            >
              Reintentar
            </button>
          </p>
        )}
        {user && moduloAmpliar && !loading && !errorFilas && !filaAmpliar && (
          <p role="status" className="pricing-aviso">
            Este módulo necesita un plan vigente para ampliar puestos.{' '}
            <Link to={`/pricing?modulo=${moduloAmpliar}&tipo=renovacion`}>Renovar plan</Link>
          </p>
        )}

        {pedido && (
          <CheckoutModal
            open
            onClose={() => setPedido(null)}
            onCupoCambiado={() => {
              reintentar?.();
              setIntentoEquipo((anterior) => anterior + 1);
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
