// Contratos DENO del SDK de Paddle (npm:@paddle/paddle-node-sdk): verifica la firma HMAC
// del webhook sobre el cuerpo CRUDO, enruta el espejo cliente/suscripción a sus RPC
// (llamadas a procedimientos remotos) y registra el evento final. La API key y el secreto
// son ficticios de sandbox; sin red ni servicios.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Environment, EventName, Paddle } from 'npm:@paddle/paddle-node-sdk@3.12.0';
import { sincronizarEvento, sincroniza } from '../functions/paddle-webhook/syncEvent.ts';
import { registrarEvento, etiquetaResultado } from '../functions/paddle-webhook/registrarEvento.ts';

const sdk = new Paddle('pdl_sdbx_apikey_fixture', { environment: Environment.sandbox });
const secreto = 'secreto-de-firma-de-prueba';
const fecha = '2026-11-24T18:11:05.000Z';

/** Firma Paddle: HMAC-SHA256 (hash con clave) de `ts:cuerpo` con el secreto del destino,
 *  en formato `ts=<segundos>;h1=<hex>`. Ej: firmar('{"a":1}', 1730000000) lleva ese ts. */
function firmar(raw: string, ts = Math.floor(Date.now() / 1000)) {
  return `ts=${ts};h1=${createHmac('sha256', secreto).update(`${ts}:${raw}`).digest('hex')}`;
}

Deno.test('el SDK verifica el cuerpo crudo con el secreto del destino', async () => {
  const raw = '{ "event_type": "customer.created", "data": {"email": "paddle@example.com"}}';
  const firma = firmar(raw);
  const event = await sdk.webhooks.unmarshal(raw, secreto, firma);
  assert.equal(event.eventType, EventName.CustomerCreated);
  await assert.rejects(sdk.webhooks.unmarshal(JSON.stringify(JSON.parse(raw)), secreto, firma));
  await assert.rejects(sdk.webhooks.unmarshal(raw, 'clave-distinta', firma));
  await assert.rejects(sdk.webhooks.unmarshal(raw, secreto, firmar(raw, 1)));
});

Deno.test('enruta clientes y suscripciones con la fecha emitida por Paddle', async () => {
  const llamadas: { nombre: string; args: Record<string, unknown> }[] = [];
  const admin = {
    rpc: async (nombre: string, args: Record<string, unknown>) => {
      llamadas.push({ nombre, args });
      return { error: null };
    },
  } as unknown as Parameters<typeof sincronizarEvento>[1];
  const customerId = 'ctm_11111111111111111111111111';
  for (const [event_type, data] of [
    ['customer.updated', { id: customerId, email: 'paddle@example.com' }],
    [
      'subscription.updated',
      {
        id: 'sub_11111111111111111111111111',
        customer_id: customerId,
        status: 'active',
        billing_cycle: { interval: 'month', frequency: 1 },
        items: [],
        scheduled_change: { action: 'cancel', effective_at: fecha },
      },
    ],
    ['paddle.future_event', {}],
  ] as const) {
    const raw = JSON.stringify({ event_type, data, occurred_at: fecha });
    const event = await sdk.webhooks.unmarshal(raw, secreto, firmar(raw));
    await sincronizarEvento(event, admin);
  }
  assert.deepEqual(
    llamadas.map(({ nombre }) => nombre),
    ['sincronizar_paddle_cliente', 'sincronizar_paddle_suscripcion'],
  );
  assert.equal(llamadas[0].args.p_evento_en, fecha);
  assert.equal(llamadas[1].args.p_estado, 'active');
  assert.equal(llamadas[1].args.p_cambio_programado, 'cancel');
  assert.equal(llamadas[1].args.p_cambio_en, fecha);
});

Deno.test(
  'el registro de eventos lleva event_id, txn y referencia a la BD, y marca reenvíos',
  async () => {
    const raw = JSON.stringify({
      event_id: 'evt_123',
      event_type: 'transaction.paid',
      occurred_at: fecha,
      data: {
        id: 'txn_01m87kb8may8jn1z4yvbh4gpps',
        status: 'paid',
        customer_id: 'ctm_01m87kb8may8jn1z4yvbh4gpps',
        custom_data: { referencia: 'order-1', user_id: 'u1' },
        // El constructor de TransactionNotification exige arrays y detalles presentes.
        items: [],
        payments: [],
        details: {
          tax_rates_used: [],
          line_items: [],
          totals: { grand_total: '2500', balance: '0', currency_code: 'USD' },
        },
      },
    });
    const event = await sdk.webhooks.unmarshal(raw, secreto, firmar(raw));
    const llamadas: Record<string, unknown>[] = [];
    const admin = {
      rpc: async (_nombre: string, args: Record<string, unknown>) => {
        llamadas.push(args);
        return { data: true, error: null };
      },
    } as unknown as Parameters<typeof registrarEvento>[0];
    assert.equal(await registrarEvento(admin, event, 'sandbox', 'activado'), true);
    assert.deepEqual(llamadas[0], {
      p_event_id: 'evt_123',
      p_tipo_evento: 'transaction.paid',
      p_resultado: 'activado',
      p_referencia: 'order-1',
      p_txn_id: 'txn_01m87kb8may8jn1z4yvbh4gpps',
      p_occurred_at: fecha,
      p_entorno: 'sandbox',
    });
    // El edge registra el resultado FINAL tras procesar; sin custom_data legible → null.
    const eventoAjeno = await sdk.webhooks.unmarshal(
      JSON.stringify({
        event_id: 'evt_456',
        event_type: 'paddle.future_event',
        occurred_at: fecha,
        data: { id: 42, custom_data: 'no-es-un-objeto' },
      }),
      secreto,
      firmar(
        JSON.stringify({
          event_id: 'evt_456',
          event_type: 'paddle.future_event',
          occurred_at: fecha,
          data: { id: 42, custom_data: 'no-es-un-objeto' },
        }),
      ),
    );
    llamadas.length = 0;
    assert.equal(
      await registrarEvento(admin, eventoAjeno, 'sandbox', 'ignorado:tipo_no_gestionado'),
      true,
    );
    assert.equal(llamadas[0].p_referencia, null);
    assert.equal(llamadas[0].p_txn_id, null); // id no-string no se manda como txn
    assert.equal(llamadas[0].p_tipo_evento, 'paddle.future_event');
  },
);

Deno.test('las etiquetas del registro traducen los resultados del procesador de pagos', () => {
  assert.equal(etiquetaResultado('activated'), 'activado');
  assert.equal(etiquetaResultado('review'), 'revision');
  assert.equal(etiquetaResultado('unbound'), 'unbound');
  assert.equal(etiquetaResultado('duplicado'), 'duplicado');
  assert.equal(etiquetaResultado('entorno_distinto'), 'entorno_distinto');
  assert.equal(etiquetaResultado('invalid:balance_pendiente'), 'invalid:balance_pendiente');
  assert.equal(etiquetaResultado('ignored:titular_distinto'), 'ignored:titular_distinto');
  // Enrutado del espejo: cliente/suscripción se sincronizan; lo demás se reconoce sin acción.
  assert.equal(sincroniza('customer.updated'), true);
  assert.equal(sincroniza('subscription.past_due'), true);
  assert.equal(sincroniza('transaction.created'), false);
  assert.equal(sincroniza('paddle.future_event'), false);
});
