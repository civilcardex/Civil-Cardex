// Fases 10-13 (entorno sandbox, venta manual, kill-switch y compatibilidad legado) de
// vigenciaTramosContracts, extraídas como bloques secuenciales sobre la MISMA base
// temporal: el llamador pasa db, usuarios, helpers y cupo (definido en la fase 5).
import assert from 'node:assert/strict';

export async function escenarioFase10EntornoSandbox({ db, filas, entero, cupo, sandboxUser }) {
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
}

export async function escenarioFase11VentaManual({ db, filas, cupo, rechaza, sandboxUser }) {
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
}

export async function escenarioFase12KillSwitch({ db, filas, memberB }) {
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
}

export async function escenarioFase13CompatLegado({ db, filas, cupo, memberB }) {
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
}
