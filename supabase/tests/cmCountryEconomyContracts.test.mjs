// Contrato del país/economía POR PROYECTO de CivilManager sobre PGlite: esqueleto mínimo
// (tablas cm_* con la forma que las migraciones esperan y empresa_* simulados) + las 2
// migraciones reales de economía. Un trigger inventado (reject_bad_economy) prueba que un
// fallo al guardar no deja rastro: el contador de cm_guardado_prueba no se mueve.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');

test('CM: país y economía son del proyecto, con versión y dueño', async () => {
  const db = new PGlite();
  const owner = '10000000-0000-4000-8000-000000000001';
  const editor = '10000000-0000-4000-8000-000000000002';
  const otro = '10000000-0000-4000-8000-000000000003';
  const lector = '10000000-0000-4000-8000-000000000004';
  const proyecto = '20000000-0000-4000-8000-000000000001';
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid stable language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function public.empresa_escritura(uuid, text) returns boolean stable language sql as
        $$ select $1 = '${owner}' and auth.uid() = '${editor}' $$;
      create function public.empresa_lectura(uuid, text) returns boolean stable language sql as
        $$ select $1 = '${owner}' and auth.uid() in ('${editor}'::uuid, '${lector}'::uuid) $$;
      grant usage on schema auth to authenticated, anon;
      create table public.cm_proyectos (
        id uuid primary key, user_id uuid not null, codigo text, nombre text,
        created_at timestamptz default now(), updated_at timestamptz default now(),
        experiencia text
      );
      create table public.cm_config (
        user_id uuid primary key, config jsonb default '{}', config_listas jsonb default '{}',
        categorias_apu jsonb default '[]', updated_at timestamptz default now()
      );
      create table public.cm_factores_prestacionales (id uuid, proyecto_id uuid, user_id uuid, codigo text);
      create table public.cm_cargos (id uuid, proyecto_id uuid, user_id uuid, codigo text);
      create table public.cm_cuadrillas (id uuid, proyecto_id uuid, user_id uuid, codigo text, descripcion text);
      create table public.cm_cuadrilla_integrantes (id uuid, proyecto_id uuid, cuadrilla_id uuid, cargo_id text, cantidad numeric);
      create table public.cm_equipos (id uuid, proyecto_id uuid, user_id uuid, codigo text);
      create table public.cm_insumos (id uuid, proyecto_id uuid, user_id uuid, codigo text);
      create table public.cm_proveedores (id uuid, proyecto_id uuid, user_id uuid, codigo text);
      create table public.cm_apus (id uuid, proyecto_id uuid, user_id uuid, codigo text);
      create table public.cm_presupuestos (id uuid, proyecto_id uuid, user_id uuid, codigo text, created_at timestamptz);
      create table public.cm_guardado_prueba (proyecto_id uuid, payload jsonb);
      create function public.cm_save_state(uuid, jsonb) returns void language plpgsql security definer as $$
      begin
        if auth.uid() not in ('${owner}'::uuid, '${editor}'::uuid) then
          raise exception 'no_autorizado';
        end if;
        insert into public.cm_guardado_prueba values ($1, $2);
      end $$;
      alter table public.cm_proyectos enable row level security;
      create policy visible on public.cm_proyectos for select to authenticated
        using (user_id = auth.uid() or public.empresa_lectura(user_id, 'manage'));
      insert into public.cm_proyectos(id, user_id, codigo, nombre, updated_at)
        values ('${proyecto}', '${owner}', 'CM-1', 'Obra', '2026-01-01T00:00:00.000456Z'),
               ('20000000-0000-4000-8000-000000000002', '${owner}', 'CM-2', 'Otra obra', default);
      insert into public.cm_config(user_id, config)
        values ('${owner}', '{"pais":"CO","salario_base":999}'),
               ('${editor}', '{"pais":"PE","salario_base":111}');
    `);
    await db.exec(
      await readFile(new URL('../migrations/20261202000001_cm_project_country_economy.sql', import.meta.url), 'utf8'),
    );
    await db.exec(
      await readFile(new URL('../migrations/20261202000002_cm_economy_repair.sql', import.meta.url), 'utf8'),
    );
    await db.exec(`
      create function public.reject_bad_economy() returns trigger language plpgsql as $$
      begin
        if new.economia ->> 'salario_base' = '-1' then raise exception 'economia_rechazada'; end if;
        return new;
      end $$;
      create trigger reject_bad_economy before update of economia on public.cm_proyectos
        for each row execute function public.reject_bad_economy();
    `);
    await db.exec('grant select on all tables in schema public to authenticated; set role authenticated');
    const as = (id) =>
      db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await as(owner);
    const backfill = (await db.query('select economia, economia_revision from public.cm_proyectos where id=$1', [proyecto])).rows[0];
    assert.equal(backfill.economia.salario_base, 999);
    assert.equal(backfill.economia_revision, true);
    await as(otro);
    await assert.rejects(
      db.query('select public.cm_asignar_pais_proyecto($1,$2)', [proyecto, 'PE']),
      /no_autorizado/,
    );
    await as(owner);
    await db.query('select public.cm_asignar_pais_proyecto($1,$2)', [proyecto, 'PE']);
    const pais = (await db.query('select pais_codigo from public.cm_proyectos where id=$1', [proyecto])).rows[0].pais_codigo;
    assert.equal(pais, 'PE');
    await assert.rejects(
      db.query('select public.cm_asignar_pais_proyecto($1,$2)', [proyecto, 'MX']),
      /pais_invalido/,
    );

    const {
      rows: [{ token: version }],
    } = await db.query(
      "select to_jsonb(updated_at) #>> '{}' as token from public.cm_proyectos where id=$1",
      [proyecto],
    );
    const economia = { pais: 'PE', salario_base: 1230, moneda: 'PEN', iva_pct: 18 };
    await db.query('select public.cm_save_economia_proyecto($1,$2,$3)', [
      proyecto,
      JSON.stringify(economia),
      version,
    ]);
    await assert.rejects(
      db.query('select public.cm_save_economia_proyecto($1,$2,$3)', [proyecto, '{}', '2000-01-01T00:00:00Z']),
      /conflicto_concurrencia/,
    );
    await as(editor);
    await db.query('select public.cm_save_economia_proyecto($1,$2,null)', [proyecto, '{"salario_base":555}']);

    const datos = (await db.query('select public.cm_get_data($1) as data', [proyecto])).rows[0].data;
    assert.equal(datos.config.config.salario_base, 555); // del proyecto, no de la cuenta del editor
    assert.equal(datos.proyectos[0].pais_codigo, 'PE');
    await db.query('select public.cm_save_project_state($1,$2)', [proyecto, '{"config":{"pais":"PE","salario_base":600}}']);
    assert.equal((await db.query('select economia from public.cm_proyectos where id=$1', [proyecto])).rows[0].economia.salario_base, 600);
    await as(lector);
    assert.equal((await db.query('select public.cm_get_data($1) as data', [proyecto])).rows[0].data.proyectos[0].id, proyecto);
    await assert.rejects(db.query('select public.cm_confirmar_economia($1)', [proyecto]), /no_autorizado/);
    await assert.rejects(db.query('select public.cm_save_project_state($1,$2)', [proyecto, '{"config":{"pais":"PE"}}']), /no_autorizado/);
    await as(otro);
    assert.equal((await db.query('select public.cm_get_data($1) as data', [proyecto])).rows[0].data, null);
    await assert.rejects(db.query('select public.cm_save_project_state($1,$2)', [proyecto, '{"config":{"pais":"PE"}}']), /no_autorizado/);
    await as(owner);
    await db.query('select public.cm_save_project_state($1,$2)', [proyecto, '{"config":{"pais":"PE","salario_base":700}}']);
    const after = (await db.query('select economia, pais_codigo from public.cm_proyectos where id=$1', [proyecto])).rows[0];
    assert.equal(after.economia.salario_base, 700);
    assert.equal(after.pais_codigo, 'PE');
    const account = (await db.query('select config from public.cm_config where user_id=$1', [owner])).rows[0].config;
    assert.equal(account.salario_base, 999);
    const beforeCount = (await db.query('select count(*)::int as n from public.cm_guardado_prueba')).rows[0].n;
    await assert.rejects(
      db.query('select public.cm_save_project_state($1,$2)', [proyecto, '{"config":{"pais":"PE","salario_base":-1}}']),
      /economia_rechazada/,
    );
    assert.equal((await db.query('select count(*)::int as n from public.cm_guardado_prueba')).rows[0].n, beforeCount);
    await db.query('select public.cm_confirmar_economia($1)', [proyecto]);
    assert.equal((await db.query('select economia_revision from public.cm_proyectos where id=$1', [proyecto])).rows[0].economia_revision, false);
  } finally {
    await db.close();
  }
});
