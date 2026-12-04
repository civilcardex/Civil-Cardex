import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const sandboxUser = '10000000-0000-4000-8000-000000000001';
const productionUser = '10000000-0000-4000-8000-000000000002';

/** Aplica una migración del repo a una PGlite. Ej: await migrar(db, '../migrations/20261203000003_…'). */
const migrar = async (db, ruta) =>
  db.exec(await readFile(new URL(ruta, import.meta.url), 'utf8'));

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

// ── Ronda pagos 2026-12-03 (migración 20261203000003): órdenes recuperables, registro de
// eventos de webhook, sellado de entorno y cierre de avisos agotados — SQL REAL sobre PGlite.
test('las órdenes recuperables eximen anuladas del cap, registran eventos y candan el entorno', async () => {
  const db = new PGlite();
  try {
    // Esquema mínimo con las columnas que las migraciones de pago dan por hechas
    // (periodo/puestos/txn_id se añadieron por rondas separadas — aquí de una vez).
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create table public.app_pagos (
        id bigint generated always as identity primary key,
        referencia text unique,
        user_id uuid,
        modulos text[],
        periodo text,
        monto_centavos bigint,
        moneda text default 'USD',
        estado text default 'pendiente',
        txn_id text unique,
        puestos_por_modulo jsonb,
        paddle_customer_id text,
        created_at timestamptz default now(),
        aprobado_at timestamptz
      );
      create table public.app_paddle_customers (
        entorno text not null, customer_id text not null, email text not null,
        ultimo_evento_en timestamptz not null, primary key (entorno, customer_id)
      );
      create table public.app_suscripciones (
        id bigint generated always as identity primary key,
        user_id uuid, modulo text, periodo text, estado text, fecha_fin timestamptz,
        unique (user_id, modulo)
      );
      insert into auth.users values ('${sandboxUser}', 'sandbox@example.test', now());
      -- Réplica del corazón de activar_suscripciones (20261002000001): FOR UPDATE + rowcount
      -- + una vigencia por módulo. El candado bajo prueba vive en confirmar_pago_paddle.
      create function public.activar_suscripciones(p_referencia text, p_txn_id text)
      returns void language plpgsql security definer set search_path = '' as $$
      declare v_pago public.app_pagos%rowtype; v_mod text;
      begin
        select * into v_pago from public.app_pagos where referencia = p_referencia for update;
        if not found then raise exception 'pago_no_encontrado'; end if;
        if v_pago.estado = 'aprobado' then return; end if;
        update public.app_pagos set estado = 'aprobado', aprobado_at = now()
          where id = v_pago.id and estado = 'pendiente';
        if not found then return; end if;
        foreach v_mod in array v_pago.modulos loop
          insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin)
          values (v_pago.user_id, v_mod, v_pago.periodo, now() + interval '1 month')
          on conflict (user_id, modulo) do update
            set fecha_fin = greatest(now(), public.app_suscripciones.fecha_fin) + interval '1 month';
        end loop;
      end;
      $$;
      revoke execute on function public.activar_suscripciones(text, text) from public, anon, authenticated;
      grant execute on function public.activar_suscripciones(text, text) to service_role;
      -- Supabase da a service_role acceso total a las tablas del esquema público
      -- (default privileges) y el atributo BYPASSRLS; PGlite no lo trae de fábrica
      -- y el edge lo usa directo.
      grant select, insert, update, delete on all tables in schema public to service_role;
      alter role service_role bypassrls;
    `);
    await migrar(db, '../migrations/20261124000003_subscription_emails.sql');
    await migrar(db, '../migrations/20261125000000_failed_payment_emails.sql');
    await migrar(db, '../migrations/20261125000001_failed_payment_email_expiry.sql');
    await migrar(db, '../migrations/20261203000003_ordenes_recuperables.sql');
    await db.exec('set role service_role;');

    // ── Cap de 5 intenciones/h: solo 'pendiente' cuenta; una 'anulada' libera el cupo ──
    const intencion = async (ref, entorno = 'sandbox') =>
      (
        await db.query(
          "select public.registrar_intencion_pago($1, $2, array['flow']::text[], 'mensual', 2500::bigint, '{\"flow\":1}'::jsonb, $3) as ok",
          [sandboxUser, ref, entorno],
        )
      ).rows[0].ok;
    for (let i = 1; i <= 5; i++) assert.equal(await intencion(`cap-${i}`), true, `cap-${i}`);
    assert.equal(await intencion('cap-6'), false); // cupo lleno
    await db.exec("reset role; update public.app_pagos set estado = 'anulada' where referencia = 'cap-1'; set role service_role;");
    assert.equal(await intencion('cap-6'), true); // la anulada ya no cuenta
    // El sellado de entorno nace con la orden y rechaza basura (con cupo libre para llegar
    // a la validación y no chocar con el cap).
    assert.equal(
      (await db.query("select paddle_entorno from public.app_pagos where referencia = 'cap-6'"))
        .rows[0].paddle_entorno,
      'sandbox',
    );
    await db.exec("reset role; update public.app_pagos set estado = 'anulada' where referencia = 'cap-5'; set role service_role;");
    await assert.rejects(
      db.query(
        "select public.registrar_intencion_pago($1, 'cap-bad', array['flow']::text[], 'mensual', 2500::bigint, '{}'::jsonb, 'otro')",
        [sandboxUser],
      ),
      /entorno_invalido/,
    );
    // El CHECK de estado solo admite los 4 valores (anulada incluida).
    await assert.rejects(
      db.query(
        `insert into public.app_pagos (referencia, user_id, modulos, periodo, monto_centavos, estado)
         values ('estado-bad', '${sandboxUser}', array['flow'], 'mensual', 100, 'otro')`,
      ),
      /app_pagos_estado_check/,
    );

    // ── Registro de eventos: primer event_id = nuevo; reenvío = duplicado con rastro ──
    const evento = async (resultado, ref) =>
      (
        await db.query(
          'select public.registrar_evento_webhook($1, $2, $3, $4, $5, now(), $6) as nuevo',
          ['evt-1', 'transaction.paid', resultado, ref, 'txn_cap2', 'sandbox'],
        )
      ).rows[0].nuevo;
    assert.equal(await evento('activado', 'cap-2'), true);
    assert.equal(await evento('activado', 'cap-2'), false); // reenvío de Paddle
    const registro = (
      await db.query(
        "select resultado, detalle->>'duplicado' as duplicado, txn_id from public.app_webhook_eventos where event_id = 'evt-1'",
      )
    ).rows[0];
    assert.equal(registro.resultado, 'activado');
    assert.equal(registro.duplicado, 'true'); // marcado sin duplicar el procesamiento
    assert.equal(registro.txn_id, 'txn_cap2');

    // ── Candado de entorno en confirmar_pago_paddle ──
    // Orden 'sandbox': un webhook 'production' NO activa (resultado registrado, sin vigencia).
    await db.exec("update public.app_pagos set txn_id = 'txn_cap2' where referencia = 'cap-2';");
    assert.equal(
      (
        await db.query(
          "select public.confirmar_pago_paddle('cap-2', 'txn_cap2', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'production') as r",
        )
      ).rows[0].r,
      'entorno_distinto',
    );
    assert.equal(
      (await db.query("select estado from public.app_pagos where referencia = 'cap-2'")).rows[0]
        .estado,
      'pendiente',
    );
    // Con SU entorno sí activa una sola vez y vincula el titular en el espejo.
    await db.exec(`
      insert into public.app_paddle_customers values
        ('sandbox', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'factura@example.test', now());
    `);
    assert.equal(
      (
        await db.query(
          "select public.confirmar_pago_paddle('cap-2', 'txn_cap2', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'sandbox') as r",
        )
      ).rows[0].r,
      'activado',
    );
    assert.equal(
      (await db.query("select estado from public.app_pagos where referencia = 'cap-2'")).rows[0]
        .estado,
      'aprobado',
    );
    assert.equal(
      (await db.query('select count(*)::int as n from public.app_suscripciones')).rows[0].n,
      1,
    );
    // Reenvío del mismo cobro ya aprobado: 'ya_vinculado', SIN renovar la vigencia.
    assert.equal(
      (
        await db.query(
          "select public.confirmar_pago_paddle('cap-2', 'txn_cap2', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'sandbox') as r",
        )
      ).rows[0].r,
      'ya_vinculado',
    );
    assert.equal(
      (await db.query('select count(*)::int as n from public.app_suscripciones')).rows[0].n,
      1,
    );
    // El vínculo titular↔facturación quedó asentado (autoriza el portal).
    assert.equal(
      (
        await db.query(
          "select user_id::text as uid from public.app_paddle_customers where entorno = 'sandbox'",
        )
      ).rows[0].uid,
      sandboxUser,
    );

    // Histórica SIN entorno (origen incierto): production activa, sandbox no.
    await db.exec(`
      reset role;
      insert into public.app_pagos (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id)
        values ('hist-prod', '${sandboxUser}', array['manage'], 'mensual', 2500, 'pendiente', 'txn_hist1'),
               ('hist-sbx',  '${sandboxUser}', array['flow'],   'mensual', 2500, 'pendiente', 'txn_hist2');
      set role service_role;
    `);
    assert.equal(
      (
        await db.query(
          "select public.confirmar_pago_paddle('hist-prod', 'txn_hist1', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'production') as r",
        )
      ).rows[0].r,
      'activado',
    );
    assert.equal(
      (
        await db.query(
          "select public.confirmar_pago_paddle('hist-sbx', 'txn_hist2', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'sandbox') as r",
        )
      ).rows[0].r,
      'entorno_distinto',
    );
    assert.equal(
      (await db.query("select estado from public.app_pagos where referencia = 'hist-sbx'")).rows[0]
        .estado,
      'pendiente',
    );

    // ── Cierre de avisos agotados: rastro final en vez de expirar en silencio ──
    const encolar = async (ref, txn) =>
      (
        await db.query(
          "select public.encolar_correo_pago_fallido($1, $2, $3, 'sandbox') as r",
          [ref, sandboxUser, txn],
        )
      ).rows[0].r;
    // Orden pendiente de prueba para el aviso agotado.
    await db.exec(`
      reset role;
      update public.app_pagos set txn_id = 'txn_cap3' where referencia = 'cap-3';
      set role service_role;
    `);
    assert.equal(await encolar('cap-3', 'txn_cap3'), 'aceptado');
    await db.exec(`
      reset role;
      update public.app_subscription_emails
        set primer_intento_en = now() - interval '25 hours', procesar_desde = now()
        where clave = 'pago_fallido/' || (select id from public.app_pagos where referencia = 'cap-3');
      set role service_role;
    `);
    // La ventana de reclamar ya excluye la fila agotada (23 h): del lote solo salen los
    // avisos de pago confirmado que disparó el trigger (tipo 'pago'), ningún pago_fallido.
    const sandbox = async () =>
      (
        await db.query("select * from public.reclamar_correos_suscripcion('sandbox', $1, true)", [
          sandboxUser,
        ])
      ).rows;
    assert.equal((await sandbox()).some(({ tipo }) => tipo === 'pago_fallido'), false);
    // El barrido la CIERRA con rastro: proveedor_id + detalle (motivo + intentos).
    const cerrados = (
      await db.query('select public.cerrar_avisos_agotados() as n')
    ).rows[0].n;
    assert.equal(cerrados >= 1, true);
    const rastro = (
      await db.query(
        "select proveedor_id, detalle->>'motivo' as motivo, enviado_en is not null as cerrado from public.app_subscription_emails where proveedor_id = 'agotado_intentos'",
      )
    ).rows[0];
    assert.equal(rastro.cerrado, true);
    assert.equal(rastro.motivo, 'ventana_agotada');

    // ── Permisos: la familia de pago NO es ejecutable por el cliente (defensa) ──
    await db.exec('reset role; set role authenticated;');
    await assert.rejects(
      db.query(
        "select public.registrar_intencion_pago($1, 'x', array['flow']::text[], 'mensual', 1::bigint, '{}'::jsonb)",
        [sandboxUser],
      ),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select public.confirmar_pago_paddle('x', 'txn', 'ctm_x')"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select public.registrar_evento_webhook('x', 'transaction.paid', 'activado')"),
      /permission denied/,
    );
    await assert.rejects(
      db.query('select public.cerrar_avisos_agotados()'),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select public.activar_suscripciones('x', 'txn')"),
      /permission denied/,
    );
    await assert.rejects(
      db.query('select * from public.app_webhook_eventos'),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
