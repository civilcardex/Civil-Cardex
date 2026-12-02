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
  const proyecto = '20000000-0000-4000-8000-000000000001';
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid stable language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function public.empresa_escritura(uuid, text) returns boolean stable language sql as
        $$ select $1 = '${owner}' and auth.uid() = '${editor}' $$;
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
      alter table public.cm_proyectos enable row level security;
      create policy visible on public.cm_proyectos for select to authenticated using (true);
      insert into public.cm_proyectos(id, user_id, codigo, nombre)
        values ('${proyecto}', '${owner}', 'CM-1', 'Obra');
      insert into public.cm_config(user_id, config)
        values ('${owner}', '{"pais":"CO","salario_base":999}'),
               ('${editor}', '{"pais":"PE","salario_base":111}');
    `);
    await db.exec(
      await readFile(new URL('../migrations/20261202000001_cm_project_country_economy.sql', import.meta.url), 'utf8'),
    );
    const as = (id) =>
      db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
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

    const version = (await db.query('select updated_at from public.cm_proyectos where id=$1', [proyecto])).rows[0].updated_at;
    const economia = { pais: 'PE', salario_base: 1230, moneda: 'PEN', iva_pct: 18 };
    await db.query('select public.cm_save_economia_proyecto($1,$2,$3)', [proyecto, JSON.stringify(economia), version.toISOString()]);
    await assert.rejects(
      db.query('select public.cm_save_economia_proyecto($1,$2,$3)', [proyecto, '{}', '2000-01-01T00:00:00Z']),
      /conflicto_concurrencia/,
    );
    await as(editor);
    await db.query('select public.cm_save_economia_proyecto($1,$2,null)', [proyecto, '{"salario_base":555}']);

    const datos = (await db.query('select public.cm_get_data($1) as data', [proyecto])).rows[0].data;
    assert.equal(datos.config.config.salario_base, 555); // del proyecto, no de la cuenta del editor
    assert.equal(datos.proyectos[0].pais_codigo, 'PE');
  } finally {
    await db.close();
  }
});
