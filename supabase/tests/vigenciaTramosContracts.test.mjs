// Contratos SQL de los TRAMOS DE VIGENCIA (ronda 3 de suscripciones, 2026-12-03): cada
// período comprado deja una fila propia en app_vigencia_tramos y app_suscripciones pasa a
// ser una proyección recalculada. Replay de migraciones REALES (bootstrap de
// vigenciaEscrituraContracts, sin stubs): compra, renovación anticipada/vencida, varios
// módulos con fechas independientes, ampliación de cupo, cambio de plan, titular ocupa 1
// puesto, carrera al último puesto (invariante), entorno sandbox no da acceso, kill-switch
// apagado, asientos por cupo en empresa_lectura/escritura, venta manual de 25 puestos y
// backfill informativo de tramos históricos. Base desechable PGlite, sin servicios.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url));

test('Tramos de vigencia: compra, renovación, ampliación, cambio de plan, cupo y entorno', async () => {
  const db = new PGlite();
  const owner = '10000000-0000-4000-8000-000000000001';
  const memberA = '10000000-0000-4000-8000-000000000002';
  const memberB = '10000000-0000-4000-8000-000000000003';
  const memberC = '10000000-0000-4000-8000-000000000004';
  const sandboxUser = '10000000-0000-4000-8000-000000000005';
  const multi = '10000000-0000-4000-8000-000000000006'; // compra de dos módulos
  const seats = '10000000-0000-4000-8000-000000000007'; // pruebas de cupo y asientos
  const extra1 = '10000000-0000-4000-8000-000000000008';
  const extra2 = '10000000-0000-4000-8000-000000000009';
  const extra3 = '10000000-0000-4000-8000-00000000000a';
  const extra4 = '10000000-0000-4000-8000-00000000000b';
  const strangers = [memberB, memberC, extra1, extra2, extra3, extra4];
  const email = (uid) => `${uid.slice(-12)}@test.local`; // sufijo único por usuario

  const apply = async (name) => {
    const sql = await readFile(`${migrationsDir}${name}.sql`, 'utf8');
    try {
      await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  };
  const filas = async (sql, params = []) => (await db.query(sql, params)).rows;
  const entero = async (sql, params = []) => (await filas(sql, params))[0].n;
  const rechaza = async (promesa, patron) =>
    await assert.rejects(promesa, (error) => {
      assert.match(String(error.message ?? error), patron);
      return true;
    });

  try {
    // ── Bootstrap sintético (roles, auth, storage) + tablas cf mínimas ────────────────
    // Igual al de vigenciaEscrituraContracts: los cuerpos bajo test solo tocan app_*.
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
        ('${owner}', '${email(owner)}'),
        ('${memberA}', '${email(memberA)}'),
        ('${memberB}', '${email(memberB)}'),
        ('${memberC}', '${email(memberC)}'),
        ('${sandboxUser}', '${email(sandboxUser)}'),
        ('${multi}', '${email(multi)}'),
        ('${seats}', '${email(seats)}'),
        ('${extra1}', '${email(extra1)}'),
        ('${extra2}', '${email(extra2)}'),
        ('${extra3}', '${email(extra3)}'),
        ('${extra4}', '${email(extra4)}');
      -- Permisos predeterminados de Supabase para tablas y funciones creadas por migraciones.
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant all on functions
        to anon, authenticated, service_role;
    `);

    // ── Replay REAL en orden de despliegue (solo lo que el dominio de pago necesita) ──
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
    await apply('20261002000001_usd_lemon'); // txn_id (el nombre genérico de la transacción)
    await apply('20261004000000_suscripciones_empresa');
    await apply('20261005000020_hardening_uuid_seguro_y_anon');
    await apply('20261118000000_cm_doctrina_fixes');
    await apply('20261123000000_cm_save_integrity');
    await apply('20261123000001_cm_read_scope');
    await apply('20261127000000_cm_save_parcial_y_cierre');
    await apply('20261124000001_paddle_fulfillment'); // app_pagos.paddle_customer_id
    await apply('20261124000002_paddle_state'); // app_paddle_customers / _subscriptions
    await apply('20261124000003_subscription_emails'); // app_subscription_emails + paddle_entorno
    await apply('20261125000000_failed_payment_emails');
    await apply('20261125000001_failed_payment_email_expiry');
    await apply('20261203000001_catalogo_publico');
    await apply('20261203000002_candado_vigencia');
    await apply('20261203000003_ordenes_recuperables');

    // ── Pago HISTÓRICO antes de la migración: el backfill de 00004 debe convertirlo ──
    await db.exec(`
      update public.app_config set valor = true where clave = 'suscripciones_activas';
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, aprobado_at)
      values ('ref-hist', '${owner}', array['flow', 'manage'], 'mensual', 4500, 'aprobado',
              'txn_hist_1', '{"flow":2,"manage":5}'::jsonb, now() - interval '5 days');
    `);
    await apply('20261203000004_vigencia_tramos');

    // ══ Fase 0: versión + backfill informativo ═══════════════════════════════════════
    assert.equal(
      String((await filas('select public.deployment_schema_version() as v'))[0].v),
      '20261203000004',
    );
    const historicos = await filas(`
      select modulo, cupo, estado, entorno, tipo_compra,
             extract(epoch from (inicio - (now() - interval '5 days'))) as inicio_delta,
             extract(epoch from (fin - inicio)) as duracion
        from public.app_vigencia_tramos where pago_id = (select id from public.app_pagos where referencia = 'ref-hist')
        order by modulo`);
    assert.deepEqual(
      historicos.map((h) => [h.modulo, h.cupo, h.estado, h.entorno, h.tipo_compra]),
      [
        ['flow', 2, 'historico', null, 'historico'],
        ['manage', 5, 'historico', null, 'historico'],
      ],
    );
    // APROXIMADO a sabiendas: fin = aprobado_at + periodo del pago (1 mensual exacto) y no
    // reconstruye acumulaciones; el tramo NO da acceso (solo 'vigente' lo hace).
    assert.ok(
      historicos.every((h) => h.duracion > 28 * 86400 && h.duracion < 32 * 86400),
      'duración mensual (un mes calendario)',
    );
    assert.equal(await entero("select count(*) as n from public.app_suscripciones"), 0);
    assert.equal(
      (await filas('select public.acceso_modulo($1, $2) as a', [owner, 'flow']))[0].a,
      false,
      'el tramo histórico no da acceso',
    );

    // ══ Fase 1: compra nueva vía confirmar_pago_paddle (cableado real del webhook) ══
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-1', '${owner}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_1',
              '{"flow":1}'::jsonb, 'production');
    `);
    assert.equal(
      (
        await filas(
          "select public.confirmar_pago_paddle('ref-1', 'txn_1', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'production') as r",
        )
      )[0].r,
      'activado',
    );
    const compra = (
      await filas(`
        select tipo_compra, cupo, entorno, estado,
               extract(epoch from (inicio - now())) as inicio_delta,
               extract(epoch from (fin - now())) as fin_delta
          from public.app_vigencia_tramos
          where user_id = '${owner}' and modulo = 'flow' and tipo_compra <> 'historico'`)
    )[0];
    assert.deepEqual(
      [compra.tipo_compra, compra.cupo, compra.entorno, compra.estado],
      ['compra', 1, 'production', 'vigente'],
    );
    assert.ok(Math.abs(compra.inicio_delta) < 60, 'tramo compra arranca hoy');
    // 1 mes de CALENDARIO: diciembre suma 31 días, no 30 — ventana holgada.
    assert.ok(compra.fin_delta > 28 * 86400 && compra.fin_delta < 33 * 86400, 'fin a 1 mes');
    const proyeccion = (
      await filas(
        `select periodo, estado, puestos, extract(epoch from (fecha_fin - now())) as fin_delta
           from public.app_suscripciones where user_id = '${owner}' and modulo = 'flow'`,
      )
    )[0];
    assert.deepEqual([proyeccion.periodo, proyeccion.estado, proyeccion.puestos], ['mensual', 'activa', 1]);
    assert.ok(Math.abs(proyeccion.fin_delta - compra.fin_delta) < 60, 'proyección = fin del tramo');
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [owner, 'flow']))[0].a, true);
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [owner, 'manage']))[0].a, false);
    // Idempotencia intacta: reactivar el MISMO pago no duplica tramos ni días.
    await db.query("select public.activar_suscripciones('ref-1', 'txn_1')");
    assert.equal(
      await entero(
        `select count(*) as n from public.app_vigencia_tramos
          where user_id = '${owner}' and modulo = 'flow' and tipo_compra <> 'historico'`,
      ),
      1,
    );

    // ══ Fase 2: renovación anticipada — arranca en la fecha_fin PROPIA del módulo ══
    await db.exec(`
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin)
        values ('${owner}', 'manage', 'mensual', now() + interval '3 days');
    `);
    const fechaFinFlow = (
      await filas(
        `select fecha_fin from public.app_suscripciones
          where user_id = '${owner}' and modulo = 'flow'`,
      )
    )[0].fecha_fin;
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-2', '${owner}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_2',
              '{"flow":2}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-2', 'txn_2')");
    const renovacion = (
      await filas(`
        select tipo_compra, cupo, inicio, fin from public.app_vigencia_tramos
          where user_id = '${owner}' and modulo = 'flow' and estado = 'vigente'
          order by id desc limit 1`)
    )[0];
    assert.equal(renovacion.tipo_compra, 'renovacion', 'suscripción activa → renovación');
    assert.equal(renovacion.cupo, 2);
    assert.ok(
      Math.abs(renovacion.inicio.getTime() - fechaFinFlow.getTime()) < 60000,
      'el tramo nuevo arranca donde termina la suscripción actual (no pierde días)',
    );
    const proyeccionFlow2 = (
      await filas(
        `select puestos, extract(epoch from (fecha_fin - now())) as fin_delta
           from public.app_suscripciones where user_id = '${owner}' and modulo = 'flow'`,
      )
    )[0];
    assert.equal(proyeccionFlow2.puestos, 2);
    assert.ok(
      proyeccionFlow2.fin_delta > (58 * 86400) && proyeccionFlow2.fin_delta < (64 * 86400),
      'fecha_fin acumulada ≈ 1 mes (vigencia previa) + 1 mes (mes calendario)',
    );
    // El otro módulo no se enteró: misma fila, misma fecha, sin tramos nuevos.
    const manageIntacto = (
      await filas(
        `select fecha_fin, puestos from public.app_suscripciones
          where user_id = '${owner}' and modulo = 'manage'`,
      )
    )[0];
    assert.ok(Math.abs(manageIntacto.fecha_fin.getTime() - (Date.now() + 3 * 86400000)) < 60000);
    assert.equal(
      await entero(
        `select count(*) as n from public.app_vigencia_tramos
          where user_id = '${owner}' and modulo = 'manage' and tipo_compra <> 'historico'`,
      ),
      0,
    );

    // ══ Fase 3: renovación con suscripción VENCIDA → compra desde now() ══════════════
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-3', '${memberA}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_3',
              '{"flow":1}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-3', 'txn_3')");
    await db.exec(`
      update public.app_vigencia_tramos
        set inicio = now() - interval '32 days', fin = now() - interval '2 days'
        where user_id = '${memberA}' and modulo = 'flow';
      update public.app_suscripciones set fecha_fin = now() - interval '2 days'
        where user_id = '${memberA}' and modulo = 'flow';
    `);
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [memberA, 'flow']))[0].a, false);
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-4', '${memberA}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_4',
              '{"flow":1}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-4', 'txn_4')");
    const vencida = (
      await filas(`
        select tipo_compra, extract(epoch from (inicio - now())) as inicio_delta
          from public.app_vigencia_tramos
          where user_id = '${memberA}' and modulo = 'flow' and estado = 'vigente'
            and fin > now()`)
    )[0];
    assert.equal(vencida.tipo_compra, 'compra', 'suscripción vencida → compra nueva');
    assert.ok(Math.abs(vencida.inicio_delta) < 60, 'arranca HOY, no en la fecha vencida');
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [memberA, 'flow']))[0].a, true);

    // ══ Fase 4: dos módulos en una orden → dos tramos con fechas INDEPENDIENTES ═════
    await db.exec(`
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin)
        values ('${multi}', 'flow', 'mensual', now() + interval '20 days');
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-5', '${multi}', array['flow', 'manage'], 'anual', 40500, 'pendiente',
              'txn_5', '{"flow":3,"manage":7}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-5', 'txn_5')");
    const tramosMulti = await filas(`
      select modulo, tipo_compra, cupo, periodo_proyectado, extract(epoch from (inicio - now())) as inicio_delta
        from (
          select t.modulo, t.tipo_compra, t.cupo, s.periodo as periodo_proyectado,
                 t.inicio, row_number() over (partition by t.modulo order by t.id desc) as rn
            from public.app_vigencia_tramos t
            join public.app_suscripciones s on s.user_id = t.user_id and s.modulo = t.modulo
            where t.user_id = '${multi}' and t.estado = 'vigente'
        ) r where rn = 1 order by modulo`);
    assert.deepEqual(
      tramosMulti.map((t) => [t.modulo, t.tipo_compra, t.cupo, t.periodo_proyectado]),
      [
        ['flow', 'renovacion', 3, 'anual'],
        ['manage', 'compra', 7, 'anual'],
      ],
    );
    assert.ok(
      tramosMulti[0].inicio_delta > 19 * 86400 && tramosMulti[0].inicio_delta < 21 * 86400,
      'flow arranca en SU fecha_fin (+20 días)',
    );
    assert.ok(Math.abs(tramosMulti[1].inicio_delta) < 60, 'manage arranca hoy');

    // ══ Fase 5: ampliación — cupo extra SOLO mientras dure su ventana ════════════════
    const cupo = (uid, modulo) =>
      entero('select public.cupo_efectivo_en($1, $2, now()) as n', [uid, modulo]);
    assert.equal(await cupo(multi, 'flow'), 3, 'base anual de 3');
    await db.query(
      "select public.activar_modulo_tramos($1, 'flow', 'ampliacion', 2, 'mensual', null, 'production')",
      [multi],
    );
    assert.equal(await cupo(multi, 'flow'), 5, 'base 3 + ampliación 2');
    await db.exec(`
      update public.app_vigencia_tramos
        set fin = now() - interval '1 day'
        where user_id = '${multi}' and modulo = 'flow' and tipo_compra = 'ampliacion';
    `);
    assert.equal(await cupo(multi, 'flow'), 3, 'vencida la ampliación vuelve el cupo base');

    // ══ Fase 6: cambio de plan — base a historico y tramo nuevo desde hoy ════════════
    const baseManage = (
      await filas(`
        select id, fin from public.app_vigencia_tramos
          where user_id = '${multi}' and modulo = 'manage' and tipo_compra = 'compra'`)
    )[0];
    await db.query(
      "select public.activar_modulo_tramos($1, 'manage', 'cambio_plan', 10, 'anual', null, 'production')",
      [multi],
    );
    const planCerrado = (
      await filas(
        `select estado, revocado_por_pago_id, fin from public.app_vigencia_tramos where id = $1`,
        [baseManage.id],
      )
    )[0];
    assert.deepEqual([planCerrado.estado, planCerrado.revocado_por_pago_id], ['historico', null]);
    assert.ok(
      Math.abs(planCerrado.fin.getTime() - baseManage.fin.getTime()) < 1000,
      'la revocación es suave: conserva su fin (no se borra ni recorta)',
    );
    const planNuevo = (
      await filas(`
        select tipo_compra, cupo, extract(epoch from (inicio - now())) as inicio_delta,
               extract(epoch from (fin - now())) as fin_delta
          from public.app_vigencia_tramos
          where user_id = '${multi}' and modulo = 'manage' and estado = 'vigente'`)
    )[0];
    assert.deepEqual([planNuevo.tipo_compra, planNuevo.cupo], ['cambio_plan', 10]);
    assert.ok(Math.abs(planNuevo.inicio_delta) < 60, 'el cambio de plan arranca HOY (no acumula)');
    assert.ok(planNuevo.fin_delta > 364 * 86400 && planNuevo.fin_delta < 366 * 86400);
    const proyeccionManage = (
      await filas(
        `select puestos, extract(epoch from (fecha_fin - now())) as fin_delta
           from public.app_suscripciones where user_id = '${multi}' and modulo = 'manage'`,
      )
    )[0];
    assert.equal(proyeccionManage.puestos, 10);
    assert.ok(Math.abs(proyeccionManage.fin_delta - planNuevo.fin_delta) < 60);

    // ══ Fase 7: el TITULAR ocupa 1 puesto ════════════════════════════════════════════
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-6', '${seats}', array['manage'], 'mensual', 2500, 'pendiente', 'txn_6',
              '{"manage":1}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-6', 'txn_6')");
    await db.exec('set role authenticated');
    const as = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await as(seats);
    const suscripcionSeats = (
      await filas('select id from public.app_suscripciones where user_id = $1 and modulo = $2', [seats, 'manage'])
    )[0].id;
    const asignar = (emailDestino) =>
      db.query('select public.asignar_puesto($1, $2) as m', [suscripcionSeats, emailDestino]);
    await rechaza(
      asignar(email(memberA)),
      /sin_puestos_disponibles/,
      // Compra de 1 → el titular agota el cupo: 0 asignables.
    );
    // Compra 2 (renovación al alza del cupo) → 1 asignable.
    await db.exec('reset role');
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-7', '${seats}', array['manage'], 'mensual', 2500, 'pendiente', 'txn_7',
              '{"manage":2}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-7', 'txn_7')");
    assert.equal(await cupo(seats, 'manage'), 2, 'el tramo base más reciente manda el cupo');
    await db.exec('set role authenticated');
    await as(seats);
    const asignado = (await asignar(email(memberA))).rows[0].m;
    assert.equal(asignado.puede_editar, true, 'puede_editar nace true (R4 lo cambia, no esta ronda)');
    await rechaza(asignar(email(memberB)), /sin_puestos_disponibles/, 'cupos 2 → titular + 1');

    // ══ Fase 8: carrera al último puesto — el invariante count <= asignables ═════════
    // PGlite es de una sola conexión: las dos llamadas se ejecutan serializadas, que es
    // exactamente lo que el FOR UPDATE de la fila de app_suscripciones provoca en
    // producción (la segunda transacción espera, re-cuenta y choca con sin_puestos).
    await db.exec('reset role');
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-8', '${seats}', array['manage'], 'mensual', 4500, 'pendiente', 'txn_8',
              '{"manage":3}'::jsonb, 'production');
    `);
    await db.query("select public.activar_suscripciones('ref-8', 'txn_8')");
    await db.exec('set role authenticated');
    await as(seats);
    const carrera = await Promise.allSettled([asignar(email(memberB)), asignar(email(memberC))]);
    const okCarrera = carrera.filter((r) => r.status === 'fulfilled');
    const falloCarrera = carrera.filter(
      (r) => r.status === 'rejected' && /sin_puestos_disponibles/.test(String(r.reason?.message ?? r.reason)),
    );
    assert.equal(okCarrera.length, 1, 'solo una asignación entra al último puesto');
    assert.equal(falloCarrera.length, 1, 'la otra choca con sin_puestos_disponibles');
    assert.equal(
      await entero('select count(*) as n from public.app_suscripciones_miembros where suscripcion_id = $1', [
        suscripcionSeats,
      ]),
      2,
      'invariante: miembros (2) <= asignables (2)',
    );

    // ══ Fase 9: asientos por cupo en empresa_lectura / empresa_escritura ═════════════
    // El 3º miembro (asignación MÁS NUEVA) queda fuera del cupo de 3 (titular + 2).
    await db.exec('reset role');
    await db.exec(`
      insert into public.app_suscripciones_miembros
        (suscripcion_id, user_id, asignado_por, puede_editar, created_at)
      values (${suscripcionSeats}, '${memberC}', '${seats}', true, now() + interval '1 minute');
    `);
    await db.exec('set role authenticated');
    await as(memberA);
    assert.equal(
      (await filas('select public.empresa_lectura($1, $2) as l', [seats, 'manage']))[0].l,
      true,
    );
    assert.equal(
      (await filas('select public.empresa_escritura($1, $2) as e', [seats, 'manage']))[0].e,
      true,
    );
    await as(memberB);
    assert.equal((await filas('select public.empresa_lectura($1, $2) as l', [seats, 'manage']))[0].l, true);
    await as(memberC);
    assert.equal(
      (await filas('select public.empresa_lectura($1, $2) as l', [seats, 'manage']))[0].l,
      false,
      'el 3º miembro pierde el asiento (cupos 3: titular + 2)',
    );
    assert.equal(
      (await filas('select public.empresa_escritura($1, $2) as e', [seats, 'manage']))[0].e,
      false,
    );
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [memberC, 'manage']))[0].a, false);
    // Ampliación +1 → el 3º miembro RECUPERA el asiento sin tocar nada más.
    await db.exec('reset role');
    await db.query(
      "select public.activar_modulo_tramos($1, 'manage', 'ampliacion', 1, 'mensual', null, 'production')",
      [seats],
    );
    await db.exec('set role authenticated');
    await as(memberC);
    assert.equal(
      (await filas('select public.empresa_lectura($1, $2) as l', [seats, 'manage']))[0].l,
      true,
      'cupos 4 → titular + 3: el 3º miembro vuelve a tener asiento',
    );

    // ══ Fase 10: entorno — un tramo sandbox NO da acceso con config production ═══════
    await db.exec('reset role');
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno)
      values ('ref-sbx', '${sandboxUser}', array['flow'], 'mensual', 2500, 'pendiente',
              'txn_sbx', '{"flow":2}'::jsonb, 'sandbox');
    `);
    await db.query("select public.activar_suscripciones('ref-sbx', 'txn_sbx')");
    const tramoSbx = (
      await filas(
        `select cupo, entorno from public.app_vigencia_tramos
          where user_id = '${sandboxUser}' and modulo = 'flow' and estado = 'vigente'`,
      )
    )[0];
    assert.deepEqual([tramoSbx.cupo, tramoSbx.entorno], [2, 'sandbox']);
    assert.equal(
      (await filas('select public.acceso_modulo($1, $2) as a', [sandboxUser, 'flow']))[0].a,
      false,
      'sandbox no da acceso con entorno_pagos=production',
    );
    assert.equal(
      await entero("select count(*) as n from public.app_suscripciones where user_id = $1", [sandboxUser]),
      0,
      'la proyección NO se crea para un pago de otro entorno',
    );
    assert.equal(await cupo(sandboxUser, 'flow'), 0, 'sin cupo del entorno ajeno');
    // Apuntando la base a sandbox, el MISMO tramo da acceso (la clave manda).
    await db.exec("update public.app_config set valor_texto = 'sandbox' where clave = 'entorno_pagos'");
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [sandboxUser, 'flow']))[0].a, true);
    assert.equal(await cupo(sandboxUser, 'flow'), 2);
    await db.exec("update public.app_config set valor_texto = 'production' where clave = 'entorno_pagos'");
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [sandboxUser, 'flow']))[0].a, false);

    // ══ Fase 11: venta manual de 25 puestos — cuenta SIEMPRE, en cualquier entorno ══
    const refManual = (
      await filas(
        "select public.registrar_venta_manual($1, array['flow'], 'anual', '{\"flow\":25}'::jsonb, 'nota-manual-25') as r",
        [sandboxUser],
      )
    )[0].r;
    assert.equal(refManual, 'nota-manual-25');
    const ordenManual = (
      await filas(
        `select estado, txn_id, modo, monto_centavos from public.app_pagos where referencia = 'nota-manual-25'`,
      )
    )[0];
    assert.deepEqual([ordenManual.estado, ordenManual.txn_id, ordenManual.modo, Number(ordenManual.monto_centavos)],
      ['aprobado', null, 'empresarial', 0]);
    const tramoManual = (
      await filas(
        `select tipo_compra, cupo, extract(epoch from (fin - now())) as fin_delta
          from public.app_vigencia_tramos where user_id = $1 and pago_id = (select id from public.app_pagos where referencia = 'nota-manual-25')`,
        [sandboxUser],
      )
    )[0];
    assert.deepEqual([tramoManual.tipo_compra, tramoManual.cupo], ['venta_manual', 25]);
    assert.ok(tramoManual.fin_delta > 364 * 86400 && tramoManual.fin_delta < 366 * 86400);
    assert.equal(
      (await filas('select public.acceso_modulo($1, $2) as a', [sandboxUser, 'flow']))[0].a,
      true,
      'la venta manual da acceso aunque el resto del usuario sea sandbox',
    );
    assert.equal(await cupo(sandboxUser, 'flow'), 25);
    const proyeccionManual = (
      await filas(
        `select puestos, periodo from public.app_suscripciones where user_id = $1 and modulo = 'flow'`,
        [sandboxUser],
      )
    )[0];
    assert.deepEqual([proyeccionManual.puestos, proyeccionManual.periodo], [25, 'anual']);
    // Segunda venta manual con la misma nota → referencia única protegida.
    await rechaza(
      db.query(
        "select public.registrar_venta_manual($1, array['flow'], 'anual', '{\"flow\":25}'::jsonb, 'nota-manual-25')",
        [sandboxUser],
      ),
      /referencia_duplicada/,
    );

    // ══ Fase 12: kill-switch — flag apagado → acceso on (patrón vigenciaEscritura) ══
    await db.exec(`
      update public.app_config set valor = false where clave = 'suscripciones_activas';
    `);
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [memberB, 'flow']))[0].a, true,
      'memberB no tiene nada propio y aun así pasa con el flag apagado');
    await db.exec(`
      update public.app_config set valor = true where clave = 'suscripciones_activas';
    `);
    assert.equal((await filas('select public.acceso_modulo($1, $2) as a', [memberB, 'flow']))[0].a, false);

    // ══ Fase 13: compatibilidad legado — fila de proyección SIN tramos sigue entrando ══
    await db.exec(`
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin)
        values ('${memberB}', 'flow', 'mensual', now() + interval '1 week');
    `);
    assert.equal(
      (await filas('select public.acceso_modulo($1, $2) as a', [memberB, 'flow']))[0].a,
      true,
      'brazo legado: proyección vigente sin tramos (usuarios históricos del backfill)',
    );
    assert.equal(await cupo(memberB, 'flow'), 1, 'cupo legado leído de la proyección');

    console.log('Contratos de tramos: compra/renovación/ampliación/cambio de plan, cupo, titular, entorno, venta manual OK');
  } finally {
    await db.close();
  }
});
