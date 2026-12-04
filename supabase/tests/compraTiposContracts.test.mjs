// Contratos SQL + unitarios de los TIPOS DE COMPRA (ronda 3 de suscripciones/pagos, 2026-12-03):
// la compra DISTINGUE renovación / ampliación prorrateada / cambio de plan. Dos bloques:
//   A) Unitarios puros (node --experimental-strip-types): cotizarAmpliacion (prorrateo a días
//      restantes, mitad de período ≈ mitad de precio, bordes 0/full), calcularTotalOrdenConVerificacion
//      (mezcla ampliación + compra, 409 intacto), clasificarCompra (compra/renovación/ampliación/
//      cambio_plan/reducción) y esMismaOrden (reutilización con modo/tipo).
//   B) SQL real sobre PGlite (bootstrap de vigenciaTramosContracts + replay 00004 + 00005 si
//      existe + 00006): registrar_intencion_pago con modo/tipo persiste; confirmar_pago_paddle
//      crea tramos con el tipo correcto (renovación acumula, ampliación cupo extra hasta el fin
//      del base, cambio_plan cierra base+ampliaciones a historico y abre hoy); compatibilidad de
//      6/7 argumentos intacta. Base desechable, sin servicios.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url));

// ── Bloque A: unitarios de pricing/purchaseType/ordenAbierta ─────────────────────────────
const { cotizarAmpliacion, calcularTotalOrdenConVerificacion } = await import(
  '../functions/_shared/pricing.ts'
);
const { clasificarCompra, ampliacionesDe, alcanceDe } = await import(
  '../functions/_shared/purchaseType.ts'
);
const { elegirOrdenAbierta } = await import('../functions/crear-checkout/ordenAbierta.ts');

const enDias = (ms, dias) => new Date(ms + dias * 86_400_000).toISOString();

test('cotizarAmpliacion: mitad de período ≈ mitad de precio (redondeo a días enteros)', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  // 15 días exactos de un período mensual de 30 → 50 %.
  assert.equal(cotizarAmpliacion(2500, 'mensual', enDias(ahora, 15), enDias(ahora, 0)), 1250);
  // Semestral: 90/180 = 50 %.
  assert.equal(cotizarAmpliacion(15000, 'semestral', enDias(ahora, 90), enDias(ahora, 0)), 7500);
  // Anual: ~mitad (183/365) con Math.round.
  const mitadAnual = cotizarAmpliacion(30000, 'anual', enDias(ahora, 183), enDias(ahora, 0));
  assert.equal(mitadAnual, Math.round((183 / 365) * 30000));
});

test('cotizarAmpliacion: bordes 0 días (vencido) y proporción literal de días restantes', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  // Base ya vencido → 0 centavos (nada que prorratear).
  assert.equal(cotizarAmpliacion(2500, 'mensual', enDias(ahora, -1), enDias(ahora, 0)), 0);
  // La fórmula es LITERAL (diasRestantes/diasPeriodo × precio): 365 días sobre mensual (30)
  // da más de un período — no ocurre en la práctica (el fin de la ampliación = fin del base
  // vigente), pero la función pura no inventa topes.
  assert.equal(cotizarAmpliacion(2500, 'mensual', enDias(ahora, 365), enDias(ahora, 0)), 30417);
});

test('cotizarAmpliacion: sin fecha base → null (cotizar período completo); fechas ilegibles → null', () => {
  assert.equal(cotizarAmpliacion(2500, 'mensual', null, '2026-12-03T12:00:00Z'), null);
  assert.equal(cotizarAmpliacion(2500, 'mensual', 'no-es-fecha', '2026-12-03T12:00:00Z'), null);
  assert.equal(cotizarAmpliacion(NaN, 'mensual', enDias(Date.now(), 5)), null);
});

test('calcularTotalOrdenConVerificacion: ampliación + compra nueva se suman por módulo (desglose)', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  const precios = { flow: { mensual: 2500, semestral: 15000, anual: 30000 } };
  // flow en ampliación (+2 puestos a mitad de mes) + manage nuevo (1 puesto completo).
  const r = calcularTotalOrdenConVerificacion(
    ['flow', 'manage'],
    'mensual',
    { flow: 3, manage: 1 },
    precios,
    undefined,
    { flow: { puestosAdicionales: 2, fechaFinBaseISO: enDias(ahora, 15) } },
    enDias(ahora, 0),
  );
  // flow: 1250 (prorrateado) × 2 adicionales = 2500; manage: 2500 × 1 = 2500 → bruto 5000
  // × (1 − 0.1 base por 2 módulos) × (1 − 0.1 volumen por 4 puestos) = 4050.
  assert.equal(r.totalCentavos, 4050);
  assert.equal(r.importeConfirmado, null);
  const flow = r.desglose.modulos.find((m) => m.modulo === 'flow');
  assert.equal(flow.prorrateado, true);
  assert.equal(flow.puestosAdicionales, 2);
  assert.equal(flow.subtotalCentavos, 2500);
  const manage = r.desglose.modulos.find((m) => m.modulo === 'manage');
  assert.equal(manage.prorrateado, undefined);
  assert.equal(manage.subtotalCentavos, 2500);
});

test('calcularTotalOrdenConVerificacion: el 409 sigue vivo con ampliaciones (importe ≠ total → false)', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  const precios = { flow: { mensual: 2500, semestral: 15000, anual: 30000 } };
  const r = calcularTotalOrdenConVerificacion(
    ['flow'],
    'mensual',
    { flow: 2 },
    precios,
    999999, // importe que el cliente vio (basura) → importeConfirmado false
    { flow: { puestosAdicionales: 1, fechaFinBaseISO: enDias(ahora, 15) } },
    enDias(ahora, 0),
  );
  assert.equal(r.importeConfirmado, false);
  // Sin ampliaciones DELEGA en calcularTotalConVerificacion (4 tests del 409 intactos).
  const simple = calcularTotalOrdenConVerificacion(['flow'], 'mensual', {}, precios, 2500);
  assert.equal(simple.importeConfirmado, true);
  assert.equal(simple.totalCentavos, 2500);
});

test('clasificarCompra: compra, renovación, ampliación (+delta) y cambio_plan explícito válido', () => {
  const fin = enDias(Date.now(), 20);
  const subs = [
    { modulo: 'flow', estado: 'activa', fecha_fin: fin, puestos: 3 },
    { modulo: 'manage', estado: 'activa', fecha_fin: fin, puestos: 1 },
  ];
  // Módulo sin fila activa → compra.
  const compra = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 2 },
    suscripciones: [],
  });
  assert.equal(compra.tipoCompra, 'compra');
  assert.equal(compra.detalles[0].puestosActuales, 0);
  // Activa con puestos iguales → renovación.
  const renov = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 3 },
    suscripciones: subs,
  });
  assert.equal(renov.tipoCompra, 'renovacion');
  // Activa con puestos mayores → ampliación con delta 2 y fin del base.
  const amp = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 5 },
    suscripciones: subs,
  });
  assert.equal(amp.tipoCompra, 'ampliacion');
  assert.equal(amp.detalles[0].puestosAdicionales, 2);
  assert.equal(amp.detalles[0].fechaFinBase, fin);
  assert.deepEqual(ampliacionesDe(amp), {
    flow: { puestosAdicionales: 2, fechaFinBaseISO: fin },
  });
  // Cambio individual→empresarial pedido explícito con módulo activo individual → cambio_plan.
  const cambio = clasificarCompra({
    modulos: ['manage'],
    modoSolicitado: 'empresarial',
    puestos: { manage: 3 },
    suscripciones: subs,
    tipoSolicitado: 'cambio_plan',
  });
  assert.equal(cambio.tipoCompra, 'cambio_plan');
  assert.equal(cambio.esCambioPlan, true);
  assert.equal(cambio.requiereConfirmacionReduccion, false);
  // Cambio pedido SIN cruce real → cambioPlanInvalido (el edge lo rechaza con 400).
  const invalido = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 5 },
    suscripciones: subs,
    tipoSolicitado: 'cambio_plan',
  });
  assert.equal(invalido.cambioPlanInvalido, true);
});

test('clasificarCompra: reducción de cupo (cambio a individual) exige confirmación explícita', () => {
  const subs = [
    { modulo: 'manage', estado: 'activa', fecha_fin: enDias(Date.now(), 10), puestos: 5 },
  ];
  // Activa empresarial (5 puestos) → el cliente cruza a INDIVIDUAL con cambio_plan explícito.
  const r = clasificarCompra({
    modulos: ['manage'],
    modoSolicitado: 'individual',
    puestos: {},
    suscripciones: subs,
    tipoSolicitado: 'cambio_plan',
  });
  assert.equal(r.tipoCompra, 'cambio_plan');
  assert.equal(r.esCambioPlan, true, 'empresarial (5) → individual cruza modalidad');
  assert.equal(r.requiereConfirmacionReduccion, true, '5 puestos → 1 reduce el cupo');
  assert.equal(r.detalles[0].reduceCupo, true);
  assert.equal(r.detalles[0].puestosPedidos, 1);
  // Sin cruce de modalidad (empresarial → empresarial con menos puestos) NO es cambio de plan:
  // el tipo cae a renovación (puestos pedidos <= actuales) y el cambio_plan pedido sin cruce
  // queda marcado inválido (el edge lo rechaza con 400).
  const mismoModo = clasificarCompra({
    modulos: ['manage'],
    modoSolicitado: 'empresarial',
    puestos: { manage: 3 },
    suscripciones: subs,
  });
  assert.equal(mismoModo.tipoCompra, 'renovacion');
  assert.equal(mismoModo.requiereConfirmacionReduccion, true, 'bajar 5 → 3 igual reduce cupo');
});

test('alcanceDe: sella cupo base/objetivo, incremento, fecha y fin cotizados por módulo', () => {
  const fin = enDias(Date.now(), 20);
  const clasif = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 5 },
    suscripciones: [{ modulo: 'flow', estado: 'activa', fecha_fin: fin, puestos: 3 }],
  });
  const desglose = {
    modulos: [
      {
        modulo: 'flow',
        puestos: 5,
        precioUnitarioCentavos: 100,
        subtotalCentavos: 200,
        puestosAdicionales: 2,
        prorrateado: true,
        prorrateadoHasta: fin,
      },
    ],
    descuentoBasePct: 0,
    descuentoVolumenPct: 0,
    totalCentavos: 200,
    moneda: 'USD',
  };
  const alcance = alcanceDe(clasif, desglose, 'production', '2026-12-04T10:00:00Z');
  assert.deepEqual(alcance, {
    version: 1,
    modulos: {
      flow: {
        tipo: 'ampliacion',
        cupoBase: 3,
        incremento: 2,
        cupoObjetivo: 5,
        fechaEfecto: '2026-12-04T10:00:00Z',
        finCotizado: fin,
        importeCentavos: 200,
        moneda: 'USD',
        entorno: 'production',
      },
    },
  });
});

test('ordenAbierta: modo/tipo distintos abren orden nueva; null≈ausente reutiliza órdenes viejas', () => {
  const candidatas = [
    {
      referencia: 'ref-amp',
      modulos: ['flow'],
      periodo: 'anual',
      puestos_por_modulo: { flow: 5 },
      monto_centavos: 12000,
      modo: 'empresarial',
      tipo_compra: 'ampliacion',
    },
  ];
  const intento = {
    modulos: ['flow'],
    periodo: 'anual',
    puestosPorModulo: { flow: 5 },
    montoCentavos: 12000,
    modo: 'empresarial',
    tipoCompra: 'ampliacion',
  };
  assert.equal(elegirOrdenAbierta(candidatas, intento), 'ref-amp');
  // Otro tipo (renovación del mismo intento) → orden NUEVA.
  assert.equal(
    elegirOrdenAbierta(candidatas, { ...intento, tipoCompra: 'renovacion' }),
    null,
  );
  // Orden vieja sin modo/tipo + intento sin modo/tipo → compatible (null ≈ ausente).
  const vieja = [{ ...candidatas[0], modo: null, tipo_compra: null }];
  const sinSellado = { ...intento, modo: null, tipoCompra: null };
  assert.equal(elegirOrdenAbierta(vieja, sinSellado), 'ref-amp');
});

// ── Bloque B: contratos SQL reales (PGlite) ──────────────────────────────────────────────

test('registrar_intencion_pago con modo/tipo persiste y los tramos salen con el tipo correcto', async () => {
  const db = new PGlite();
  const owner = '20000000-0000-4000-8000-000000000001';
  const member = '20000000-0000-4000-8000-000000000002';
  const email = (uid) => `${uid.slice(-12)}@test.local`;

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
    // Bootstrap sintético idéntico al de vigenciaTramosContracts (roles, auth, storage).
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
        ('${member}', '${email(member)}');
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant all on functions
        to anon, authenticated, service_role;
    `);

    // Replay REAL mínimo del dominio de pagos (igual selección que vigenciaTramosContracts).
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
    // 00005 es del agente paralelo (puede NO existir aún cuando corre este test): glob condicional.
    const presentes = readdirSync(migrationsDir)
      .filter((n) => /^20261203000005.*\.sql$/.test(n))
      .sort();
    for (const nombre of presentes) {
      await apply(nombre.replace(/\.sql$/, ''));
    }
    await apply('20261203000006_compra_tipos');

    assert.equal(
      String((await filas('select public.deployment_schema_version() as v'))[0].v),
      '20261203000006',
    );

    // ══ Fase 1: compra base mensual (6 argumentos, la firma MÁS VIEJA sigue viva) ═══════
    const compraOk = (
      await filas(
        "select public.registrar_intencion_pago($1, 'ref-base', array['flow'], 'mensual', 2500::bigint, '{\"flow\":1}'::jsonb) as ok",
        [owner],
      )
    )[0].ok;
    assert.equal(compraOk, true);
    const filaBase = (
      await filas("select modo, tipo_compra from public.app_pagos where referencia = 'ref-base'")
    )[0];
    assert.equal(filaBase.modo, null, 'sin modo → null (compatibilidad)');
    assert.equal(filaBase.tipo_compra, null);
    // El edge vincula el txn de Paddle a la orden pendiente ANTES del webhook (simularlo).
    await db.query("update public.app_pagos set txn_id = 'txn_base' where referencia = 'ref-base'");
    assert.equal(
      (await filas("select public.confirmar_pago_paddle('ref-base', 'txn_base', 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'production') as r"))[0].r,
      'activado',
    );
    const tramoBase = (
      await filas(`
        select tipo_compra, cupo from public.app_vigencia_tramos
          where user_id = $1 and modulo = 'flow' and estado = 'vigente'`, [owner])
    )[0];
    assert.deepEqual([tramoBase.tipo_compra, Number(tramoBase.cupo)], ['compra', 1]);

    // ══ Fase 2: ampliación prorrateada — tramo adicional alineado al fin del base ═══════
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno, modo, tipo_compra)
      values ('ref-amp', '${owner}', array['flow'], 'anual', 12000, 'pendiente', 'txn_amp',
              '{"flow":3}'::jsonb, 'production', 'empresarial', 'ampliacion');
    `);
    await db.query("select public.activar_suscripciones('ref-amp', 'txn_amp')");
    const ampliacion = (
      await filas(`
        select tipo_compra, cupo, inicio, fin,
               extract(epoch from (fin - (select fin from public.app_vigencia_tramos
                                          where user_id = $1 and modulo = 'flow' and tipo_compra = 'compra'))) as delta_base
          from public.app_vigencia_tramos
          where user_id = $1 and modulo = 'flow' and tipo_compra = 'ampliacion'`, [owner])
    )[0];
    assert.equal(ampliacion.tipo_compra, 'ampliacion');
    assert.equal(Number(ampliacion.cupo), 2, '3 pedidos − 1 actual = 2 adicionales');
    assert.ok(Math.abs(Number(ampliacion.delta_base)) < 60, 'fin de la ampliación = fin del base');
    assert.ok(
      Math.abs(ampliacion.inicio.getTime() - Date.now()) < 60_000,
      'la ampliación arranca hoy',
    );
    // La proyección suma el cupo y conserva el fin del base.
    const proyeccion = (
      await filas("select puestos from public.app_suscripciones where user_id = $1 and modulo = 'flow'", [owner])
    )[0];
    assert.equal(Number(proyeccion.puestos), 3);
    // 8 argumentos (sin tipo) y 6 argumentos siguen insertando (defaults null).
    assert.equal(
      (
        await filas(
          "select public.registrar_intencion_pago($1, 'ref-7args', array['flow'], 'mensual', 2500::bigint, '{\"flow\":1}'::jsonb, 'production', 'empresarial') as ok",
          [owner],
        )
      )[0].ok,
      true,
    );
    // Tipo inválido → rechaza.
    await rechaza(
      db.query(
        "select public.registrar_intencion_pago($1, 'ref-bad', array['flow'], 'mensual', 2500::bigint, '{}'::jsonb, 'production', 'empresarial', 'upgrade')",
        [owner],
      ),
      /tipo_compra_invalido/,
    );
    await rechaza(
      db.query(
        "select public.registrar_intencion_pago($1, 'ref-bad2', array['flow'], 'mensual', 2500::bigint, '{}'::jsonb, 'production', 'familiar', null)",
        [owner],
      ),
      /modo_invalido/,
    );

    // ══ Fase 3: renovación anticipada con tipo explícito — acumula desde fecha_fin ══════
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno, modo, tipo_compra)
      values ('ref-ren', '${owner}', array['flow'], 'mensual', 2500, 'pendiente', 'txn_ren',
              '{"flow":3}'::jsonb, 'production', 'empresarial', 'renovacion');
    `);
    await db.query("select public.activar_suscripciones('ref-ren', 'txn_ren')");
    const renovacion = (
      await filas(`
        select tipo_compra, cupo, extract(epoch from (inicio - now())) as inicio_delta
          from public.app_vigencia_tramos
          where user_id = $1 and modulo = 'flow' and tipo_compra = 'renovacion'`, [owner])
    )[0];
    assert.equal(renovacion.tipo_compra, 'renovacion');
    assert.equal(Number(renovacion.cupo), 3, 'renovación fija el cupo base completo, no delta');
    assert.ok(renovacion.inicio_delta > 25 * 86400, 'arranca en la fecha_fin acumulada (~1 mes)');

    // ══ Fase 4: cambio de plan — base+ampliación a historico y tramo nuevo HOY ══════════
    const finManageLegado = Date.now() + 86_400_000;
    await db.exec(`
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin, puestos)
        values ('${member}', 'manage', 'mensual', to_timestamp(${Math.floor(finManageLegado / 1000)}), 1);
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, estado, txn_id,
         puestos_por_modulo, paddle_entorno, modo, tipo_compra)
      values ('ref-cambio', '${member}', array['manage'], 'anual', 30000, 'pendiente', 'txn_cambio',
              '{"manage":5}'::jsonb, 'production', 'empresarial', 'cambio_plan');
    `);
    await db.query("select public.activar_suscripciones('ref-cambio', 'txn_cambio')");
    const cambioNuevo = (
      await filas(`
        select tipo_compra, cupo, extract(epoch from (inicio - now())) as inicio_delta,
               extract(epoch from (fin - now())) as fin_delta
          from public.app_vigencia_tramos
          where user_id = $1 and modulo = 'manage' and estado = 'vigente'`, [member])
    )[0];
    assert.deepEqual([cambioNuevo.tipo_compra, Number(cambioNuevo.cupo)], ['cambio_plan', 5]);
    assert.ok(Math.abs(Number(cambioNuevo.inicio_delta)) < 60, 'el cambio arranca HOY');
    assert.ok(
      Number(cambioNuevo.fin_delta) > 364 * 86400 && Number(cambioNuevo.fin_delta) < 366 * 86400,
      'un año calendario (el reloj NO se acumula en cambio de plan)',
    );
    const proyeccionCambio = (
      await filas("select periodo, puestos from public.app_suscripciones where user_id = $1 and modulo = 'manage'", [member])
    )[0];
    assert.deepEqual([proyeccionCambio.periodo, Number(proyeccionCambio.puestos)], ['anual', 5]);

    // ══ Fase 5: ampliación de usuario LEGADO (proyección sin tramos) — materializa base ══
    await db.exec(`
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin, puestos)
        values ('${member}', 'flow', 'semestral', now() + interval '90 days', 2);
    `);
    await db.query(
      "select public.activar_modulo_tramos($1, 'flow', 'ampliacion', 2, 'mensual', null, 'production')",
      [member],
    );
    const legado = await entero('select public.cupo_efectivo_en($1, \'flow\', now()) as n', [member]);
    assert.equal(legado, 4, 'base legado 2 (materializado) + ampliación 2');
    const tramoLegado = (
      await filas(`
        select tipo_compra, extract(epoch from (fin - now())) as fin_delta
          from public.app_vigencia_tramos
          where user_id = $1 and modulo = 'flow' and tipo_compra = 'compra'`, [member])
    )[0];
    assert.ok(
      Number(tramoLegado.fin_delta) > 89 * 86400,
      'el base legado se materializa hasta la fecha_fin de la proyección',
    );

    console.log('Contratos compra-tipos: modo/tipo persistidos, ampliación al fin del base, cambio de plan y compat OK');

    await apply('20261005000021_mis_accesos');
    await apply('20261203000007_equipo');
    // Ronda H-01: reserva de creación (H-02) + alcance aceptado.
    await apply('20261204000001_reserva_creacion');
    await apply('20261204000002_alcance_aceptado');
    await db.exec(`
      update public.app_config set valor = true where clave = 'suscripciones_activas';
      insert into public.cf_proyectos (id, user_id, codigo, nombre)
      values ('30000000-0000-4000-8000-000000000001', '${owner}', 'CF-EQUIPO', 'Proyecto sintético');
      insert into auth.users (id, email)
      values ('10000000-0000-4000-8000-000000000003', 'editor@test.local'),
             ('10000000-0000-4000-8000-000000000004', 'lector@test.local'),
             ('10000000-0000-4000-8000-000000000005', 'externo@test.local');
    `);
    const editor = '10000000-0000-4000-8000-000000000003';
    const lector = '10000000-0000-4000-8000-000000000004';
    const externo = '10000000-0000-4000-8000-000000000005';
    const proyecto = '30000000-0000-4000-8000-000000000001';
    const rol = async (uid) => {
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]);
    };
    const equipo = async (id) => (await filas('select public.equipo_suscripcion($1) as data', [id]))[0].data;
    const acceso = async () => (await filas(
      "select public.mis_accesos_detalle('flow', $1) as data", [proyecto],
    ))[0].data;
    const suscripcion = await entero(
      "select id as n from public.app_suscripciones where user_id = $1 and modulo = 'flow'", [owner],
    );
    await rol(owner);
    const asignar = async (correo) => (await filas(
      'select public.asignar_puesto($1, $2) as data', [suscripcion, correo],
    ))[0].data;
    assert.equal((await asignar('lector@test.local')).puede_editar, false);
    assert.equal((await filas('select public.asignar_puesto($1, $2, true) as data',
      [suscripcion, 'editor@test.local']))[0].data.puede_editar, true);
    await rechaza(db.query('select public.cambiar_permiso_miembro($1, $2, null)', [suscripcion, lector]), /permiso_requerido/);
    await db.query('select public.cambiar_permiso_miembro($1, $2, true)', [suscripcion, lector]);
    await db.query('select public.cambiar_permiso_miembro($1, $2, false)', [suscripcion, lector]);
    assert.equal((await equipo(suscripcion)).historial.length, 4);
    await rol(editor);
    assert.equal((await acceso()).proyecto.puede_editar, true);
    await rechaza(db.query('select public.equipo_suscripcion($1)', [suscripcion]), /no_autorizado/);
    await rol(lector);
    assert.deepEqual((await acceso()).proyecto, { puede_leer: true, puede_editar: false, motivo: 'solo_lectura' });
    await rol(externo);
    assert.equal((await acceso()).proyecto.puede_leer, false);
    await db.exec('reset role');
    await db.query(
      "select public.activar_modulo_tramos($1, 'flow', 'ampliacion', 2, 'mensual', null, 'production')", [owner],
    );
    const antes = await entero("select public.cupo_efectivo_en($1, 'flow', now()) as n", [owner]);
    await db.query(
      "select public.activar_modulo_tramos($1, 'flow', 'renovacion', 2, 'mensual', null, 'production')", [owner],
    );
    assert.ok(antes > 2);
    assert.equal(await entero("select public.cupo_efectivo_en($1, 'flow', now()) as n", [owner]), 2);
    await rol(owner);
    assert.ok((await equipo(suscripcion)).excedentes_desde);
    await rol(editor);
    assert.equal((await acceso()).proyecto.motivo, 'excedente');
    assert.equal((await filas('select public.mis_accesos() as data'))[0].data.includes('flow'), false);
    await rol(owner);
    await db.query('select public.quitar_puesto($1, $2)', [suscripcion, lector]);
    assert.equal((await equipo(suscripcion)).historial[0].evento, 'retiro');
    await rol(editor);
    assert.equal((await acceso()).proyecto.puede_editar, true);
    console.log('Contratos Equipo: lectura por defecto, rol explícito, auditoría, cupo y acceso por proyecto OK');

    // ══ H-01 · alcance aceptado: se aplica lo cotizado o la orden va a revisión ═════════
    await db.exec('reset role');
    const h1 = '40000000-0000-4000-8000-000000000001';
    const h2 = '40000000-0000-4000-8000-000000000002';
    const h3 = '40000000-0000-4000-8000-000000000003';
    const h4 = '40000000-0000-4000-8000-000000000004';
    await db.exec(`
      insert into auth.users (id, email) values
        ('${h1}', 'h1@test.local'), ('${h2}', 'h2@test.local'),
        ('${h3}', 'h3@test.local'), ('${h4}', 'h4@test.local');
    `);
    const crearBase = async (uid, modulo, cupo) =>
      (
        await filas(
          "select public.activar_modulo_tramos($1, $2, 'compra', $3, 'anual', null, 'production') as fin",
          [uid, modulo, cupo],
        )
      )[0].fin;
    const alcanceJson = (modulos) => JSON.stringify({ version: 1, modulos });
    const crearOrden = async (uid, ref, modulosArr, puestos, tipo, alcance) =>
      db.query(
        `select public.registrar_intencion_pago($1, $2, $3::text[], 'anual', 12000::bigint,
           $4::jsonb, 'production', 'empresarial', $5, $6::jsonb) as ok`,
        [uid, ref, modulosArr, JSON.stringify(puestos), tipo, alcance],
      );
    const confirmar = async (ref, txn) =>
      (
        await filas(
          "select public.confirmar_pago_paddle($1, $2, 'ctm_01m87kb8may8jn1z4yvbh4gpps', 'production') as r",
          [ref, txn],
        )
      )[0].r;
    const tramosPago = async (ref) =>
      filas(
        `select t.tipo_compra, t.cupo, t.inicio, t.fin
           from public.app_vigencia_tramos t
           join public.app_pagos p on p.id = t.pago_id
          where p.referencia = $1 order by t.id`,
        [ref],
      );

    // 1) Ampliación: aplica incremento y ventana GUARDADOS (aunque el webhook llegue después).
    const finBase1 = await crearBase(h1, 'flow', 3);
    const fechaEfecto1 = new Date(Date.now() - 60_000).toISOString();
    await crearOrden(h1, 'ref-h1', ['flow'], { flow: 5 }, 'ampliacion', alcanceJson({
      flow: {
        tipo: 'ampliacion', cupoBase: 3, incremento: 2, cupoObjetivo: 5,
        fechaEfecto: fechaEfecto1, finCotizado: finBase1.toISOString(),
        importeCentavos: 2000, moneda: 'USD', entorno: 'production',
      },
    }));
    await db.query("update public.app_pagos set txn_id = 'txn_h1' where referencia = 'ref-h1'");
    assert.equal(await confirmar('ref-h1', 'txn_h1'), 'activado');
    const ampH1 = (await tramosPago('ref-h1'))[0];
    assert.equal(ampH1.tipo_compra, 'ampliacion');
    assert.equal(Number(ampH1.cupo), 2);
    assert.ok(Math.abs(ampH1.inicio.getTime() - Date.parse(fechaEfecto1)) < 2000, 'inicio = fecha aceptada');
    assert.equal(ampH1.fin.getTime(), finBase1.getTime(), 'fin = fin cotizado');
    // Duplicado: no extiende ni duplica el tramo.
    assert.equal(await confirmar('ref-h1', 'txn_h1'), 'ya_vinculado');
    assert.equal((await tramosPago('ref-h1')).length, 1);

    // 2) Cupo cambiado entre cotización y pago → revisión, CERO tramos.
    const finBase2 = await crearBase(h2, 'flow', 3);
    await db.query(
      "select public.activar_modulo_tramos($1, 'flow', 'ampliacion', 1, 'anual', null, 'production')",
      [h2],
    );
    await crearOrden(h2, 'ref-h2', ['flow'], { flow: 5 }, 'ampliacion', alcanceJson({
      flow: {
        tipo: 'ampliacion', cupoBase: 3, incremento: 2, cupoObjetivo: 5,
        fechaEfecto: new Date().toISOString(), finCotizado: finBase2.toISOString(),
        importeCentavos: 2000, moneda: 'USD', entorno: 'production',
      },
    }));
    await db.query("update public.app_pagos set txn_id = 'txn_h2' where referencia = 'ref-h2'");
    assert.equal(await confirmar('ref-h2', 'txn_h2'), 'revision');
    assert.equal((await tramosPago('ref-h2')).length, 0, 'nada se aplica si el alcance no cuadra');
    assert.deepEqual(
      (await filas("select estado, motivo_revision from public.app_pagos where referencia = 'ref-h2'"))[0],
      { estado: 'revision', motivo_revision: 'alcance_incompatible:flow:cupo_cambiado' },
    );

    // 3) Orden de 2 módulos: uno incompatible → ninguno se aplica (todo o nada).
    const finF3 = await crearBase(h3, 'flow', 2);
    const finM3 = await crearBase(h3, 'manage', 2);
    await crearOrden(h3, 'ref-h3', ['flow', 'manage'], { flow: 3, manage: 2 }, 'ampliacion', alcanceJson({
      flow: {
        tipo: 'ampliacion', cupoBase: 2, incremento: 1, cupoObjetivo: 3,
        fechaEfecto: new Date().toISOString(), finCotizado: finF3.toISOString(),
        importeCentavos: 1000, moneda: 'USD', entorno: 'production',
      },
      manage: {
        tipo: 'ampliacion', cupoBase: 99, incremento: 1, cupoObjetivo: 100,
        fechaEfecto: new Date().toISOString(), finCotizado: finM3.toISOString(),
        importeCentavos: 1000, moneda: 'USD', entorno: 'production',
      },
    }));
    await db.query("update public.app_pagos set txn_id = 'txn_h3' where referencia = 'ref-h3'");
    assert.equal(await confirmar('ref-h3', 'txn_h3'), 'revision');
    assert.equal((await tramosPago('ref-h3')).length, 0, 'ni el módulo válido se aplica');

    // 4) Orden SIN alcance (pre-migración): conserva la inferencia anterior.
    await crearBase(h4, 'flow', 2);
    await crearOrden(h4, 'ref-h4', ['flow'], { flow: 4 }, 'ampliacion', null);
    await db.query("update public.app_pagos set txn_id = 'txn_h4' where referencia = 'ref-h4'");
    assert.equal(await confirmar('ref-h4', 'txn_h4'), 'activado');
    const ampH4 = (await tramosPago('ref-h4'))[0];
    assert.equal(ampH4.tipo_compra, 'ampliacion');
    assert.equal(Number(ampH4.cupo), 2, '4 pedidos − 2 actuales');

    console.log('Contratos H-01: alcance aplicado exacto, cupo cambiado a revisión sin tramos, 2 módulos todo-o-nada y orden sin alcance inferida OK');
  } finally {
    await db.close();
  }
});
