// Contratos SQL del CANDADO DE VIGENCIA en escrituras (ronda suscripciones 2026-12-03):
// las 5 escrituras que solo comprobaban propiedad (y las 3 policies owner de plan_pdfs)
// exigen acceso_modulo TAMBIÉN para el propietario. Replay de migraciones REALES con las
// funciones de suscripción REALES (sin stubs de acceso_modulo/empresa_*): dueño activo pasa,
// dueño vencido rechaza suscripcion_requerida, flag apagado pasa, ajeno conserva sus errores
// de hoy (el guard nuevo va DESPUÉS de la verificación de propiedad). Lectura/exportación NO
// se restringe: política de producto, fuera del alcance de esta migración.
// Base desechable PGlite, sin servicios externos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url));

test('Vigencia de suscripción en escrituras de contenido (dueño, miembro, ajeno, flag)', async () => {
  const db = new PGlite();
  const owner = '10000000-0000-4000-8000-000000000001';
  const editor = '10000000-0000-4000-8000-000000000002'; // miembro con puede_editar
  const stranger = '10000000-0000-4000-8000-000000000003';
  const cfProyecto = '20000000-0000-4000-8000-000000000001'; // proyecto flow del owner
  const cmProyecto = '20000000-0000-4000-8000-000000000002'; // proyecto manage del owner
  const pdfVigente = `${owner}/vigencia-activo.pdf`;

  const apply = async (name) => {
    const sql = await readFile(`${migrationsDir}${name}.sql`, 'utf8');
    try {
      await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  };

  try {
    // ── Bootstrap sintético (roles, auth, storage) + tablas cf mínimas ────────────────
    // El esquema cf completo vive en migraciones previas a producción; los cuerpos bajo
    // test solo validan/leen estas dos tablas (mismo recurso de saveContracts.mjs).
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
      insert into auth.users values
        ('${owner}', 'owner@test.local'),
        ('${editor}', 'editor@test.local'),
        ('${stranger}', 'stranger@test.local');
      insert into public.cf_proyectos (id, user_id, codigo, nombre)
        values ('${cfProyecto}', '${owner}', 'P1', 'Prueba');
      -- Simula los permisos predeterminados de Supabase para tablas y funciones creadas
      -- por migraciones (el hardening 20261005000020 revoca PUBLIC de empresa_* y las
      -- policies las invocan como authenticated, igual que en producción).
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant all on functions
        to anon, authenticated, service_role;
    `);

    // ── Replay REAL en orden de despliegue (acceso_modulo y empresa_* REALES) ─────────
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
    await apply('20261004000000_suscripciones_empresa');
    await apply('20261005000020_hardening_uuid_seguro_y_anon');
    await apply('20261118000000_cm_doctrina_fixes');
    await apply('20261123000000_cm_save_integrity');
    await apply('20261123000001_cm_read_scope');
    await apply('20261127000000_cm_save_parcial_y_cierre');
    await apply('20261201000000_cf_aps_copia_proyecto');
    await apply('20261201000001_cf_aparatos_proyecto_read_only');
    await apply('20261202000000_pais_codigo_normativo');
    await apply('20261202000001_cm_project_country_economy');
    await apply('20261202000002_cm_economy_repair');
    await apply('20261202000006_schema_version_bump');
    await apply('20261202000008_sonda_contratos_deploy');
    // Ronda de suscripciones: cualquier migración 20261203000001_* (hermanas de esta ronda,
    // si ya existen en el árbol) y la de este candado.
    for (const hermana of readdirSync(migrationsDir)
      .filter((f) => f.startsWith('20261203000001_') && f.endsWith('.sql'))
      .sort()) {
      await apply(hermana.replace(/\.sql$/, ''));
    }
    await apply('20261203000002_candado_vigencia');

    // ── Estado base (como root: RLS de contenido solo gobierna a authenticated) ───────
    await db.exec(`
      insert into public.cm_proyectos (id, user_id, codigo, nombre)
        values ('${cmProyecto}', '${owner}', 'CM-1', 'Obra');
      -- Economía ya confirmable: cm_confirmar_economia debe llegar HASTA el guard nuevo
      -- (para ajeno/pendiente el error sigue siendo el de hoy).
      update public.cm_proyectos
        set economia = '{"pais":"CO","salario_base":100}'::jsonb,
            pais_codigo = 'CO',
            economia_revision = true
        where id = '${cmProyecto}';
      insert into storage.objects values ('plan_pdfs', '${owner}/base.pdf');
      update public.app_config set valor = true where clave = 'suscripciones_activas';
    `);

    await db.exec('set role authenticated');
    const as = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);

    // Las 5 escrituras bajo test (mismo payload para todas las fases).
    let secuencias = 0;
    const crearCf = () =>
      db.query('select public.save_proyecto($1, $2) as p', [
        `VIG-${++secuencias}`,
        'Proyecto vigencia',
      ]);
    const guardarAps = () =>
      db.query('select public.save_aparatos_proyecto($1, $2, null) as rev', [
        cfProyecto,
        JSON.stringify([{ client_id: 'lvro', s: 'L', n: 'Lavamanos', ucaf: 1 }]),
      ]);
    const guardarEco = () =>
      db.query('select public.cm_save_economia_proyecto($1, $2, null) as token', [
        cmProyecto,
        JSON.stringify({ pais: 'CO', salario_base: 200 }),
      ]);
    const confirmarEco = () => db.query('select public.cm_confirmar_economia($1)', [cmProyecto]);
    const asignarPais = (pais = 'PE') =>
      db.query('select public.cm_asignar_pais_proyecto($1, $2)', [cmProyecto, pais]);
    const subirPdf = (nombre) =>
      db.query('insert into storage.objects values ($1, $2)', ['plan_pdfs', nombre]);
    const tocarPdf = async (nombre) =>
      (
        await db.query('update storage.objects set name = name where name = $1', [nombre])
      ).rowCount;
    const borrarPdf = async (nombre) =>
      (await db.query('delete from storage.objects where name = $1', [nombre])).rowCount;
    const escrituras = async () =>
      Promise.allSettled([crearCf(), guardarAps(), guardarEco(), confirmarEco(), asignarPais()]);
    const todasRechazan = async (patron) => {
      const resultados = await escrituras();
      const fallidas = resultados.filter(
        (r) => r.status === 'rejected' && patron.test(String(r.reason?.message ?? r.reason)),
      );
      assert.equal(fallidas.length, 5, `esperaba 5 rechazos ${patron}: ${JSON.stringify(resultados.map((r) => r.status === 'rejected' ? String(r.reason?.message ?? r.reason) : 'ok'))}`);
    };
    const todasPasan = async () => {
      const resultados = await escrituras();
      const ok = resultados.filter((r) => r.status === 'fulfilled');
      assert.equal(ok.length, 5, `esperaba 5 confirmaciones: ${JSON.stringify(resultados.map((r) => r.status === 'rejected' ? String(r.reason?.message ?? r.reason) : 'ok'))}`);
    };

    // ── Fase A: flag ON, dueño SIN suscripción → todo rechaza suscripcion_requerida ───
    await as(owner);
    await todasRechazan(/suscripcion_requerida/);
    await assert.rejects(subirPdf(), /row-level security/i);
    // Los datos NO cambiaron: el guard corre antes de cualquier escritura.
    assert.equal(
      (
        await db.query(
          'select count(*)::int as n from public.cf_aparatos_proyecto where proyecto_id = $1',
          [cfProyecto],
        )
      ).rows[0].n,
      0,
    );

    // ── Fase B: dueño ACTIVO (flow + manage) y miembro editor → todo pasa ─────────────
    await db.exec('reset role');
    await db.exec(`
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin) values
        ('${owner}', 'flow', 'mensual', now() + interval '1 month'),
        ('${owner}', 'manage', 'mensual', now() + interval '1 month');
      insert into public.app_suscripciones_miembros (suscripcion_id, user_id, asignado_por, puede_editar)
        select s.id, '${editor}', '${owner}', true from public.app_suscripciones s
        where s.user_id = '${owner}';
      -- Economía de nuevo pendiente de confirmación para la fase (asignar país la deja lista).
      update public.cm_proyectos
        set economia_revision = true, pais_codigo = 'CO'
        where id = '${cmProyecto}';
    `);
    await db.exec('set role authenticated');
    await as(owner);
    await todasPasan();
    // El wrapper save_proyecto(text,text) conserva su cuerpo intacto tras el guard.
    await assert.rejects(db.query("select public.save_proyecto('', 'x')"), /codigo_requerido/);
    await assert.rejects(
      db.query("select public.save_proyecto(repeat('x', 51), 'n')"),
      /texto_demasiado_largo/,
    );
    const revisionAps = (
      await guardarAps()
    ).rows[0].rev;
    assert.ok(revisionAps, 'guardarAps devuelve revisión');
    // Miembro con puede_editar y suscripción del dueño vigente: pasa por empresa_escritura
    // (brazo miembro) + acceso_modulo (brazo miembro) — un caso representa a los dos módulos.
    await as(editor);
    await guardarAps();
    await guardarEco();
    await as(owner);
    assert.ok(await subirPdf(pdfVigente), 'PDF del dueño activo insertado');

    // ── Fase C: dueño VENCIDO (fecha_fin < now()) → suscripcion_requerida ─────────────
    await db.exec('reset role');
    await db.exec(`
      update public.app_suscripciones
        set fecha_fin = now() - interval '1 day'
        where user_id = '${owner}';
      -- Reset confirmable: pais_codigo DEBE igualar economia->>'pais' para que el
      -- pre-check de cm_confirmar_economia llegue HASTA el guard de vigencia.
      update public.cm_proyectos
        set economia = '{"pais":"CO","salario_base":100}'::jsonb,
            pais_codigo = 'CO',
            economia_revision = true
        where id = '${cmProyecto}';
    `);
    await db.exec('set role authenticated');
    await as(owner);
    await todasRechazan(/suscripcion_requerida/);
    await assert.rejects(
      subirPdf(`${owner}/vigencia-vencido.pdf`),
      /row-level security/i,
    );
    // UPDATE/DELETE de storage filtran por la USING (silenciosos): la fila queda intacta.
    assert.equal(await tocarPdf(pdfVigente), 0, 'update de PDF bloqueado por vigencia');
    assert.equal(await borrarPdf(pdfVigente), 0, 'delete de PDF bloqueado por vigencia');
    // El brazo miembro de empresa_escritura exige la suscripción del dueño VIGENTE
    // (sin cambios por esta migración): el editor pierde la escritura con no_autorizado.
    await as(editor);
    await assert.rejects(guardarAps(), /no_autorizado/);
    await assert.rejects(guardarEco(), /no_autorizado/);

    // ── Fase D: flag APAGADO (suscripciones siguen vencidas) → todo pasa de nuevo ─────
    await db.exec('reset role');
    await db.exec(`
      update public.app_config set valor = false where clave = 'suscripciones_activas';
      update public.cm_proyectos
        set economia = '{"pais":"CO","salario_base":100}'::jsonb,
            pais_codigo = 'CO',
            economia_revision = true
        where id = '${cmProyecto}';
    `);
    await db.exec('set role authenticated');
    await as(owner);
    await todasPasan();
    assert.ok(await subirPdf(`${owner}/vigencia-flag-off.pdf`), 'insert pasa con flag apagado');
    assert.equal(await tocarPdf(pdfVigente), 1, 'update de PDF pasa con el flag apagado');
    assert.equal(await borrarPdf(pdfVigente), 1, 'delete de PDF pasa con el flag apagado');

    // ── Fase E: flag ON, usuario AJENO → los errores de hoy no cambian ────────────────
    await db.exec('reset role');
    await db.exec(`
      update public.app_config set valor = true where clave = 'suscripciones_activas';
      update public.cm_proyectos
        set economia = '{"pais":"CO","salario_base":100}'::jsonb,
            pais_codigo = 'CO',
            economia_revision = true
        where id = '${cmProyecto}';
    `);
    await db.exec('set role authenticated');
    await as(stranger);
    // Escrituras sobre el proyecto del dueño: propiedad primero (guard nuevo después).
    await assert.rejects(guardarAps(), /no_autorizado/);
    await assert.rejects(guardarEco(), /no_autorizado/);
    await assert.rejects(confirmarEco(), /no_autorizado_o_economia_pendiente/);
    await assert.rejects(asignarPais(), /no_autorizado/);
    // País inválido sigue verificándose ANTES que la propiedad (contrato de hoy).
    await assert.rejects(asignarPais('MX'), /pais_invalido/);
    // Proyecto inexistente: proyecto_requerido antes que cualquier guard de vigencia.
    await assert.rejects(
      db.query(
        "select public.cm_save_economia_proyecto('99999999-0000-4000-8000-000000000009', '{}', null)",
      ),
      /proyecto_requerido/,
    );
    // Creación de proyectos propias: el ajeno sin suscripción choca con el guard nuevo
    // (mismo contrato que la firma de 4 args desde 20261202000000).
    await assert.rejects(crearCf(), /suscripcion_requerida/);
    // Política INSERT de cm_proyectos (candado manage de 20260924000000, intacta).
    await assert.rejects(
      db.query(
        `insert into public.cm_proyectos (id, user_id, codigo, nombre)
          values ('30000000-0000-4000-8000-000000000001', '${stranger}', 'AJ', 'Ajeno')`,
      ),
      /row-level security/i,
    );

    // ── Fase F: ajeno CON suscripción propia sí crea sus proyectos (guard no castiga) ──
    await db.exec('reset role');
    await db.exec(`
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin)
        values ('${stranger}', 'flow', 'mensual', now() + interval '1 month');
    `);
    await db.exec('set role authenticated');
    await as(stranger);
    const creado = (await crearCf()).rows[0].p;
    assert.equal(creado.user_id, stranger, 'el ajeno con suscripción crea su propio proyecto');
    // Pero seguiría sin poder escribir el proyecto del DUEÑO (propiedad, no vigencia).
    await assert.rejects(guardarAps(), /no_autorizado/);

    // ── Versión de despliegue: la consume el gate de deploy (scripts/schemaGate.mjs) ──
    const version = (
      await db.query('select public.deployment_schema_version() as v')
    ).rows[0].v;
    assert.equal(String(version), '20261203000002');

    console.log('Contratos de vigencia: dueño activo/vencido, flag apagado, miembro y ajeno OK');
  } finally {
    await db.close();
  }
});
