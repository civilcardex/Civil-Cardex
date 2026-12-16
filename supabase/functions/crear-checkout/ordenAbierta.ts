// Decisión pura de REUTILIZACIÓN de orden abierta (ronda pagos 2026-12-03).
//
// Problema: cada reintento de crear-checkout insertaba una fila 'pendiente' nueva (cap
// 5/h de registrar_intencion_pago) aunque el intento fuera idéntico al de hace un
// minuto — el usuario que choca con un fallo de pasarela agotaba el cap con órdenes
// huérfanas. Solución: si existe una orden 'pendiente' SIN txn (sin identificador de transacción de Paddle; la pasarela nunca la
// vinculó) con EXACTAMENTE el mismo contenido y con menos de 2 h, se reutiliza su
// referencia para la nueva transacción de Paddle en vez de insertar otra fila.
//
// La búsqueda de la candidata vive en el RPC obtener_o_crear_orden_checkout (misma
// equivalencia bajo el advisory lock por usuario — migración 20261216000000); esta
// función es la comparación campo a campo del mismo criterio, extraída pura para poder
// testearla sin Deno (incluye entorno de pasarela y alcance aceptado desde 20261216).
// Ronda compra-tipos (2026-12-03): modo y tipo_compra entran a la comparación — la MISMA
// selección con otro tipo (p. ej. 'ampliacion' vs 'renovacion' porque la proyección cambió)
// es un intento DISTINTO y abre orden nueva (el total prorrateado ya difiere, pero el
// tipo sellado también, y la orden se cobra/activa con el tipo que se mostró).

/** Orden 'pendiente' sin txn_id candidata a reutilización (fila leída de app_pagos). */
export interface OrdenPendiente {
  referencia: string;
  modulos: string[];
  periodo: string;
  puestos_por_modulo: Record<string, number> | null;
  monto_centavos: number;
  modo?: string | null;
  tipo_compra?: string | null;
  paddle_entorno?: string | null;
  alcance?: unknown;
}

/** Intento de compra actual (payload ya saneado por el edge). */
export interface IntentoCompra {
  modulos: string[];
  periodo: string;
  puestosPorModulo: Record<string, number>;
  montoCentavos: number;
  /** Modalidad sellada del intento (null/ausente = compatibilidad con órdenes viejas sin modo). */
  modo?: string | null;
  /** Tipo sellado del intento (null/ausente = compatibilidad con órdenes viejas sin tipo). */
  tipoCompra?: string | null;
  /** Entorno de pasarela actual (sellado en la orden). */
  paddleEntorno?: string | null;
  /** Alcance aceptado actual (AlcanceOrden de purchaseType.ts). */
  alcance?: unknown;
}

/** Clave canónica de puestos: claves ordenadas + enteros — '{flow:1,manage:2}' y
 *  '{manage:2,flow:1}' son el MISMO contenido (jsonb no distingue orden de claves). */
function clavePuestos(puestos: Record<string, number> | null | undefined): string {
  const p = puestos && typeof puestos === 'object' ? puestos : {};
  return JSON.stringify(
    Object.keys(p)
      .sort()
      .map((k) => [k, Math.floor(Number(p[k]) || 0)]),
  );
}

/** Compara modo/tipo tratando null y ausente como equivalentes (órdenes viejas sin sellado). */
function mismoOpcional(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? null) === (b ?? null);
}

/** Huella canónica de un valor JSON: claves ordenadas + sin fechaEfecto (instante de
 *  cotización: difiere segundos entre reintentos, no es contenido económico).
 *  Ej: dos AlcanceOrden iguales salvo fechaEfecto → misma huella (reutiliza). */
function huellaAlcance(valor: unknown): string {
  const canonico = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(canonico);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.keys(v as Record<string, unknown>)
          .filter((k) => k !== 'fechaEfecto')
          .sort()
          .map((k) => [k, canonico((v as Record<string, unknown>)[k])]),
      );
    }
    return v ?? null;
  };
  return JSON.stringify(canonico(valor ?? null));
}

/** ¿La orden abierta coincide campo a campo con el intento actual?
 *  Ej: {modulos:['flow'], periodo:'mensual', monto 2500 centavos USD} reutiliza otra igual de hace 10 min. */
export function esMismaOrden(orden: OrdenPendiente, intento: IntentoCompra): boolean {
  return (
    Array.isArray(orden.modulos) &&
    orden.modulos.length === intento.modulos.length &&
    [...intento.modulos].sort().every((m, i) => [...orden.modulos].sort()[i] === m) &&
    orden.periodo === intento.periodo &&
    clavePuestos(orden.puestos_por_modulo) === clavePuestos(intento.puestosPorModulo) &&
    Number(orden.monto_centavos) === intento.montoCentavos &&
    mismoOpcional(orden.modo, intento.modo) &&
    mismoOpcional(orden.tipo_compra, intento.tipoCompra) &&
    mismoOpcional(orden.paddle_entorno, intento.paddleEntorno) &&
    huellaAlcance(orden.alcance) === huellaAlcance(intento.alcance)
  );
}

/** Referencia de la orden abierta más reciente que coincida con el intento, o null si
 *  ninguna sirve (→ el edge inserta una orden nueva). Ej: 3 candidatas con la misma
 *  compra → devuelve la primera (la más reciente, orden del SELECT). */
export function elegirOrdenAbierta(
  candidatas: OrdenPendiente[],
  intento: IntentoCompra,
): string | null {
  for (const orden of candidatas ?? []) {
    if (orden?.referencia && esMismaOrden(orden, intento)) return orden.referencia;
  }
  return null;
}
