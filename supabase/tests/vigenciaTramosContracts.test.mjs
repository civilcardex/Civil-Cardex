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
import {
  PGlite,
  bootstrapSubscriptions,
  migrationRunner,
  replaySubscriptionBase,
} from './subscriptionFixtures.mjs';
import {
  escenarioFase10EntornoSandbox,
  escenarioFase11VentaManual,
  escenarioFase12KillSwitch,
  escenarioFase13CompatLegado,
} from './subscriptionEnvironmentScenarios.mjs';
import {
  escenarioFase7TitularOcupaPuesto,
  escenarioFase8CarreraUltimoPuesto,
  escenarioFase9AsientosCupo,
} from './seatScenarios.mjs';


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

  const apply = migrationRunner(db);
  const filas = async (sql, params = []) => (await db.query(sql, params)).rows;
  const entero = async (sql, params = []) => (await filas(sql, params))[0].n;
  const rechaza = async (promesa, patron) =>
    await assert.rejects(promesa, (error) => {
      assert.match(String(error.message ?? error), patron);
      return true;
    });
  // Estado compartido SOLO donde una fase posterior lo consume (historial secuencial
  // en UNA base desechable): cupo lo define la fase 5 y as/suscripcionSeats/asignar
  // la 7; el resto de variables muere dentro de su función.
  let cupo;
  let as;
  let suscripcionSeats;
  let asignar;


  try {
    const prepararBaseHistorica = async () => {
    // ── Bootstrap sintético (roles, auth, storage) + tablas cf mínimas ────────────────
    // Igual al de vigenciaEscrituraContracts: los cuerpos bajo test solo tocan app_*.
    await bootstrapSubscriptions(db);
    await db.exec(`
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
    `);

    // ── Replay REAL en orden de despliegue (solo lo que el dominio de pago necesita) ──
    await replaySubscriptionBase(db, apply);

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
    };
    await prepararBaseHistorica();

    const escenarioFase0Backfill = async () => {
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
    };
    await escenarioFase0Backfill();

    const escenarioFase1Compra = async () => {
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
    };
    await escenarioFase1Compra();

    const escenarioFase2RenovacionAnticipada = async () => {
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
    };
    await escenarioFase2RenovacionAnticipada();

    const escenarioFase3RenovacionVencida = async () => {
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
    };
    await escenarioFase3RenovacionVencida();

    const escenarioFase4DosModulos = async () => {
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
    };
    await escenarioFase4DosModulos();

    const escenarioFase5Ampliacion = async () => {
    // ══ Fase 5: ampliación — cupo extra SOLO mientras dure su ventana ════════════════
    cupo = (uid, modulo) =>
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
    };
    await escenarioFase5Ampliacion();

    const escenarioFase6CambioPlan = async () => {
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
    };
    await escenarioFase6CambioPlan();

    ({ as, suscripcionSeats, asignar } = await escenarioFase7TitularOcupaPuesto({
      db, filas, cupo, rechaza, email, seats, memberA, memberB,
    }));

    await escenarioFase8CarreraUltimoPuesto({
      db, entero, email, seats, memberB, memberC, as, suscripcionSeats, asignar,
    });

    await escenarioFase9AsientosCupo({
      db, filas, seats, memberA, memberB, memberC, as, suscripcionSeats,
    });

    await escenarioFase10EntornoSandbox({ db, filas, entero, cupo, sandboxUser });

    await escenarioFase11VentaManual({ db, filas, cupo, rechaza, sandboxUser });

    await escenarioFase12KillSwitch({ db, filas, memberB });

    await escenarioFase13CompatLegado({ db, filas, cupo, memberB });


    console.log('Contratos de tramos: compra/renovación/ampliación/cambio de plan, cupo, titular, entorno, venta manual OK');
  } finally {
    await db.close();
  }
});
