// Estado de selección de /pricing: borrador/parámetros URL (usePricingDraft), consulta de equipo
// (usePricingTeam), precios confirmados por app_precios, cotización (purchaseQuote), firma del
// pedido y confirmación de reducción de cupo. Una sola fuente evita que tarjetas, resumen y
// checkout lean selecciones o totales distintos.
import { useEffect, useMemo, useState } from 'react';
import {
  estadoPrecios,
  preciosBdCompletos,
  sincronizarPreciosBd,
  suscribirseAPreciosCambios,
  type EstadoPrecios,
  type ModuloId,
  type Periodo,
} from '../../lib/subscriptions/catalog.ts';
import type { SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';
import { textoAvisoReduccion, textoAvisoTipo } from './PricingOrderStatus.tsx';
import { purchaseQuote } from './purchaseQuote.ts';
import { derivadosSeleccion, usePricingDraft, type EfectivosSeleccion } from './usePricingDraft.ts';
import { usePricingTeam } from './usePricingTeam.ts';

/** Entrada de la selección de /pricing: parámetros de la URL, filas de suscripción del usuario y estado de sesión/carga. */
export interface EntradaSeleccionPricing {
  /** ?modulo= / ?tipo= / ?ref= parseados una vez por cambio de URL. */
  searchParams: URLSearchParams;
  /** Suscripciones del usuario (vigentes o vencidas) para clasificar la compra. */
  rows: SuscripcionRow[];
  /** Id del usuario autenticado, o null para visitante. */
  userId: string | null;
  /** true mientras se cargan las suscripciones: bloquea cotizar. */
  loading: boolean;
  /** true si falló la lectura de suscripciones: bloquea cotizar hasta reintentar. */
  errorFilas: boolean;
}

/** Selección viva de /pricing: módulos, período, puestos, cotización en centavos de USD, firma del pedido y confirmación de reducción.
 *  La comparten las tarjetas, el resumen y el checkout para que todos lean la misma selección y el mismo total.
 *  Ej: ?modulo=flow&tipo=renovacion con una fila anual vigente → periodoEfectivo 'anual' y selección {flow}. */
export function usePricingSelection({
  searchParams,
  rows,
  userId,
  loading,
  errorFilas,
}: EntradaSeleccionPricing) {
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
      userId,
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
    !userId ||
    (!loading &&
      !errorFilas &&
      equipoListo &&
      (!moduloAmpliar || Boolean(equipoAmpliar?.fin_ampliacion)));
  // H-7: 'confirmado' solo avala los módulos que la BD devolvió; Pagar exige que TODOS los
  // seleccionados tengan precio de BD (el literal embebido es solo para mostrar).
  const preciosConfirmados = preciosBdCompletos(precios, [...seleccionEfectiva]);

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

  const efectivos: EfectivosSeleccion = { seleccionEfectiva, periodoEfectivo, modo, puestos };
  const { totalPuestos, negociado, dtoVolumen, descPct, hayPago } = derivadosSeleccion(efectivos);

  /** Materializa en el estado local lo que el URL sembró antes de tocar los puestos (steppers). */
  function conservarSeleccionInicial() {
    conservarCon(efectivos);
  }

  /** Alterna un módulo conservando lo sembrado por ?modulo=/?tipo= en la primera interacción. */
  function toggle(id: ModuloId) {
    toggleCon(id, efectivos);
  }

  /** Cambia el período conservando lo sembrado por el URL en la primera interacción. */
  function cambiarPeriodo(p: Periodo) {
    cambiarPeriodoCon(p, efectivos);
  }

  /** Cambia individual/empresarial conservando lo sembrado por el URL en la primera interacción. */
  function cambiarModo(m: 'individual' | 'empresarial') {
    cambiarModoCon(m, efectivos);
  }

  return {
    seleccionEfectiva,
    periodoEfectivo,
    modo,
    puestos,
    tipoEfectivo,
    avisoRecuperacion,
    setAvisoRecuperacion,
    vigente,
    setPuestos,
    guardarBorradorCuentaCon,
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
  };
}
