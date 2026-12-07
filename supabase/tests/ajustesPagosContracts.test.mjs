// Contratos de AJUSTES DE PAGO (ronda 3 de suscripciones, 2026-12-03): reembolsos y
// contracargos de Paddle sobre compras que ya activaron tramos. Dos capas:
//   · Unitario puro con store mockeado (patrón paymentContracts): la clasificación del
//     edge — (action, type, status) de Paddle → acción de la política; acciones fuera de
//     política y estados sin efecto no llaman a la RPC; el monto se normaliza.
//   · Replay REAL de migraciones en PGlite (bootstrap de vigenciaTramosContracts, sin
//     stubs): la política SQL de registrar_ajuste_pago — reembolso total y contracargo
//     revocan SOLO los tramos de esa orden y reproyectan por módulo, parcial pasa la
//     orden a revisión sin tocar tramos, reversión restaura, reenvío idempotente y
//     ajuste de una txn desconocida sin efecto. Base desechable, sin servicios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  clasificarAjuste,
  montoAjusteCentavos,
  processAdjustmentEvent,
} from '../functions/paddle-webhook/adjustmentEvent.ts';

// ═══ Capa unitaria: clasificación del edge antes de tocar la BD ════════════════════════
// (action, type) del evento real del SDK 3.12 → acción de la política aprobada.
test('clasificarAjuste: refund full/partial y chargeback/reverse según el SDK de Paddle', () => {
  assert.equal(clasificarAjuste('refund', 'full'), 'reembolso_total');
  assert.equal(clasificarAjuste('refund', 'partial'), 'reembolso_parcial');
  assert.equal(clasificarAjuste('refund', null), 'reembolso_parcial'); // sin type → conservador
  assert.equal(clasificarAjuste('chargeback', 'full'), 'contracargo');
  assert.equal(clasificarAjuste('chargeback', 'partial'), 'contracargo'); // la disputa impugna la orden
  assert.equal(clasificarAjuste('chargeback_reverse', 'full'), 'reversion');
  // Fuera de política: el crédito acredita saldo (no devuelve dinero) y el warning es un
  // aviso previo — ni revocan ni marcan revisión.
  assert.equal(clasificarAjuste('credit', 'full'), null);
  assert.equal(clasificarAjuste('credit_reverse', 'full'), null);
  assert.equal(clasificarAjuste('chargeback_warning', 'full'), null);
  assert.equal(clasificarAjuste('chargeback_warning_reverse', 'full'), null);
});

test('montoAjusteCentavos: total firmado de Paddle a centavos absolutos; basura → null', () => {
  assert.equal(montoAjusteCentavos('2500'), 2500);
  assert.equal(montoAjusteCentavos('-2500'), 2500); // el ajuste llega negativo; el monto es lo devuelto
  assert.equal(montoAjusteCentavos('0'), 0);
  assert.equal(montoAjusteCentavos('12x00'), null);
  assert.equal(montoAjusteCentavos(undefined), null);
  assert.equal(montoAjusteCentavos(2500), null); // siempre string en el SDK
});

// Fixture del ajuste: forma real de adjustment.created (paddle-node-sdk 3.12.0,
// IAdjustmentNotificationResponse — camelCase tras el unmarshal del SDK). No son datos reales.
const refundFull = {
  eventType: 'adjustment.created',
  occurredAt: '2026-12-03T10:00:00Z',
  data: {
    id: 'adj_01m87kb8may8jn1z4yvbh4gpps',
    action: 'refund',
    type: 'full',
    status: 'approved',
    transactionId: 'txn_01m87kb8may8jn1z4yvbh4gpps',
    reason: 'Customer request',
    totals: { total: '-2500', currencyCode: 'USD' },
  },
};

function storeQueResponde(resultado) {
  const llamadas = [];
  return {
    llamadas,
    store: {
      registrar: async (ajuste) => {
        llamadas.push(ajuste);
        return { resultado, duplicado: false };
      },
    },
  };
}

test('reembolso total aprobado llega a la RPC con la acción y el monto normalizados', async () => {
  const f = storeQueResponde('tramos_revocados');
  assert.equal(await processAdjustmentEvent(refundFull, f.store), 'tramos_revocados');
  assert.deepEqual(f.llamadas, [
    {
      adjustmentId: 'adj_01m87kb8may8jn1z4yvbh4gpps',
      txnId: 'txn_01m87kb8may8jn1z4yvbh4gpps',
      accion: 'reembolso_total',
      montoCentavos: 2500,
      motivo: 'Customer request',
      occurredAt: '2026-12-03T10:00:00Z',
    },
  ]);
});

test('el resultado de la política pasa tal cual (duplicado lo marca el registro del webhook)', async () => {
  const f = storeQueResponde('sin_efecto');
  const evento = structuredClone(refundFull);
  evento.data.transactionId = 'txn_otra_desconocida';
  assert.equal(await processAdjustmentEvent(evento, f.store), 'sin_efecto');
  const r = storeQueResponde('revertido');
  r.store.registrar = async () => ({ resultado: 'revertido', duplicado: true });
  assert.equal(await processAdjustmentEvent(refundFull, r.store), 'revertido');
});

test('parcial → reembolso_parcial; contracargo → contracargo; reverse → reversion', async () => {
  const parcial = structuredClone(refundFull);
  parcial.data.type = 'partial';
  parcial.data.totals.total = '500';
  const f1 = storeQueResponde('revision');
  assert.equal(await processAdjustmentEvent(parcial, f1.store), 'revision');
  assert.equal(f1.llamadas[0].accion, 'reembolso_parcial');

  const chargeback = structuredClone(refundFull);
  chargeback.data.action = 'chargeback';
  chargeback.data.type = 'full';
  const f2 = storeQueResponde('tramos_revocados');
  assert.equal(await processAdjustmentEvent(chargeback, f2.store), 'tramos_revocados');
  assert.equal(f2.llamadas[0].accion, 'contracargo');

  const reversal = structuredClone(refundFull);
  reversal.eventType = 'adjustment.updated'; // la reversión puede llegar como updated
  reversal.data.action = 'chargeback_reverse';
  const f3 = storeQueResponde('revertido');
  assert.equal(await processAdjustmentEvent(reversal, f3.store), 'revertido');
  assert.equal(f3.llamadas[0].accion, 'reversion');
});

test('fuera de política o sin efecto monetario NO llama a la RPC', async () => {
  const f = storeQueResponde('tramos_revocados');
  const credit = structuredClone(refundFull);
  credit.data.action = 'credit';
  assert.equal(await processAdjustmentEvent(credit, f.store), 'ignorado:accion_no_gestionada');
  const warning = structuredClone(refundFull);
  warning.data.action = 'chargeback_warning';
  assert.equal(await processAdjustmentEvent(warning, f.store), 'ignorado:accion_no_gestionada');
  for (const status of ['pending_approval', 'rejected', 'reversed']) {
    const e = structuredClone(refundFull);
    e.data.status = status;
    assert.equal(await processAdjustmentEvent(e, f.store), `ignorado:ajuste_${status}`);
  }
  assert.deepEqual(f.llamadas, [], 'ningún caso filtrado tocó la RPC');
});

test('evento ajeno o sin id → ignored; un fallo de la RPC se propaga (Paddle reintenta)', async () => {
  const f = storeQueResponde('tramos_revocados');
  assert.equal(
    await processAdjustmentEvent({ eventType: 'transaction.refunded' }, f.store),
    'ignored:tipo_no_ajuste',
  );
  const sinId = structuredClone(refundFull);
  sinId.data.id = undefined;
  assert.equal(await processAdjustmentEvent(sinId, f.store), 'ignored:tipo_no_ajuste');
  const roto = {
    ...storeQueResponde('tramos_revocados'),
    store: { registrar: async () => { throw new Error('temporal'); } },
  };
  await assert.rejects(processAdjustmentEvent(refundFull, roto.store), /temporal/);
  assert.deepEqual(f.llamadas, []);
});

// ═══ Capa SQL: la política de registrar_ajuste_pago contra migraciones reales ══════════
test('Política SQL de ajustes: revoca solo esa orden, reproyecta, parcial/reversión/idempotencia', async () => {
  const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
  const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url));
  const owner = '20000000-0000-4000-8000-000000000001';
  const other = '20000000-0000-4000-8000-000000000002';
  const tercero = '20000000-0000-4000-8000-000000000003';

  const apply = async (name) => {
    const sql = await readFile(`${migrationsDir}${name}.sql`, 'utf8');
    try {
      await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  };
  const filas = async (sql, params = []) => (await db.query(sql, params)).rows;
  const ajustar = (adjId, txnId, accion, monto = null, motivo = null, occurredAt = null) =>
    db.query(
      'select public.registrar_ajuste_pago($1, $2, $3, $4::bigint, $5, $6::text, coalesce($7::timestamptz, now())) as r',
      [adjId, txnId, accion, monto, motivo, 'production', occurredAt],
    );

  const db = new PGlite();
  try {
    // ── Bootstrap sintético (roles, auth, storage) + tablas cf/cm mínimas ─────────────
    // Igual al de vigenciaTramosContracts: las migraciones bajo replay crean funciones que
    // tocan storage, cf_* y cm_*, así que existen antes del replay.
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key, email text);
      create function auth.uid() returns uuid stable language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon;
      create schema storage;
      create table storage.buckets(id text primary key, name text, public boolean);
      create table storage.objects(bucket_id text, name text primary key);
      alter table storage.objects enable row level security;
      create function storage.foldername(text) returns text[] language sql immutable as
        $$ select string_to_array($1, '/') $$;
      grant usage on schema storage to authenticated, anon;
      grant select, insert, update, delete on storage.objects to authenticated, anon;
      create table public.cf_proyectos (
        id uuid primary key default gen_random_uuid(), user_id uuid not null,
        codigo text unique not null, nombre text not null
      );
      create table public.cf_proyecto_general (
        proyecto_id uuid primary key references public.cf_proyectos(id) on delete cascade,
        user_id uuid not null, nombre text, pais text, pais_codigo text, uso text
      );
      insert into auth.users (id, email) values
        ('${owner}', 'ajustes-owner@test.local'),
        ('${other}', 'ajustes-other@test.local'),
        ('${tercero}', 'ajustes-tercero@test.local');
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant all on functions
        to anon, authenticated, service_role;
    `);

    // ── Replay REAL en orden de despliegue (cadena de vigenciaTramosContracts + 00005) ──
    await apply('20260730000002_civilflow_storage');
    await apply('20260814000001_cm_schema');
    await db.exec(`
      alter table public.cm_config add column if not exists config_listas jsonb default '{}'::jsonb;
      alter table public.cm_config add column if not exists categorias_apu jsonb default '[]'::jsonb;
    `);
    await apply('20260903000000_cm_presupuesto_snaps');
    await apply('20260924000000_suscripciones');
    await apply('20260928000003_precios_bd_y_cota');
    await apply('20260928000004_rename_familia_suscripciones');
    await apply('20261001000000_semestral_descuentos');
    await apply('20261002000001_usd_lemon');
    await apply('20261004000000_suscripciones_empresa');
    await apply('20261005000020_hardening_uuid_seguro_y_anon');
    await apply('20261118000000_cm_doctrina_fixes');
    await apply('20261123000000_cm_save_integrity');
    await apply('20261123000001_cm_read_scope');
    await apply('20261127000000_cm_save_parcial_y_cierre');
    await apply('20261124000001_paddle_fulfillment');
    await apply('20261124000002_paddle_state');
    await apply('20261124000003_subscription_emails');
    await apply('20261125000000_failed_payment_emails');
    await apply('20261125000001_failed_payment_email_expiry');
    await apply('20261203000001_catalogo_publico');
    await apply('20261203000002_candado_vigencia');
    await apply('20261203000003_ordenes_recuperables');
    await apply('20261203000004_vigencia_tramos');
    await apply('20261203000005_ajustes_pagos');
    await apply('20261204000003_reversion_contracargo');
    await apply('20261207000000_ajustes_pendientes');

    assert.equal(
      String((await filas('select public.deployment_schema_version() as v'))[0].v),
      '20261207000000',
    );

    // ── Datos: owner con dos órdenes flow (la primera cubre flow+manage) y otro usuario ──
    await db.exec(`update public.app_config set valor = true where clave = 'suscripciones_activas';`);
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values
        ('ref-1', '${owner}', array['flow', 'manage'], 'mensual', 4500, 'pendiente', 'txn_1',
         '{"flow":1,"manage":1}'::jsonb, 'production'),
        ('ref-2', '${owner}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_2',
         '{"flow":2}'::jsonb, 'production'),
        ('ref-3', '${other}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_3',
         '{"flow":1}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-1', 'txn_1')");
    await db.query("select public.activar_suscripciones('ref-2', 'txn_2')");
    await db.query("select public.activar_suscripciones('ref-3', 'txn_3')");
    const orden1 = (await filas(`select id from public.app_pagos where referencia = 'ref-1'`))[0].id;
    const orden2 = (await filas(`select id from public.app_pagos where referencia = 'ref-2'`))[0].id;
    const acceso = (uid, modulo) =>
      filas('select public.acceso_modulo($1, $2) as a', [uid, modulo]).then((r) => r[0].a);
    const tramosDe = (pagoId) =>
      filas(
        `select modulo, estado from public.app_vigencia_tramos where pago_id = $1 order by modulo`,
        [pagoId],
      );
    const proyeccion = (uid, modulo) =>
      filas(
        `select estado, puestos, extract(epoch from (fecha_fin - now())) as fin_delta
           from public.app_suscripciones where user_id = $1 and modulo = $2`,
        [uid, modulo],
      ).then((r) => (r[0] ? r[0] : null));

    assert.equal(await acceso(owner, 'flow'), true);
    assert.equal(await acceso(owner, 'manage'), true);
    assert.equal(await acceso(other, 'flow'), true);

    // ══ 1) Ajuste de una txn desconocida → queda PENDIENTE (la orden puede vincularse luego) ═
    const ajena = (await ajustar('adj_ajena', 'txn_de_otra_plataforma', 'reembolso_total', 9900))
      .rows[0].r;
    assert.deepEqual(ajena, { resultado: 'pendiente', duplicado: false });
    assert.equal(
      (await filas(`select pago_id from public.app_pago_ajustes where adjustment_id = 'adj_ajena'`))[0]
        .pago_id,
      null,
    );
    assert.equal((await tramosDe(orden1)).every((t) => t.estado === 'vigente'), true);

    // ══ 2) Reembolso total de ref-1 → SOLO sus tramos (flow Y manage) revocados ══════
    const r1 = (await ajustar('adj_1', 'txn_1', 'reembolso_total', 4500, 'Customer request')).rows[0].r;
    assert.deepEqual(r1, { resultado: 'tramos_revocados', duplicado: false });
    assert.deepEqual(
      (await tramosDe(orden1)).map((t) => [t.modulo, t.estado]),
      [
        ['flow', 'revocado'],
        ['manage', 'revocado'],
      ],
    );
    assert.equal((await tramosDe(orden2)).every((t) => t.estado === 'vigente'), true, 'la otra orden intacta');
    assert.deepEqual(
      (await filas(`select estado, motivo_revision from public.app_pagos where id = $1`, [orden1]))[0],
      { estado: 'revision', motivo_revision: 'reembolso_total' },
    );
    // manage NO tiene otros tramos: proyección cancelada y acceso caído.
    const manageProj = await proyeccion(owner, 'manage');
    assert.equal(manageProj.estado, 'cancelada');
    assert.ok(Math.abs(manageProj.fin_delta) < 60, 'fecha_fin = now() al cancelar');
    assert.equal(await acceso(owner, 'manage'), false);
    // flow SÍ tiene la renovación de ref-2: proyección activa sobre el tramo restante,
    // con el cupo de HOY (2 puestos — la renovación anticipada sube el cupo al instante).
    const finTramo2 = (
      await filas(
        `select extract(epoch from (fin - now())) as d from public.app_vigencia_tramos where pago_id = $1`,
        [orden2],
      )
    )[0].d;
    const flowProj = await proyeccion(owner, 'flow');
    assert.equal(flowProj.estado, 'activa');
    assert.equal(flowProj.puestos, 2);
    assert.ok(Math.abs(flowProj.fin_delta - finTramo2) < 60, 'proyección = fin del tramo restante');
    assert.equal(await acceso(owner, 'flow'), true);

    // ══ 3) Reenvío del MISMO ajuste → duplicado, sin doble revocación ════════════════
    const r1b = (await ajustar('adj_1', 'txn_1', 'reembolso_total', 4500, 'Customer request')).rows[0].r;
    assert.deepEqual(r1b, { resultado: 'tramos_revocados', duplicado: true });
    assert.equal(
      await filas(`select count(*) as n from public.app_vigencia_tramos
                    where pago_id = $1 and estado = 'revocado'`, [orden1]).then((r) => r[0].n),
      2,
      'los mismos 2 tramos revocados, no más',
    );
    assert.equal((await filas(`select count(*) as n from public.app_pago_ajustes`))[0].n, 2);

    // ══ 4) Contracargo de ref-2 → idéntico a reembolso total, con su motivo ══════════
    const r2 = (await ajustar('adj_2', 'txn_2', 'contracargo', 2500, 'Fraudulent')).rows[0].r;
    assert.deepEqual(r2, { resultado: 'tramos_revocados', duplicado: false });
    assert.deepEqual(
      (await tramosDe(orden2)).map((t) => [t.modulo, t.estado]),
      [['flow', 'revocado']],
    );
    assert.deepEqual(
      (await filas(`select estado, motivo_revision from public.app_pagos where id = $1`, [orden2]))[0],
      { estado: 'revision', motivo_revision: 'contracargo' },
    );
    // Sin tramos vigentes de flow: proyección cancelada y el titular pierde el acceso.
    const flowCancelada = await proyeccion(owner, 'flow');
    assert.equal(flowCancelada.estado, 'cancelada');
    assert.equal(await acceso(owner, 'flow'), false);
    // La reversión de adj_2 aún no existe; el ajuste ajeno/parcial de otras órdenes no cruza.
    assert.equal(await acceso(other, 'flow'), true, 'otro usuario jamás se entera');

    // ══ 5) Reversión del contracargo (disputa ganada) → tramos de ref-2 devueltos ════
    const r3 = (await ajustar('adj_3', 'txn_2', 'reversion')).rows[0].r;
    assert.deepEqual(r3, { resultado: 'revertido', duplicado: false });
    assert.deepEqual(
      (await tramosDe(orden2)).map((t) => [t.modulo, t.estado]),
      [['flow', 'vigente']],
    );
    const flowRevertida = await proyeccion(owner, 'flow');
    assert.equal(flowRevertida.estado, 'activa');
    assert.equal(flowRevertida.puestos, 2);
    assert.equal(await acceso(owner, 'flow'), true);
    // H-06: la orden vuelve a aprobada y sin motivo — orden y acceso concuerdan.
    assert.deepEqual(
      (await filas(`select estado, motivo_revision from public.app_pagos where id = $1`, [orden2]))[0],
      { estado: 'aprobado', motivo_revision: null },
    );
    // Reenvío de la reversión: duplicado, sin segundo efecto.
    const r3b = (await ajustar('adj_3', 'txn_2', 'reversion')).rows[0].r;
    assert.deepEqual(r3b, { resultado: 'revertido', duplicado: true });
    // Los tramos revocados de ref-1 NO vuelven: la reversión es por orden.
    assert.equal((await tramosDe(orden1)).every((t) => t.estado === 'revocado'), true);

    // ══ 6) Reversión sin revocación previa → sin_efecto ══════════════════════════════
    const r4 = (await ajustar('adj_4', 'txn_3', 'reversion')).rows[0].r;
    assert.deepEqual(r4, { resultado: 'sin_efecto', duplicado: false });
    assert.equal((await tramosDe((await filas(`select id from public.app_pagos where referencia = 'ref-3'`))[0].id))
      .every((t) => t.estado === 'vigente'), true);
    assert.deepEqual(
      (await filas(`select estado from public.app_pagos where referencia = 'ref-3'`))[0],
      { estado: 'aprobado' },
      'sin_efecto no marca la orden',
    );

    // ══ 7) Reembolso parcial → revisión SIN tocar tramos ═════════════════════════════
    const r5 = (await ajustar('adj_5', 'txn_3', 'reembolso_parcial', 500, 'Partial goodwill')).rows[0].r;
    assert.deepEqual(r5, { resultado: 'revision', duplicado: false });
    assert.deepEqual(
      (await filas(`select estado, motivo_revision from public.app_pagos where referencia = 'ref-3'`))[0],
      { estado: 'revision', motivo_revision: 'reembolso_parcial' },
    );
    const orden3 = (await filas(`select id from public.app_pagos where referencia = 'ref-3'`))[0].id;
    assert.equal((await tramosDe(orden3)).every((t) => t.estado === 'vigente'), true, 'tramos intactos');
    assert.equal(await acceso(other, 'flow'), true);

    // ══ 8) Parcial + contracargo + reversión: la revisión independiente se conserva ══
    const r6 = (await ajustar('adj_6', 'txn_3', 'contracargo', 2500)).rows[0].r;
    assert.deepEqual(r6, { resultado: 'tramos_revocados', duplicado: false });
    const r7 = (await ajustar('adj_7', 'txn_3', 'reversion')).rows[0].r;
    assert.deepEqual(r7, { resultado: 'revertido', duplicado: false });
    assert.deepEqual(
      (await filas(`select estado, motivo_revision from public.app_pagos where id = $1`, [orden3]))[0],
      { estado: 'revision', motivo_revision: 'reembolso_parcial' },
      'la reversión NO borra la revisión del reembolso parcial',
    );
    assert.equal((await tramosDe(orden3)).every((t) => t.estado === 'vigente'), true);
    assert.equal(await acceso(other, 'flow'), true);

    // ══ 9) Ajuste ANTES de vincular la orden → pendiente y se reprocesa al vincular ══
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values
        ('ref-4', '${tercero}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_4',
         '{"flow":1}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-4', 'txn_4')");
    const orden4 = (await filas(`select id from public.app_pagos where referencia = 'ref-4'`))[0].id;
    // El enlace de la transacción AÚN no llegó (webhook de pago en vuelo).
    await db.exec(`update public.app_pagos set txn_id = null where id = ${orden4};`);
    assert.deepEqual((await ajustar('adj_pre', 'txn_4', 'contracargo', 2500)).rows[0].r, {
      resultado: 'pendiente',
      duplicado: false,
    });
    // Reenvío mientras sigue pendiente: NO devuelve un resultado rancio.
    assert.deepEqual((await ajustar('adj_pre', 'txn_4', 'contracargo', 2500)).rows[0].r, {
      resultado: 'pendiente',
      duplicado: true,
    });
    await db.exec(`update public.app_pagos set txn_id = 'txn_4' where id = ${orden4};`);
    const repro = (await filas(`select public.reprocesar_ajustes_pendientes('txn_4') as r`))[0].r;
    assert.equal(repro.aplicados, 1);
    assert.deepEqual(
      (await filas(`select estado, motivo_revision from public.app_pagos where id = $1`, [orden4]))[0],
      { estado: 'revision', motivo_revision: 'contracargo' },
    );
    assert.equal((await tramosDe(orden4)).every((t) => t.estado === 'revocado'), true);
    assert.equal(await acceso(tercero, 'flow'), false);

    // ══ 10) Eventos fuera de orden: el estado final no depende del orden de llegada ══
    const crearOrden = async (ref, txn) => {
      await db.exec(`
        insert into public.app_pagos
          (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
           puestos_por_modulo, paddle_entorno)
        values ('${ref}', '${tercero}', array['flow'], 'mensual', 2500, 'pendiente', '${txn}',
                '{"flow":1}'::jsonb, 'production');
      `);
      await db.query(`select public.activar_suscripciones('${ref}', '${txn}')`);
      return (await filas(`select id from public.app_pagos where referencia = '${ref}'`))[0].id;
    };
    const orden5 = await crearOrden('ref-5', 'txn_5');
    // La reversión (occurred_at T2) llega ANTES que el contracargo (T1).
    await ajustar('adj_oo_rev', 'txn_5', 'reversion', null, null, '2026-12-05T12:00:00Z');
    await ajustar('adj_oo_cb', 'txn_5', 'contracargo', 2500, null, '2026-12-05T10:00:00Z');
    const orden6 = await crearOrden('ref-6', 'txn_6');
    // Misma historia en orden normal: contracargo (T1) y luego reversión (T2).
    await ajustar('adj_ok_cb', 'txn_6', 'contracargo', 2500, null, '2026-12-05T10:00:00Z');
    await ajustar('adj_ok_rev', 'txn_6', 'reversion', null, null, '2026-12-05T12:00:00Z');
    for (const orden of [orden5, orden6]) {
      assert.equal(
        (await tramosDe(orden)).every((t) => t.estado === 'vigente'),
        true,
        'la reversión deshace el contracargo aunque haya llegado primero',
      );
    }

    // ══ 11) Reversión de contracargo con reembolso TOTAL vigente: conserva el efecto ═══
    const orden7 = await crearOrden('ref-7', 'txn_7');
    await ajustar('adj_rt', 'txn_7', 'reembolso_total', 2500, null, '2026-12-06T09:00:00Z');
    await ajustar('adj_cb7', 'txn_7', 'contracargo', 2500, null, '2026-12-06T10:00:00Z');
    assert.deepEqual(
      (await ajustar('adj_rev7', 'txn_7', 'reversion', null, null, '2026-12-06T11:00:00Z')).rows[0].r,
      { resultado: 'revertido', duplicado: false },
    );
    assert.equal(
      (await tramosDe(orden7)).every((t) => t.estado === 'revocado'),
      true,
      'el reembolso total vigente conserva su efecto',
    );
    assert.deepEqual(
      (await filas(`select estado, motivo_revision from public.app_pagos where id = $1`, [orden7]))[0],
      { estado: 'revision', motivo_revision: 'reembolso_total' },
    );

    // Ledger: una fila por adjustment_id, con su resultado (el ajeno queda pendiente).
    const ledger = Object.fromEntries(
      (await filas(`select adjustment_id, resultado from public.app_pago_ajustes`)).map((a) => [
        a.adjustment_id,
        a.resultado,
      ]),
    );
    assert.equal(ledger.adj_ajena, 'pendiente');
    assert.equal(ledger.adj_1, 'tramos_revocados');
    assert.equal(ledger.adj_3, 'revertido');
    assert.equal(ledger.adj_4, 'sin_efecto');
    assert.equal(ledger.adj_5, 'revision');
    assert.equal(ledger.adj_pre, 'tramos_revocados');
    assert.equal(ledger.adj_oo_rev, 'sin_efecto');
    assert.equal(ledger.adj_oo_cb, 'tramos_revocados');
    assert.equal(ledger.adj_ok_rev, 'revertido');
    assert.equal(ledger.adj_rt, 'tramos_revocados');
    assert.equal(ledger.adj_rev7, 'revertido');

    console.log('Contratos de ajustes: pendiente se reprocesa, duplicado sin efecto doble, fuera de orden converge y la reversión respeta el reembolso vigente OK');
  } finally {
    await db.close();
  }
});
