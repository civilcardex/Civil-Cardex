import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');

/** Contrato del guardado incremental de presupuestos (plan de rendimiento 2026-12-02, ronda 1).
 *  Misma base que saveContracts.mjs: migraciones REALES, no tablas simplificadas.
 *  H-04 (remediación 2026-12-03): el borrado del parche es IDEMPOTENTE — un reintento cuyo
 *  deleteIds ya se aplicó (confirmación perdida) sale OK entero; un ID de otro proyecto o de
 *  otro dueño sigue rechazando con rollback completo, y la matriz de permisos no cambia. */
test('CM: parche de presupuestos por ID escribe solo lo enviado y revierte entero', async () => {
  const db = new PGlite();
  const owner = '10000000-0000-4000-8000-000000000001';
  const editor = '10000000-0000-4000-8000-000000000002';
  const stranger = '10000000-0000-4000-8000-000000000003';
  const lector = '10000000-0000-4000-8000-000000000004';
  const project = '20000000-0000-4000-8000-000000000001';
  const otherProject = '20000000-0000-4000-8000-000000000002';

  async function apply(name) {
    const sql = await readFile(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8');
    try {
      await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  }
  const as = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  const presupuestos = () =>
    db.query(
      'select id, items, parent_id from public.cm_presupuestos where proyecto_id=$1 order by codigo',
      [project],
    );
  const patch = (upserts, deleteIds = []) =>
    db.query('select public.cm_save_project_state_patch($1,$2,$3)', [
      project,
      JSON.stringify({ config: { pais: 'CO' } }),
      JSON.stringify({ upserts, deleteIds }),
    ]);
  const fila = (codigo, items) => ({
    id: `P-${codigo}`,
    codigo,
    nombre: codigo,
    items: items ?? [{ id: 'it-1', cantidad: 1 }],
  });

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
      create function public.empresa_escritura(uuid, text) returns boolean language sql as
        $$ select $1 = '${owner}' and auth.uid() = '${editor}' $$;
      create function public.empresa_lectura(uuid, text) returns boolean language sql as
        $$ select $1 = '${owner}' and auth.uid() in ('${lector}', '${editor}') $$;
      create table public.cf_proyectos(id uuid primary key, user_id uuid);
      create table public.cf_planos(
        id bigint primary key, user_id uuid, updated_at timestamptz, payload jsonb,
        proyecto_id uuid, name text, nivel integer, scale numeric, status text,
        origen_x_px numeric, origen_y_px numeric, factor_x numeric, factor_y numeric,
        cal_global boolean, defined_scale numeric
      );
      create function public.save_plano_data_impl(bigint, jsonb) returns void language sql as
        $$ update public.cf_planos set payload = $2 where id = $1 $$;
      insert into auth.users values ('${owner}'), ('${lector}'), ('${stranger}'), ('${editor}');
    `);
    await apply('20260730000002_civilflow_storage');
    const company = await readFile(
      new URL('../migrations/20261005000000_empresa_escritura.sql', import.meta.url),
      'utf8',
    );
    await db.exec(company.match(/create or replace function public\.uuid_seguro[\s\S]*?(?=-- ═══ VERIFICACIÓN)/)[0]);
    await apply('20260814000001_cm_schema');
    await db.exec(`
      alter table public.cm_config add column if not exists config_listas jsonb default '{}'::jsonb;
      alter table public.cm_config add column if not exists categorias_apu jsonb default '[]'::jsonb;
      grant select on all tables in schema public to authenticated;
      grant insert on public.cm_config to authenticated;
      grant update on public.cm_proyectos to authenticated;
      insert into public.cm_proyectos(id,user_id,codigo,nombre) values
        ('${project}','${owner}','P1','Prueba'), ('${otherProject}','${stranger}','P2','Otro');
      insert into public.cf_proyectos values ('${project}','${owner}');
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
    // H-04: parche idempotente — redefine cm_save_project_state_patch y la versión de esquema.
    // (00003/00005 quedan fuera del arnés: RPCs de lectura cf cuyas tablas este contrato no crea.)
    await apply('20261202000007_cm_patch_idempotente');
    assert.equal(
      (await db.query('select public.cm_presupuestos_patch_disponible() as ok')).rows[0].ok,
      true,
    );
    assert.match(
      String((await db.query('select public.deployment_schema_version() as v')).rows[0].v),
      /20261202000007/,
    );

    await db.exec('grant select, insert, update, delete on all tables in schema public to authenticated; set role authenticated');
    await as(owner);
    assert.equal((await presupuestos()).rows.length, 0);

    // El guardado COMPLETO sigue delegando a la misma normalización: escribe y borra por ausencia.
    const tres = [fila('C0'), fila('C1'), fila('C2')];
    await db.query('select public.cm_save_state($1,$2)', [
      project,
      JSON.stringify({ presupuestos: tres }),
    ]);
    assert.equal((await presupuestos()).rows.length, 3);
    await db.query('select public.cm_save_state($1,$2)', [
      project,
      JSON.stringify({ presupuestos: [tres[0]] }),
    ]);
    assert.equal((await presupuestos()).rows.length, 1);
    await db.query('select public.cm_save_state($1,$2)', [
      project,
      JSON.stringify({ presupuestos: [] }),
    ]);
    assert.equal((await presupuestos()).rows.length, 0);

    // 20 presupuestos, una sola celda cambiada: solo ese viaja en upserts.
    const veinte = Array.from({ length: 20 }, (_, i) => fila(`B${String(i).padStart(2, '0')}`));
    await patch(veinte);
    assert.equal((await presupuestos()).rows.length, 20);

    const cambiado = { ...veinte[7], items: [{ id: 'it-1', cantidad: 99 }] };
    await patch([cambiado]);
    const filas = (await presupuestos()).rows;
    assert.equal(filas.length, 20, 'el parche no borra por ausencia');
    assert.deepEqual(filas.find((f) => f.id === 'P-B07').items, [{ id: 'it-1', cantidad: 99 }]);
    assert.deepEqual(filas.find((f) => f.id === 'P-B00').items, [{ id: 'it-1', cantidad: 1 }]);

    // Borrado explícito: solo el ID listado, el resto queda.
    await patch([], ['P-B07']);
    const trasBorrar = (await presupuestos()).rows;
    assert.equal(trasBorrar.length, 19);
    assert.equal(trasBorrar.some((f) => f.id === 'P-B07'), false);

    // Conflicto alta+borrado: se rechaza y no se escribe nada.
    await assert.rejects(patch([fila('NUEVO')], ['P-NUEVO']), /conflicto_patch_presupuestos/);
    assert.equal((await presupuestos()).rows.length, 19);

    // ID duplicado en upserts: ambiguo, se rechaza.
    await assert.rejects(patch([fila('DUP'), fila('DUP')]), /presupuesto_duplicado/);

    // ID de otro proyecto en deleteIds: rollback y sin borrar nada aquí.
    await db.exec('reset role');
    await db.query(
      'insert into public.cm_presupuestos(id,user_id,proyecto_id,codigo) values ($1,$2,$3,$4)',
      ['P-AJENO', stranger, otherProject, 'AJENO'],
    );
    await db.exec('set role authenticated');
    await assert.rejects(patch([], ['P-AJENO']), /referencia_fuera_de_proyecto/);
    await db.exec('reset role');
    assert.equal((await presupuestos()).rows.length, 19);
    assert.equal(
      (await db.query('select count(*)::int as n from public.cm_presupuestos where id=$1', ['P-AJENO'])).rows[0].n,
      1,
    );
    await db.exec('set role authenticated');

    // ═══ H-04 caso 2 (rollback completo ante ID ajeno): el upsert que viaja en el MISMO
    // parche tampoco queda — el raise corta dentro de la misma transacción y no hay rastro.
    await assert.rejects(patch([fila('AJENO-UP')], ['P-AJENO']), /referencia_fuera_de_proyecto/);
    assert.equal((await presupuestos()).rows.length, 19);
    assert.equal(
      (await db.query('select count(*)::int as n from public.cm_presupuestos where id=$1', ['P-AJENO-UP'])).rows[0].n,
      0,
    );

    // ═══ H-04 caso 1 (reintento con confirmación perdida): el parche original borró P-B05 y
    // creó R1, pero la respuesta nunca llegó. El cliente reintenta el MISMO deleteIds con un
    // upsert adicional (R2, la edición hecha al reabrir). Antes: v_rows cortaba corto y
    // revertía TODO; ahora el borrado ya aplicado se acepta en silencio y el reintento entero
    // sale OK.
    const u1 = fila('R1', [{ id: 'it-1', cantidad: 5 }]);
    await patch([u1], ['P-B05']);
    const trasIntento = (await presupuestos()).rows;
    assert.equal(trasIntento.length, 19, 'borró P-B05 y creó R1 (19 - 1 + 1)');
    assert.equal(trasIntento.some((f) => f.id === 'P-B05'), false);
    assert.deepEqual(trasIntento.find((f) => f.id === 'P-R1').items, [{ id: 'it-1', cantidad: 5 }]);

    const u2 = fila('R2', [{ id: 'it-1', cantidad: 7 }]);
    await patch([u1, u2], ['P-B05']);
    const trasReintento = (await presupuestos()).rows;
    assert.equal(trasReintento.length, 20, 'el reintento añade R2 sin revertir nada');
    assert.equal(trasReintento.some((f) => f.id === 'P-B05'), false, 'P-B05 sigue ausente');
    assert.deepEqual(trasReintento.find((f) => f.id === 'P-R2').items, [{ id: 'it-1', cantidad: 7 }]);
    assert.deepEqual(trasReintento.find((f) => f.id === 'P-R1').items, [{ id: 'it-1', cantidad: 5 }]);
    assert.deepEqual(
      trasReintento.find((f) => f.id === 'P-B00').items,
      [{ id: 'it-1', cantidad: 1 }],
      'el resto del estado queda intacto',
    );

    // ═══ H-04 caso 3 (matriz de permisos intacta con la migración idempotente): el dueño
    // parchea en todo el bloque anterior y el colaborador con asiento de escritura también
    // (empresa_escritura); la fila se sella con el user_id del dueño. La verificación se hace
    // sin rol: las policies SELECT de este arnés solo dejan leer al dueño y aquí no se
    // aplica la familia de policies de empresa.
    await as(editor);
    await patch([fila('COLAB')]);
    await db.exec('reset role');
    const trasColaborador = (await presupuestos()).rows;
    assert.equal(trasColaborador.length, 21);
    assert.ok(
      trasColaborador.some((f) => f.id === 'P-COLAB'),
      'el parche del colaborador creó P-COLAB',
    );
    assert.equal(
      (await db.query('select user_id from public.cm_presupuestos where id=$1', ['P-COLAB'])).rows[0].user_id,
      owner,
      'el parche del colaborador sella el user_id del dueño',
    );
    await db.exec('set role authenticated');
    await as(owner);

    // ═══ cm_patch_state: parche genérico por REGISTRO de las 8 colecciones ══════════════
    await db.exec('reset role');
    await apply('20261222000002_cm_patch_generico');
    assert.match(
      String((await db.query('select public.deployment_schema_version() as v')).rows[0].v),
      /20261222000002/,
    );
    assert.equal(
      (await db.query('select public.cm_patch_state_disponible() as ok')).rows[0].ok,
      true,
    );
    await db.exec('set role authenticated');
    await as(owner);
    const patchEstado = (pState, pPatch) =>
      db.query('select public.cm_patch_state($1,$2,$3)', [
        project,
        JSON.stringify(pState),
        JSON.stringify(pPatch),
      ]);
    const insumos = async () =>
      (
        await db.query(
          'select id, costo_unitario from public.cm_insumos where proyecto_id=$1 order by id',
          [project],
        )
      ).rows.map((r) => [r.id, Number(r.costo_unitario)]);
    const insumoFila = (id, costo) => ({
      id,
      codigo: `IN-${id}`,
      nombre: `Insumo ${id}`,
      unidad: 'KG',
      costo_unitario: costo,
    });

    await db.query('select public.cm_save_state($1,$2)', [
      project,
      JSON.stringify({ insumos: [insumoFila('I1', 10), insumoFila('I2', 20)] }),
    ]);
    // DOS editores con listas viejas: A cambia I1 y B cambia I2. Con listas completas, el
    // segundo borraba el trabajo del primero; con parche por registro sobreviven AMBOS.
    await patchEstado({}, { insumos: { upserts: [insumoFila('I1', 11)], deleteIds: [] } });
    await patchEstado({}, { insumos: { upserts: [insumoFila('I2', 22)], deleteIds: [] } });
    assert.deepEqual(await insumos(), [
      ['I1', 11],
      ['I2', 22],
    ]);
    // Un alta ajena (no está en la base de ninguno) tampoco se pierde.
    await patchEstado({}, { insumos: { upserts: [insumoFila('I3', 30)], deleteIds: [] } });
    await patchEstado({}, { insumos: { upserts: [insumoFila('I1', 12)], deleteIds: [] } });
    assert.deepEqual(await insumos(), [
      ['I1', 12],
      ['I2', 22],
      ['I3', 30],
    ]);
    // Borrado explícito por ID y reintento idempotente del mismo borrado.
    await patchEstado({}, { insumos: { upserts: [], deleteIds: ['I2'] } });
    await patchEstado({}, { insumos: { upserts: [], deleteIds: ['I2'] } });
    assert.deepEqual(
      (await insumos()).map(([id]) => id),
      ['I1', 'I3'],
    );
    // Presupuestos también por registro: crear uno nuevo no toca los existentes.
    const antesPresupuestos = (await presupuestos()).rows.length;
    await patchEstado({}, { presupuestos: { upserts: [fila('GEN')], deleteIds: [] } });
    assert.equal((await presupuestos()).rows.length, antesPresupuestos + 1);
    assert.ok((await presupuestos()).rows.some((f) => f.id === 'P-GEN'));

    // Payloads ambiguos: se rechazan enteros.
    await assert.rejects(
      patchEstado({}, { insumos: { upserts: [insumoFila('X', 1)], deleteIds: ['X'] } }),
      /conflicto_patch/,
    );
    await assert.rejects(
      patchEstado({}, { insumos: { upserts: [insumoFila('D', 1), insumoFila('D', 2)], deleteIds: [] } }),
      /upsert_duplicado/,
    );
    await assert.rejects(patchEstado({ insumos: [] }, {}), /coleccion_en_state/);
    await assert.rejects(
      patchEstado({}, { inventado: { upserts: [], deleteIds: [] } }),
      /payload_malformado/,
    );
    await assert.rejects(
      patchEstado({}, { insumos: { upserts: 'x', deleteIds: [] } }),
      /payload_malformado/,
    );
    // Permisos: lector y tercero no parchean.
    await as(lector);
    await assert.rejects(
      patchEstado({}, { insumos: { upserts: [insumoFila('L', 1)], deleteIds: [] } }),
      /no_autorizado/,
    );
    await as(stranger);
    await assert.rejects(
      patchEstado({}, { insumos: { upserts: [insumoFila('S', 1)], deleteIds: [] } }),
      /no_autorizado/,
    );
    await as(owner);

    // Lector y tercero no pueden escribir.
    await as(lector);
    await assert.rejects(patch([fila('X')]), /no_autorizado/);
    await as(stranger);
    await assert.rejects(patch([fila('X')]), /no_autorizado/);
  } finally {
    await db.close();
  }
});
