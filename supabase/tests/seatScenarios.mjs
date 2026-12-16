// Fases 7-9 (titular ocupa puesto, carrera al último puesto y asientos por cupo) de
// vigenciaTramosContracts, extraídas como bloques secuenciales sobre la MISMA base
// temporal: fase 7 devuelve as/suscripcionSeats/asignar, consumidos por 8 y 9.
import assert from 'node:assert/strict';

export async function escenarioFase7TitularOcupaPuesto({ db, filas, cupo, rechaza, email, seats, memberA, memberB }) {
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
  return { as, suscripcionSeats, asignar };
}

export async function escenarioFase8CarreraUltimoPuesto({ db, entero, email, seats, memberB, memberC, as, suscripcionSeats, asignar }) {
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
}

export async function escenarioFase9AsientosCupo({ db, filas, seats, memberA, memberB, memberC, as, suscripcionSeats }) {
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
}
