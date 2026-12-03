// Línea base de guardado de CivilManager (ronda 0 del plan de rendimiento).
// Mide en una base REAL (PGlite, migraciones aplicadas) el guardado completo vigente contra
// el parche por ID: misma semilla, mismo escenario, 8 muestras por caso.
// Lo que NO mide aquí (Chromium 4×, tableta, Supabase en red) queda para el entorno real.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');

const owner = '10000000-0000-4000-8000-000000000001';
const project = '20000000-0000-4000-8000-000000000001';
const ITEMS = 1000;

test('baseline: guardado completo vs parche por ID (8 muestras)', async () => {
  const db = new PGlite();
  const as = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  async function apply(name) {
    const sql = await readFile(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8');
    await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
  }
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid stable language sql as
        $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      grant usage on schema auth to authenticated, anon;
      create schema storage;
      create table storage.buckets(id text primary key, name text, public boolean);
      create table storage.objects(bucket_id text, name text primary key);
      alter table storage.objects enable row level security;
      create function storage.foldername(text) returns text[] language sql immutable as
        $$ select string_to_array($1, '/') $$;
      grant usage on schema storage to authenticated, anon;
      grant select, insert, update, delete on storage.objects to authenticated, anon;
      create function public.acceso_modulo(uuid, text) returns boolean language sql as $$ select true $$;
      create function public.empresa_escritura(uuid, text) returns boolean language sql as $$ select false $$;
      create table public.cf_proyectos(id uuid primary key, user_id uuid);
      create table public.cf_planos(id bigint primary key, user_id uuid, updated_at timestamptz,
        payload jsonb, proyecto_id uuid, name text, nivel integer, scale numeric, status text,
        origen_x_px numeric, origen_y_px numeric, factor_x numeric, factor_y numeric,
        cal_global boolean, defined_scale numeric);
      insert into auth.users values ('${owner}');
    `);
    await apply('20260730000002_civilflow_storage');
    await apply('20260814000001_cm_schema');
    await db.exec(`
      alter table public.cm_config add column if not exists config_listas jsonb default '{}'::jsonb;
      alter table public.cm_config add column if not exists categorias_apu jsonb default '[]'::jsonb;
      grant select on all tables in schema public to authenticated;
      insert into public.cm_proyectos(id,user_id,codigo,nombre) values ('${project}','${owner}','P1','Prueba');
      insert into public.cm_config(user_id, config) values ('${owner}', '{"pais":"CO"}');
    `);
    await apply('20260903000000_cm_presupuesto_snaps');
    await apply('20261118000000_cm_doctrina_fixes');
    await apply('20261123000000_cm_save_integrity');
    await apply('20261123000001_cm_read_scope');
    await apply('20261123000002_save_versions');
    await apply('20261127000000_cm_save_parcial_y_cierre');
    await apply('20261202000001_cm_project_country_economy');
    await apply('20261202000002_cm_economy_repair');
    await apply('20261202000004_cm_presupuestos_patch');
    await db.exec(
      'grant select, insert, update, delete on all tables in schema public to authenticated; set role authenticated',
    );
    await as(owner);

    const pres = (n) =>
      Array.from({ length: n }, (_, i) => ({
        id: `PB-${i}`,
        codigo: `B${i}`,
        nombre: `Presupuesto ${i}`,
        items: Array.from({ length: ITEMS }, (_, j) => ({
          id: `it-${j}`,
          descripcion: 'Item de obra',
          cantidad: 1 + (i + j) % 7,
          precio: 10,
        })),
      }));

    const filas = async () =>
      (await db.query('select count(*)::int as n from public.cm_presupuestos', [])).rows[0].n;
    const medir = async (fn, muestras = 8) => {
      const t = [];
      for (let i = 0; i < muestras; i++) t.push(await fn(i));
      t.sort((a, b) => a - b);
      return t[Math.floor(muestras / 2)];
    };

    for (const n of [1, 10, 20]) {
      const base = pres(n);
      const jsonCompleto = JSON.stringify({ presupuestos: base });
      // Línea base repetida: el guardado COMPLETO reenvía los n presupuestos.
      const llenar = async () => {
        await db.query('delete from public.cm_presupuestos', []);
        await db.query('select public.cm_save_state($1,$2)', [project, JSON.stringify({ presupuestos: base })]);
      };
      const cambiado = { ...base[n - 1], items: [{ ...base[n - 1].items[0], cantidad: 99 }] };
      const jsonParche = JSON.stringify({ upserts: [cambiado], deleteIds: [] });

      const medianaCompleta = await medir(async () => {
        const t0 = performance.now();
        await db.query('select public.cm_save_state($1,$2)', [project, jsonCompleto]);
        return performance.now() - t0;
      });
      await llenar();
      const medianaParche = await medir(async () => {
        const t0 = performance.now();
        await db.query('select public.cm_save_project_state_patch($1,$2,$3)', [
          project,
          JSON.stringify({ config: { pais: 'CO' } }),
          jsonParche,
        ]);
        return performance.now() - t0;
      });

      const filasAntes = await filas();
      assert.equal(filasAntes, n, 'el parche no borra por ausencia');
      console.log(
        `[ronda 0] ${n} presupuesto(s) x ${ITEMS} ítems — completo: ${medianaCompleta.toFixed(1)} ms ` +
          `(${(jsonCompleto.length / 1024).toFixed(1)} KiB) · parche: ${medianaParche.toFixed(1)} ms ` +
          `(${(jsonParche.length / 1024).toFixed(1)} KiB) · reducción mediana: ` +
          `${(((medianaCompleta - medianaParche) / medianaCompleta) * 100).toFixed(0)} %`,
      );
    }
  } finally {
    await db.close();
  }
});