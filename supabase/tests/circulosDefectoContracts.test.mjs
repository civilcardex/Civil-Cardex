// Contrato de 20261209000000_circulos_apagados_defecto: el nuevo default (ocultos)
// rige para filas NUEVAS y payloads sin la clave (coalesce → true), pero las filas
// históricas conservan su valor: un false puede ser la elección explícita del
// usuario que volvió a mostrar los círculos, indistinguible del default viejo.
// Replay real en PGlite con esqueleto mínimo (tabla + stub del _impl con el ancla).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const db = new PGlite();
const aplicar = async (filename) =>
  db.exec(await readFile(new URL(`../migrations/${filename}`, import.meta.url), 'utf8'));

test('20261209000000: histórico visible sigue visible, oculto sigue oculto y la fila nueva nace oculta', async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create table public.cf_planos_ramales(
      id bigint primary key,
      circulos_ocultos boolean not null default false
    );
    insert into public.cf_planos_ramales(id, circulos_ocultos) values (1, false), (2, true);
    create function public.save_plano_data_impl(p_plano_id bigint, p_data jsonb)
      returns void language plpgsql security definer set search_path = public as $body$
    begin
      -- coalesce(r.circulos_ocultos, false)
      perform 1;
    end $body$;
  `);

  await aplicar('20261209000000_circulos_apagados_defecto.sql');
  // Idempotente: reaplicar no debe fallar ni tocar datos.
  await aplicar('20261209000000_circulos_apagados_defecto.sql');

  const filas = (await db.query('select id, circulos_ocultos from public.cf_planos_ramales order by id')).rows;
  assert.equal(filas.length, 2);
  assert.equal(String(filas[0].id), '1');
  assert.equal(filas[0].circulos_ocultos, false, 'el false histórico (explícito o default viejo) se conserva');
  assert.equal(String(filas[1].id), '2');
  assert.equal(filas[1].circulos_ocultos, true);

  // Fila nueva sin valor: nace oculta (default true de la migración).
  const nueva = (
    await db.query('insert into public.cf_planos_ramales(id) values (3) returning circulos_ocultos')
  ).rows[0];
  assert.equal(nueva.circulos_ocultos, true);

  // El cuerpo vivo quedó con el coalesce en true (payload sin la clave → oculto).
  const prosrc = (
    await db.query(
      `select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'save_plano_data_impl'`,
    )
  ).rows[0].prosrc;
  assert.ok(prosrc.includes('coalesce(r.circulos_ocultos, true)'));
  assert.ok(!prosrc.includes('coalesce(r.circulos_ocultos, false)'));

  const version = (await db.query('select public.deployment_schema_version() as v')).rows[0].v;
  assert.equal(String(version), '20261209000000');
});
