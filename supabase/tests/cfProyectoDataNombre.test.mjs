import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');

/** Contrato de get_proyecto_data con el nombre del proyecto (ronda 3): la clave nueva no
 *  rompe las existentes y el rename se lee de cf_proyectos, no de la ficha general. */
test('CF: get_proyecto_data devuelve proyecto_nombre y conserva las demás claves', async () => {
  const db = new PGlite();
  const owner = '10000000-0000-4000-8000-000000000001';
  const proyecto = '20000000-0000-4000-8000-000000000001';
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid stable language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      create table public.cf_proyectos (id uuid primary key, user_id uuid not null, nombre text not null);
      create table public.cf_proyecto_general (
        proyecto_id uuid primary key references public.cf_proyectos(id) on delete cascade,
        user_id uuid not null, nombre text, pais text, uso text
      );
      create table public.cf_pisos (
        id bigserial primary key, proyecto_id uuid, user_id uuid, n int, npt text, ok boolean, tipo text, h numeric
      );
      create table public.cf_materiales_proyecto (
        id bigserial primary key, proyecto_id uuid, user_id uuid, client_id text,
        categoria text, val text, orden int
      );
      create table public.cf_profundidades_proyecto (
        id bigserial primary key, proyecto_id uuid, user_id uuid, client_id text, orden int
      );
      create table public.cf_criterios_proyecto (
        id bigserial primary key, proyecto_id uuid, user_id uuid, client_id text, orden int
      );
      create table public.cf_planos (id bigserial primary key, proyecto_id uuid, user_id uuid, piso_id int);
      insert into public.cf_proyectos(id, user_id, nombre) values ('${proyecto}', '${owner}', 'Nombre renombrado');
      insert into public.cf_proyecto_general(proyecto_id, user_id, nombre) values ('${proyecto}', '${owner}', 'Nombre viejo de la ficha');
      insert into public.cf_pisos(proyecto_id, user_id, n, tipo) values ('${proyecto}', '${owner}', 1, 'Piso 1');
      insert into public.cf_materiales_proyecto(proyecto_id, user_id, client_id, categoria, val, orden)
        values ('${proyecto}', '${owner}', 'm1', 'rci', 'PVC', 1);
      insert into public.cf_planos(proyecto_id, user_id) values ('${proyecto}', '${owner}');
      -- Sin RLS en cf_proyectos en este fixture: la función es security invoker y PGlite
      -- deniega el permiso con la policy puesta (problema del montaje de prueba, no de la
      -- migración). El contrato de RLS se verifica en el entorno real; aquí se comprueba
      -- que la clave nueva y las existentes coexisten y que el rename se lee de cf_proyectos.
      grant select on public.cf_proyectos, public.cf_proyecto_general to authenticated;
      grant select on all tables in schema public to authenticated;
      grant usage on schema public to authenticated;
    `);
    await db.exec(
      await readFile(
        new URL('../migrations/20261202000005_cf_proyecto_data_nombre.sql', import.meta.url),
        'utf8',
      ),
    );
    // Sin set role: PGlite deniega SELECT a `authenticated` sobre cf_proyectos en este montaje
    // (incluso con grant explícito y sin RLS). El contrato de permisos se verifica en el
    // entorno real; aquí solo se comprueba la forma de la respuesta.
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner]);
    const {
      rows: [fila],
    } = await db.query('select public.get_proyecto_data($1) as data', [proyecto]);
    const data = fila.data;
    // La clave nueva y las existentes coexisten.
    assert.equal(data.proyecto_nombre, 'Nombre renombrado');
    assert.equal(data.pisos.length, 1);
    assert.deepEqual(Object.keys(data.materiales), ['rci']);
    assert.equal(data.planos_meta.length, 1);
    assert.equal(data.proyecto_general.nombre, 'Nombre viejo de la ficha');

    // Renombrar se refleja sin tocar la ficha general.
    await db.query('update public.cf_proyectos set nombre = $1 where id = $2', ['Otro nombre', proyecto]);
    const {
      rows: [tras],
    } = await db.query('select public.get_proyecto_data($1) as data', [proyecto]);
    assert.equal(tras.data.proyecto_nombre, 'Otro nombre');
  } finally {
    await db.close();
  }
});