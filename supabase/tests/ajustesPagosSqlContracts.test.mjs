// Contratos SQL de AJUSTES DE PAGO (ronda 3 de suscripciones, 2026-12-03), extraídos
// verbatim de ajustesPagosContracts.test.mjs: replay REAL de migraciones en PGlite
// (bootstrap de vigenciaTramosContracts, sin stubs) — la política SQL de
// registrar_ajuste_pago: reembolso total y contracargo revocan SOLO los tramos de esa
// orden y reproyectan por módulo, parcial pasa la orden a revisión sin tocar tramos,
// reversión restaura, reenvío idempotente y ajuste de una txn desconocida sin efecto.
// Base desechable, sin servicios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PGlite,
  bootstrapSubscriptions,
  migrationRunner,
  replaySubscriptionBase,
} from './subscriptionFixtures.mjs';

// ═══ Capa SQL: la política de registrar_ajuste_pago contra migraciones reales ══════════
test('Política SQL de ajustes: revoca solo esa orden, reproyecta, parcial/reversión/idempotencia', async () => {
  const owner = '20000000-0000-4000-8000-000000000001';
  const other = '20000000-0000-4000-8000-000000000002';
  const tercero = '20000000-0000-4000-8000-000000000003';

  const db = new PGlite();
  const apply = migrationRunner(db);
  const filas = async (sql, params = []) => (await db.query(sql, params)).rows;
  const ajustar = (adjId, txnId, accion, monto = null, motivo = null, occurredAt = null) =>
    db.query(
      'select public.registrar_ajuste_pago($1, $2, $3, $4::bigint, $5, $6::text, coalesce($7::timestamptz, now())) as r',
      [adjId, txnId, accion, monto, motivo, 'production', occurredAt],
    );

  try {
    // ── Bootstrap sintético (roles, auth, storage) + tablas cf/cm mínimas ─────────────
    // Igual al de vigenciaTramosContracts: las migraciones bajo replay crean funciones que
    // tocan storage, cf_* y cm_*, así que existen antes del replay.
    await bootstrapSubscriptions(db);
    await db.exec(`
      insert into auth.users (id, email) values
        ('${owner}', 'ajustes-owner@test.local'),
        ('${other}', 'ajustes-other@test.local'),
        ('${tercero}', 'ajustes-tercero@test.local');
    `);

    // ── Replay REAL en orden de despliegue (cadena de vigenciaTramosContracts + 00005) ──
    await replaySubscriptionBase(db, apply);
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
