import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const migration = async (nombre) =>
  readFile(new URL(`../migrations/${nombre}.sql`, import.meta.url), 'utf8');

test('código de país canónico: backfill histórico y paridad cliente/BD', async () => {
  const db = new PGlite();
  const owner = '10000000-0000-4000-8000-000000000001';
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid stable language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function public.acceso_modulo(uuid, text) returns boolean stable language sql as
        $$ select $1 = '${owner}' and $2 = 'flow' $$;
      create function public.empresa_escritura(uuid, text) returns boolean stable language sql as
        $$ select false $$;
      create table public.cf_proyectos (
        id uuid primary key default gen_random_uuid(), user_id uuid not null,
        codigo text unique not null, nombre text not null
      );
      create table public.cf_proyecto_general (
        proyecto_id uuid primary key references public.cf_proyectos(id) on delete cascade,
        user_id uuid not null, nombre text, pais text, uso text, mat_rci text, mat_gas text,
        updated_at timestamptz default now()
      );
      grant usage on schema auth to authenticated, anon;
      create function public.save_proyecto(text, text) returns jsonb language sql as $$ select '{}'::jsonb $$;
    `);
    await db.exec(await migration('20261126000000_cf_project_required_profile'));
    await db.exec(await migration('20261128000000_cf_save_proyecto_cuota'));

    // Proyecto LEGADO con país desconocido: conserva el texto y NO se inventa Colombia.
    await db.exec(`
      set role postgres;
      insert into public.cf_proyectos(user_id, codigo, nombre)
        values ('${owner}', 'LEGADO', 'Proyecto viejo');
      insert into public.cf_proyecto_general(proyecto_id, user_id, nombre, pais, uso)
        select id, '${owner}', 'Proyecto viejo', 'México', 'Comercial'
        from public.cf_proyectos where codigo = 'LEGADO';
      set role authenticated;
    `);

    await db.exec(await migration('20261202000000_pais_codigo_normativo'));
    const legacy = (
      await db.query("select pais, pais_codigo from public.cf_proyecto_general where proyecto_id = (select id from public.cf_proyectos where codigo='LEGADO')")
    ).rows[0];
    assert.deepEqual(legacy, { pais: 'México', pais_codigo: null });

    const norm = async (valor) =>
      (await db.query('select public.pais_codigo_normativo($1) as codigo', [valor])).rows[0].codigo;
    assert.equal(await norm('PE'), 'PE');
    assert.equal(await norm('Perú'), 'PE');
    assert.equal(await norm('PER'), 'PE');
    assert.equal(await norm('México'), null);
    assert.equal(await norm(''), null);
    assert.equal(await norm(null), null);

    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner]);
    const save = (codigo, pais, uso = 'Comercial') =>
      db.query('select public.save_proyecto($1,$2,$3,$4) as proyecto', [
        codigo,
        'Prueba',
        pais,
        uso,
      ]);
    for (const [entrada, esperado] of [
      ['PE', 'Perú'],
      ['Colombia', 'Colombia'],
      ['PER', 'Perú'],
    ]) {
      const r = (await save('P-' + entrada, entrada)).rows[0].proyecto;
      const fila = (
        await db.query('select pais, pais_codigo from public.cf_proyecto_general where proyecto_id=$1', [r.id])
      ).rows[0];
      assert.equal(fila.pais, esperado);
      assert.equal(fila.pais_codigo, (await norm(entrada)));
    }
    await assert.rejects(save('INVALIDO', 'No existe'), /pais_invalido/);
    await assert.rejects(save('VACIO', ''), /pais_invalido/);
  } finally {
    await db.close();
  }
});
