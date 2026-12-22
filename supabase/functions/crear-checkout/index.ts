// crear-checkout — edge function Paddle Billing (Supabase Edge).
//
// Contrato con el cliente (CheckoutModal.tsx):
//   body:  { modulos: ('flow'|'manage')[], periodo: 'mensual'|'semestral'|'anual',
//            puestosPorModulo?: Record<modulo, number>,
//            importeEsperadoCentavos?: number,                       ← lo que el cliente mostró en /pricing
//            modo?: 'individual'|'empresarial', tipoCompra?: 'cambio_plan',  ← opcionales (R3)
//            ampliacionesEsperadas?: { modulo, cupo, fin }[] }               ← opcional
//   200:   { transactionId, checkoutUrl, referencia, totalCentavos, moneda,
//            tipoCompra, desglose }
//   409:   { error: 'precio_cambiado', totalCentavos, moneda, desglose } — el importe esperado
//          difiere del total REAL: NO se crea transacción NI fila de pago; el cliente
//          re-confirma con el total nuevo (una sola vez).
//   error: { error: 'suscripciones_deshabilitadas' | 'pasarela_no_configurada' |
//                    'venta_manual' | 'demasiados_intentos' | 'parametros_invalidos' |
//                    'metodo_no_permitido' | 'no_autenticado' | 'sandbox_restringido' |
//                    'error_interno' | 'creacion_en_curso' | 'creacion_pendiente' |
//                    'ampliacion_cambiada' }
//
// Flujo: JWT (JSON Web Token, credencial de la cuenta) del solicitante → autorización de compra → precio SIEMPRE en el servidor
// (app_precios, la verdad en la Base de Datos (BD); _shared/pricing.ts como respaldo — jamás del cliente) →
// CLASIFICACIÓN del tipo de compra por módulo (_shared/purchaseType.ts, la misma lógica que
// /pricing): sin suscripción activa → compra; activa con puestos pedidos ≤ actuales →
// renovación; activa con puestos > actuales → AMPLIACIÓN (solo los puestos adicionales, se
// PRORRATEAN a los días restantes del tramo base); cambio de plan SOLO si el cliente lo pide
// explícito y de verdad cruza individual↔empresarial → verificación del importe esperado
// (409 si difiere, antes de escribir CUALQUIER cosa) → ORDEN REUTILIZABLE: si el MISMO
// intento (módulos/periodo/puestos/monto/modo/tipo + entorno + alcance) ya tiene una orden 'pendiente' sin txn
// de las últimas 2 h (RPC obtener_o_crear_orden_checkout, dentro del lock), se reutiliza su referencia y NO se consume el cap
// de intenciones; si no, fila app_pagos 'pendiente' (service-role vía RPC (función en la Base de Datos invocada a distancia) atómica, con el
// entorno de pasarela sellado al insertar; la tabla rechaza INSERT de clientes) →
// transacción Paddle con ÍTEM NO-CATÁLOGO (precio inline: la venta es multi-módulo con
// descuentos compuestos — no hay producto por combinación) y custom_data = { referencia,
// user_id } (el webhook lo recibe de vuelta). Si Paddle responde un rechazo DEFINITIVO la
// fila queda 'anulada' (no cuenta para el cap); si la red murió sin respuesta, queda
// 'pendiente' y el reintento la reutiliza. El checkout se abre en Paddle.js con el ID de la
// transacción. Preflight CORS (permiso previo entre orígenes) + cabeceras en toda respuesta (functions.invoke manda
// Authorization/apikey).

import {
  calcularTotalOrdenConVerificacion,
  descuentoPorPuestos,
  modulosSinPrecioBd,
  puestosDe,
  type ModuloId,
  type PreciosBd,
} from '../_shared/pricing.ts';
import { alcanceDe, ampliacionesDe, clasificarCompra } from '../_shared/purchaseType.ts';
import {
  clienteAdmin,
  clienteUsuario,
  json,
  paddleConfigurado,
  usuarioPaddlePermitido,
  PADDLE_API_BASE,
  preflight,
} from '../_shared/payment_utils.ts';
import { rolDeJwt } from '../_shared/auth.ts';
import { crearTransaccionDeOrden } from './creacionTransaccion.ts';
import { crearStoreCreacion } from './checkoutStore.ts';
import { interpretarCuerpoCheckout, type CuerpoCheckout } from './checkoutRequest.ts';

/** Entorno de pasarela que se sella en `app_pagos.paddle_entorno`, para no vender ni activar contra el entorno contrario al de la clave configurada.
 *  Ej: base 'https://sandbox-api.paddle.com' → 'sandbox'; cualquier otro valor (producción o sin configurar) → 'production', y paddleConfigurado() lo valida después en el handler antes de usarse. */
const entornoPaddle: 'sandbox' | 'production' =
  PADDLE_API_BASE === 'https://sandbox-api.paddle.com' ? 'sandbox' : 'production';

Deno.serve(async (req: Request) => {
  // Preflight CORS (permiso previo entre orígenes): functions.invoke manda Authorization/apikey ⇒ el navegador
  // exige OPTIONS antes del POST real (sin esto toda llamada browser muere aquí).
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405, req);

  // 1 · Identidad del solicitante. La clave anónima es un JWT (JSON Web Token) válido (rol 'anon'): sin este check
  //     un atacante sin cuenta quema invocaciones edge + getUser() por request hasta el 401.
  const rolJwt = rolDeJwt(req.headers.get('Authorization') ?? '');
  if (rolJwt !== 'authenticated') return json({ error: 'no_autenticado' }, 401, req);
  const supaUser = clienteUsuario(req);
  const {
    data: { user },
  } = await supaUser.auth.getUser();
  if (!user) return json({ error: 'no_autenticado' }, 401, req);

  // 2 · Valida el entorno y, en sandbox, el usuario de prueba configurado.
  if (!paddleConfigurado()) {
    console.error(
      'crear-checkout: PADDLE_API_BASE y PADDLE_API_KEY deben corresponder al mismo entorno',
    );
    return json({ error: 'pasarela_no_configurada' }, 500, req);
  }
  if (!usuarioPaddlePermitido(user.id)) return json({ error: 'sandbox_restringido' }, 403, req);

  // 3 · Las ventas reales requieren activar suscripciones. El usuario de sandbox
  // puede probar un pago sin cambiar el acceso del resto de usuarios.
  const admin = clienteAdmin();
  if (PADDLE_API_BASE === 'https://api.paddle.com') {
    const { data: habilitadas, error: errHab } = await admin.rpc('suscripciones_habilitadas');
    if (errHab) {
      console.error('crear-checkout: gate suscripciones_habilitadas:', errHab.message);
      return json({ error: 'error_interno' }, 500, req);
    }
    if (habilitadas !== true) return json({ error: 'suscripciones_deshabilitadas' }, 400, req);
  }

  // 4 · Payload saneado.
  let body: CuerpoCheckout;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'parametros_invalidos' }, 400, req);
  }
  const interpretado = interpretarCuerpoCheckout(body);
  if (!interpretado) return json({ error: 'parametros_invalidos' }, 400, req);
  const { modulos, periodo, puestos, modoSolicitado, tipoSolicitado } = interpretado;

  // 5 · Precio SIEMPRE server-side, desde app_precios (la verdad en BD — cambiar precio
  //     = UPDATE en SQL Editor, sin deploy); si la fila del módulo falta o trae un valor
  //     no positivo, el cobro se bloquea (gate 5a). ≥25 puestos = venta manual (negociado).
  // FAIL-CLOSED: si la lectura de la verdad (app_precios) falla, NO se cobra con
  // literales viejos — el cliente podría estar mostrando precios de BD distintos.
  const { data: preciosRows, error: errPrecios } = await admin
    .from('app_precios')
    .select('modulo, precio_mensual_centavos, precio_semestral_centavos, precio_anual_centavos');
  if (errPrecios) {
    console.error('crear-checkout: app_precios ilegible:', errPrecios.message);
    return json({ error: 'error_interno' }, 500, req);
  }
  const preciosBd: Partial<Record<ModuloId, PreciosBd>> = {};
  for (const r of preciosRows ?? []) {
    const modulo: unknown = r.modulo;
    if (modulo !== 'flow' && modulo !== 'manage') continue;
    const mensual = Number(r.precio_mensual_centavos);
    const semestral = Number(r.precio_semestral_centavos);
    const anual = Number(r.precio_anual_centavos);
    if ([mensual, semestral, anual].every((n) => Number.isFinite(n) && n > 0)) {
      preciosBd[modulo] = { mensual, semestral, anual };
    }
  }

  // 5a · Catálogo completo obligatorio (H-4, ronda 4): TODOS los módulos pedidos deben traer
  //      los 3 precios válidos en BD ANTES de clasificar/calcular/reservar. Vacío o parcial →
  //      500 fail-closed sin orden ni transacción Paddle, sin depender del importe del cliente.
  //      Los literales embebidos quedan solo como display en /pricing.
  const sinPrecioBd = modulosSinPrecioBd(modulos, preciosBd);
  if (sinPrecioBd.length > 0) {
    console.error(
      `crear-checkout: app_precios incompleto para ${sinPrecioBd.join(',')} — fail-closed, sin orden ni transacción`,
    );
    return json({ error: 'error_interno' }, 500, req);
  }

  // 5b · Clasificación del tipo de compra: la MISMA lógica pura que usa /pricing
  //      (purchaseType.ts) contra las suscripciones REALES del usuario (service client —
  //      el cliente no puede mentir su cupo actual; el tipo 'cambio_plan' solo entra si el
  //      cliente lo pidió explícito Y de verdad cruza individual↔empresarial).
  const { data: subsRows, error: errSubs } = await admin.rpc('estado_cupo_compra', {
    p_titular: user.id,
  });
  if (errSubs) {
    console.error('crear-checkout: app_suscripciones ilegible:', errSubs.message);
    return json({ error: 'error_interno' }, 500, req);
  }
  const clasificacion = clasificarCompra({
    modulos,
    modoSolicitado,
    puestos,
    suscripciones: (subsRows ?? []) as Parameters<typeof clasificarCompra>[0]['suscripciones'],
    tipoSolicitado,
  });
  if (Array.isArray(body.ampliacionesEsperadas)) {
    const actuales = clasificacion.detalles.filter((detalle) => detalle.tipo === 'ampliacion');
    const coinciden =
      actuales.length === body.ampliacionesEsperadas.length &&
      actuales.every((actual, indice) => {
        const esperado = (body.ampliacionesEsperadas as unknown[])[indice];
        if (typeof esperado !== 'object' || !esperado) return false;
        const { modulo, cupo, fin } = esperado as Record<string, unknown>;
        return (
          modulo === actual.modulo &&
          cupo === actual.puestosActuales &&
          typeof fin === 'string' &&
          Date.parse(fin) === Date.parse(actual.fechaFinBase ?? '')
        );
      });
    if (!coinciden) return json({ error: 'ampliacion_cambiada' }, 409, req);
  }
  if (clasificacion.cambioPlanInvalido) {
    // El cliente pidió cambio de plan sin cruce real de modalidad: pedido inconsistente.
    return json({ error: 'parametros_invalidos' }, 400, req);
  }

  const {
    totalCentavos: total,
    desglose,
    importeConfirmado,
  } = calcularTotalOrdenConVerificacion(
    modulos,
    periodo,
    puestos,
    preciosBd,
    body.importeEsperadoCentavos,
    ampliacionesDe(clasificacion),
  );
  // Alcance ACEPTADO (H-01): cupo/fecha/fin/importe por módulo, calculados AQUÍ. La BD lo
  // aplica al activar o manda la orden a revisión si la vigencia cambió mientras pagaba.
  const alcance = alcanceDe(clasificacion, desglose, entornoPaddle);
  const totalPuestos = modulos.reduce((s, m) => s + puestosDe(puestos, m), 0);
  if (descuentoPorPuestos(totalPuestos) === null) return json({ error: 'venta_manual' }, 400, req);
  if (!Number.isFinite(total) || total <= 0)
    return json({ error: 'parametros_invalidos' }, 400, req);

  // 5b · Confirmación del importe: si el cliente mandó lo que SU pantalla mostró y difiere del
  //     total REAL (un UPDATE en app_precios entre render y pago), se aborta ANTES de crear
  //     fila de pago o transacción — nadie paga a ciegas un precio que no vio.
  if (importeConfirmado === false) {
    console.warn('crear-checkout: importe esperado ≠ total server — respondiendo precio_cambiado');
    return json(
      { error: 'precio_cambiado', totalCentavos: total, moneda: 'USD', desglose },
      409,
      req,
    );
  }

  // 6+7 · Orden reutilizable + fila de pago pendiente vía RPC (función en la Base de Datos invocada a distancia) atómica. La búsqueda de orden
  //     EQUIVALENTE vive DENTRO del RPC obtener_o_crear_orden_checkout bajo el advisory
  //     lock por usuario (migración 20261216000000): dos checkouts simultáneos del mismo
  //     intento ya no crean dos órdenes (antes el SELECT corría fuera del lock). Mismo
  //     intento = módulos/periodo/puestos/monto/modo/tipo + paddle_entorno estricto +
  //     alcance económico (etiqueta: fechaEfecto difiere segundos entre reintentos) con
  //     una orden 'pendiente' sin txn de las últimas 2 h → reutiliza su referencia sin
  //     consumir el cap de 5 intenciones/h. Entorno/alcance distinto → orden nueva (respeta
  //     el cap). NULL = cap agotado. La reserva de transacción única por referencia sigue
  //     intacta en el paso 8 (sin romperla).
  const puestosPorModulo: Record<string, number> = {};
  for (const m of modulos) puestosPorModulo[m] = puestosDe(puestos, m);
  const { data: orden, error: errPago } = await admin.rpc('obtener_o_crear_orden_checkout', {
    p_uid: user.id,
    p_referencia: crypto.randomUUID(),
    p_modulos: modulos,
    p_periodo: periodo,
    p_monto: total,
    p_puestos: puestosPorModulo,
    p_entorno: entornoPaddle,
    p_modo: clasificacion.modo,
    p_tipo_compra: clasificacion.tipoCompra,
    p_alcance: alcance,
  });
  if (errPago) {
    console.error('crear-checkout: obtener_o_crear_orden_checkout:', errPago.message);
    return json({ error: 'error_interno' }, 500, req);
  }
  if (!orden || typeof orden.referencia !== 'string') {
    return json({ error: 'demasiados_intentos' }, 429, req);
  }
  const referencia = orden.referencia;
  if (orden.reutilizada === true) {
    console.warn('crear-checkout: reutilizando orden abierta', referencia);
  }

  // 8 · Transacción Paddle RESERVADA en la orden (H-02): dos requests paralelas del mismo
  //     intento ya no crean dos transacciones cobrables. La primera reserva la fila
  //     (reservar_creacion_transaccion) y crea; las demás reciben 409 creacion_en_curso y
  //     el cliente reintenta solo. Si una respuesta se perdió, el siguiente intento
  //     concilia por custom_data.referencia antes de crear otra. Ítem NO-CATÁLOGO (precio
  //     inline: la venta es multi-módulo con descuentos compuestos), tax_mode 'internal'
  //     (el impuesto va INCLUIDO en el precio anunciado) y unit_price.amount STRING.
  // Timeout de 20 s por llamada a Paddle: sin respuesta definitiva, la creación queda no definitiva y la reserva pasa a 'incierto' para conciliar en el siguiente intento.
  const store = crearStoreCreacion({
    admin,
    userId: user.id,
    descripcion: `CivilCardex ${modulos.join(' + ')} (${periodo})`,
    totalCentavos: total,
  });

  let resultado;
  try {
    resultado = await crearTransaccionDeOrden(referencia, store);
  } catch (e) {
    console.error('crear-checkout: reserva/creación:', e instanceof Error ? e.message : e);
    return json({ error: 'error_interno' }, 500, req);
  }
  if (!resultado.ok) {
    if (resultado.senal === 'EN_CURSO') {
      return json({ error: 'creacion_en_curso' }, 409, req);
    }
    if (resultado.senal === 'INCIERTO') {
      return json({ error: 'creacion_pendiente' }, 503, req);
    }
    // Rechazo definitivo: la orden ya quedó anulada (no consume el cap) y el siguiente
    // intento del usuario abre una orden nueva.
    return json({ error: 'pasarela_no_configurada' }, 502, req);
  }

  return json(
    {
      transactionId: resultado.transactionId,
      checkoutUrl: resultado.checkoutUrl,
      referencia,
      totalCentavos: total,
      moneda: 'USD',
      tipoCompra: clasificacion.tipoCompra,
      desglose,
    },
    undefined,
    req,
  );
});
