// Contratos SQL de la COLA DE CORREOS de suscripción sobre PGlite desechable:
// reclamación por entorno (sandbox ≠ production), un aviso por vigencia y pago
// fallido con ventana de reintento. Los usuarios son ficticios (@example.test),
// sin servicios externos. Las órdenes recuperables viven en
// ordenesRecuperablesContracts.test.mjs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const sandboxUser = '10000000-0000-4000-8000-000000000001';
const productionUser = '10000000-0000-4000-8000-000000000002';


test('la cola distingue entornos y envía un aviso por cada vigencia', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create table public.app_pagos (
        id bigint primary key, user_id uuid, estado text, paddle_customer_id text,
        modulos text[], monto_centavos bigint, moneda text, referencia text, aprobado_at timestamptz
      );
      create table public.app_suscripciones (
        id bigint primary key, user_id uuid, modulo text, estado text, fecha_fin timestamptz
      );
      create table public.app_paddle_customers (customer_id text, entorno text);
      insert into auth.users values
        ('${sandboxUser}', 'sandbox@example.test', now()),
        ('${productionUser}', 'production@example.test', now());
    `);
    const migration = await readFile(
      new URL('../migrations/20261124000003_subscription_emails.sql', import.meta.url),
      'utf8',
    );
    await db.exec(migration);
    await db.exec('alter table public.app_pagos add column txn_id text;');
    await db.exec(
      await readFile(
        new URL('../migrations/20261125000000_failed_payment_emails.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.exec(
      await readFile(
        new URL('../migrations/20261125000001_failed_payment_email_expiry.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.exec(`
      insert into public.app_pagos values
        (1, '${sandboxUser}', 'pendiente', null, array['flow'], 2500, 'USD', 'test', now(), 'sandbox'),
        (2, '${productionUser}', 'pendiente', null, array['manage'], 2500, 'USD', 'live', now(), 'production'),
        (3, '${sandboxUser}', 'pendiente', null, array['manage'], 2500, 'USD', 'decline', null, 'sandbox');
      insert into public.app_suscripciones values
        (1, '${sandboxUser}', 'flow', 'activa', now() + interval '7 days'),
        (2, '${productionUser}', 'manage', 'activa', now() + interval '8 days');
      update public.app_pagos set estado = 'aprobado' where id in (1, 2);
      update public.app_pagos set estado = 'aprobado' where id in (1, 2);
      set role service_role;
    `);
    const sandbox = async () =>
      (
        await db.query("select * from public.reclamar_correos_suscripcion('sandbox', $1)", [
          sandboxUser,
        ])
      ).rows;
    const first = await sandbox();
    assert.deepEqual(first.map(({ tipo }) => tipo).sort(), ['pago', 'vencimiento']);
    assert.ok(
      first.every(
        ({ email, modulos }) => email === 'sandbox@example.test' && modulos[0] === 'flow',
      ),
    );
    assert.deepEqual(await sandbox(), []);
    await db.exec(`
      reset role;
      update public.app_subscription_emails
      set procesar_desde = now() - interval '1 minute' where entorno = 'sandbox';
      update public.app_suscripciones set fecha_fin = now() + interval '1 month' where id = 1;
      set role service_role;
    `);
    const retry = await sandbox();
    assert.deepEqual(
      retry.map(({ clave, intentos }) => [clave, intentos]),
      [['pago/1', 2]],
    );
    const live = (
      await db.query("select * from public.reclamar_correos_suscripcion('production', null)")
    ).rows;
    assert.deepEqual(
      live.map(({ clave, email }) => [clave, email]),
      [['pago/2', 'production@example.test']],
    );

    const failed = async (user = sandboxUser, txn = 'txn_test', mode = 'sandbox') =>
      (
        await db.query(
          "select public.encolar_correo_pago_fallido('decline', $1, $2, $3) as resultado",
          [user, txn, mode],
        )
      ).rows[0].resultado;
    assert.equal(await failed(), 'sin_vincular');
    await db.exec(
      "reset role; update public.app_pagos set txn_id = 'txn_test' where id = 3; set role service_role;",
    );
    assert.equal(await failed(productionUser), 'ignorado');
    assert.equal(await failed(sandboxUser, 'txn_other'), 'ignorado');
    assert.equal(await failed(sandboxUser, 'txn_test', 'production'), 'ignorado');
    assert.equal(await failed(), 'aceptado');
    assert.equal(await failed(), 'aceptado');
    const alerts = async () =>
      (
        await db.query("select * from public.reclamar_correos_suscripcion('sandbox', $1, true)", [
          sandboxUser,
        ])
      ).rows;
    assert.deepEqual(await alerts(), []);
    await db.exec(`
      reset role;
      update public.app_subscription_emails set procesar_desde = now() where tipo = 'pago_fallido';
      set role service_role;
    `);
    assert.deepEqual(await sandbox(), []);
    assert.deepEqual(
      (await alerts()).map(({ clave, modulos }) => [clave, modulos]),
      [['pago_fallido/3', ['manage']]],
    );
    // Un rechazo antiguo sin envío efectivo NO debe resucitar días después.
    await db.exec(`
      reset role;
      update public.app_subscription_emails
      set fallo_en = now() - interval '49 hours', procesar_desde = now(),
          primer_intento_en = null, enviado_en = null
      where clave = 'pago_fallido/3';
      set role service_role;
    `);
    assert.deepEqual(await alerts(), []);
    await db.exec(`
      reset role;
      update public.app_pagos set estado = 'aprobado' where id = 3;
      update public.app_subscription_emails set procesar_desde = now() where clave = 'pago_fallido/3';
      set role service_role;
    `);
    assert.deepEqual(
      (await alerts()).map(({ clave }) => clave),
      ['pago/3'],
    );
    assert.equal(await failed(), 'ignorado');
    await db.exec('reset role; set role authenticated;');
    await assert.rejects(failed(), /permission denied/);
    await assert.rejects(
      db.query('select * from public.app_subscription_emails'),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select * from public.reclamar_correos_suscripcion('production', null)"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
