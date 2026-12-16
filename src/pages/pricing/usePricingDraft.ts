// Borrador de compra de /pricing y parámetros de la URL (?modulo=/?tipo=): se leen UNA vez
// al montar y siembran el estado inicial con prioridad sobre el URL (evita cascada de
// setState en effect y parpadeo de tarjetas vacías). El borrador se limpia SOLO cuando el
// checkout abre con éxito (lo hace PricingPage, dueño del pago).
import { useMemo, useState } from 'react';
import {
  CATALOGO,
  PUESTOS_TOPE_AUTOMATICO,
  descuentoAplicado,
  descuentoPorPuestos,
  type ModuloId,
  type Periodo,
} from '../../lib/subscriptions/catalog.ts';
import {
  guardarPedidoPendiente,
  leerPedidoPendiente,
  type PedidoPendiente,
} from '../../lib/subscriptions/pendingOrder.ts';
import { estaActiva, type SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';
import type { ClasificacionCompra } from '../../../supabase/functions/_shared/purchaseType.ts';

/** Selección efectiva de compra de /pricing: módulo(s), período, modo y puestos vigentes en este instante.
 *  El período/modo/puestos efectivos dependen de la consulta de equipo (usePricingTeam), que
 *  PricingPage orquesta DESPUÉS de este hook; por eso los helpers de interacción los reciben
 *  por llamada en vez de cerrarlos aquí. Ej: «anual + empresarial + 3 puestos» tras ampliar. */
export interface EfectivosSeleccion {
  seleccionEfectiva: Set<ModuloId>;
  periodoEfectivo: Periodo;
  modo: 'individual' | 'empresarial';
  puestos: Record<ModuloId, number>;
}

/** Valores derivados de la selección efectiva: puestos totales, negociado (25+), descuentos y si hay pago.
 *  Ej: empresarial con flow×20 + manage×5 → totalPuestos 25, negociado true. */
export function derivadosSeleccion(efectivos: EfectivosSeleccion) {
  const totalPuestos =
    efectivos.modo === 'empresarial'
      ? [...efectivos.seleccionEfectiva].reduce((s2, id) => s2 + (efectivos.puestos[id] ?? 1), 0)
      : 0;
  return {
    totalPuestos,
    negociado: efectivos.modo === 'empresarial' && totalPuestos > PUESTOS_TOPE_AUTOMATICO,
    dtoVolumen: efectivos.modo === 'empresarial' ? descuentoPorPuestos(totalPuestos) : null,
    descPct: efectivos.seleccionEfectiva.size
      ? Math.round(
          descuentoAplicado([...efectivos.seleccionEfectiva], efectivos.periodoEfectivo) * 100,
        )
      : 0,
    hayPago: efectivos.seleccionEfectiva.size > 0,
  };
}

/** Estado de selección de /pricing sembrado por el borrador guardado y los parámetros del URL.
 *  Ej: llega con ?modulo=flow&tipo=renovacion → selección {flow}, período de la fila activa y
 *  tipo «renovacion» hasta que el usuario toca algo; con borrador guardado, manda el borrador. */
export function usePricingDraft(searchParams: URLSearchParams, rows: SuscripcionRow[]) {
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
   *  debe morir, si no total/checkbox/modal leen conjuntos distintos. */
  const seleccionEfectiva = !ignoraUrl && seleccionMemo ? seleccionMemo : seleccion;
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

  /** Suscripción vigente de un módulo (para «Activo hasta …»). Ej: vigente('flow') → fila activa o undefined. */
  function vigente(id: ModuloId) {
    return rows.find((r) => r.modulo === id && estaActiva(r));
  }

  /** Materializa en el estado local lo que el URL sembró (selección/período/modo/puestos vigentes),
   *  para que la primera interacción no pierda lo sembrado. Ej: entra con ?tipo=renovacion y
   *  toca otro módulo → conserva el período de la fila a renovar. */
  function conservarCon(efectivos: EfectivosSeleccion) {
    if (ignoraUrl) return;
    setIgnoraUrl(true);
    setSeleccion(new Set(efectivos.seleccionEfectiva));
    setPeriodo(efectivos.periodoEfectivo);
    setPuestos(efectivos.puestos);
    setModo(efectivos.modo);
  }

  /** Alterna un módulo en la selección; en la primera interacción materializa antes lo sembrado por el enlace (?modulo=/?tipo=) para no perder período ni módulo sembrados.
   *  Ej: entra con ?modulo=flow y toca manage → quedan flow y manage, con el período sembrado. */
  function toggleCon(id: ModuloId, efectivos: EfectivosSeleccion) {
    if (!ignoraUrl) {
      // Primera interacción: materializa lo sembrado por el URL antes de apagar el override
      // (sin esto, ?tipo=renovacion perdería el período sembrado al tocar otro módulo).
      conservarCon(efectivos);
      const next = new Set(efectivos.seleccionEfectiva);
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
  function cambiarPeriodoCon(p: Periodo, efectivos: EfectivosSeleccion) {
    if (!ignoraUrl) {
      conservarCon(efectivos);
    }
    setPeriodo(p);
  }

  function cambiarModoCon(m: 'individual' | 'empresarial', efectivos: EfectivosSeleccion) {
    if (!ignoraUrl) {
      conservarCon(efectivos);
    }
    setModo(m);
  }

  /** Enlace "Crear cuenta" (visitante sin sesión): guarda el MISMO borrador que pagar() — al
   *  crear la cuenta, Registro devuelve a /pricing y la selección está intacta. */
  function guardarBorradorCuentaCon(
    efectivos: EfectivosSeleccion,
    clasificacion: ClasificacionCompra | null,
    avisoTipo: string,
  ) {
    const { hayPago, negociado } = derivadosSeleccion(efectivos);
    if (!hayPago || negociado) return;
    guardarPedidoPendiente({
      modulos: [...efectivos.seleccionEfectiva],
      periodo: efectivos.periodoEfectivo,
      modo: efectivos.modo,
      puestos: efectivos.modo === 'empresarial' ? efectivos.puestos : undefined,
      tipo: tipoEfectivo,
      ...(clasificacion ? { tipoCompra: clasificacion.tipoCompra } : {}),
      ...(avisoTipo ? { fechaEfectoAviso: new Date().toISOString() } : {}),
    });
  }

  return {
    periodo,
    ignoraUrl,
    /** Período sembrado por ?tipo=renovacion (null si no aplica o la fila no trae período válido). */
    renovacionPeriodo: renovacionMemo?.periodo ?? null,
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
  };
}
