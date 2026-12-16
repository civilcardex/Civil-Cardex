// Verificaciones de saveContracts por familia, en el orden exacto del script
// monolítico y sobre la MISMA conexión que entrega prepareSaveTestDatabase.
// Cada familia lee el token vigente de la BD (version()/versionPlano()), salvo
// plan3, que la familia de Flow devuelve a la de roles: la cadena de tokens
// entre guardados no cambia. Ningún error se traga: cualquier aserción
// rechazada sube a la entrada, cuyo `finally` cierra la conexión.
import assert from 'node:assert/strict';

async function checkOwnerSaves({ db, owner, project, as, version, save, read, rename }) {
  await db.exec('set role authenticated');
  await as(owner);
  assert.equal((await rename()).rows.length, 1);
  const start = await version();
  const first = await save(
    {
      proveedores: [{ id: 'prov', nombre: 'Conservar', tipo: ['material'] }],
      insumos: [{ id: 'ins', proveedor_id: 'prov', costo_unitario: 1250 }],
    },
    start,
  );
  const second = await save({ proveedores: [{ id: 'prov' }], insumos: [{ id: 'ins' }] }, first);
  assert.notEqual(second, first);
  let snapshot = await read(project);
  assert.equal(snapshot.proveedores[0].nombre, 'Conservar');
  assert.deepEqual(snapshot.proveedores[0].tipo, ['material']);
  assert.equal(snapshot.insumos[0].proveedor_id, 'prov');
  assert.equal(snapshot.insumos[0].costo_unitario, 1250);
  await assert.rejects(save({}, first), /conflicto_concurrencia/);
  const third = await save(
    {
      proveedores: [{ id: 'prov' }],
      insumos: [{ id: 'ins', proveedor_id: null }],
    },
    second,
  );
  assert.equal((await read(project)).insumos[0].proveedor_id, null);
  // Cambiar nombres y referenciar un registro de otro proyecto aborta toda la transacción.
  await assert.rejects(
    save(
      {
        proveedores: [{ id: 'prov', nombre: 'No persistir' }],
        insumos: [{ id: 'ins', proveedor_id: 'otro' }],
      },
      third,
    ),
    /referencia_fuera_de_proyecto/,
  );
  snapshot = await read(project);
  assert.equal(snapshot.proveedores[0].nombre, 'Conservar');
  assert.equal(snapshot.insumos[0].proveedor_id, null);
  assert.equal(await version(), third);

  /* SAVE PARCIAL (2026-11-27): colección AUSENTE conserva sus filas — una pestaña vieja deja
   * de reponer lo que nunca editó; la colección enviada manda (LWW sobre lo enviado). */
  const tokenParcial = (
    await db.query('select public.cm_save_state_versioned($1, $2, $3) as token', [
      project,
      JSON.stringify({ insumos: [{ id: 'ins', proveedor_id: null, costo_unitario: 2222 }] }),
      third,
    ])
  ).rows[0].token;
  snapshot = await read(project);
  assert.equal(snapshot.proveedores[0].nombre, 'Conservar');
  assert.equal(snapshot.proveedores[0].tipo[0], 'material');
  assert.equal(snapshot.insumos[0].costo_unitario, 2222);
  assert.equal(await version(), tokenParcial);

  /* Preferencias de cuenta: solo se escriben si el payload las trae. */
  await db.query('insert into public.cm_config(user_id, config) values ($1, $2)', [
    owner,
    JSON.stringify({ pais: 'CO' }),
  ]);
  const tokenParcial2 = (
    await db.query('select public.cm_save_state_versioned($1, $2, $3) as token', [
      project,
      JSON.stringify({ insumos: [{ id: 'ins', costo_unitario: 3333 }] }),
      tokenParcial,
    ])
  ).rows[0].token;
  const cfg = (await db.query('select config from public.cm_config where user_id = $1', [owner]))
    .rows[0].config;
  assert.equal(cfg.pais, 'CO');
  // H-13: configuraciones DISJUNTAS de la misma cuenta sobreviven (merge por clave en
  // cm_config) — guardar config y config_listas por separado conserva ambas ediciones.
  const tCfg = (
    await db.query('select public.cm_save_state_versioned($1, $2, $3) as token', [
      project,
      JSON.stringify({ config: { pais: 'CO' } }),
      tokenParcial2,
    ])
  ).rows[0].token;
  const tCfg2 = (
    await db.query('select public.cm_save_state_versioned($1, $2, $3) as token', [
      project,
      JSON.stringify({ config_listas: { bandera: true } }),
      tCfg,
    ])
  ).rows[0].token;
  const cfg2 = (
    await db.query('select config, config_listas from public.cm_config where user_id = $1', [owner])
  ).rows[0];
  assert.equal(cfg2.config.pais, 'CO');
  assert.equal(cfg2.config_listas.bandera, true);
}

async function checkFlowPlanD07AndLegacyClient({
  db,
  owner,
  project,
  state,
  as,
  version,
  versionPlano,
  saveCrudo,
  read,
  savePlan,
}) {
  const plan1 = await savePlan(await versionPlano());
  await db.query('select public.save_planos_meta($1, $2)', [
    project,
    JSON.stringify([{ id: 1, name: 'Piso 1', scale: 66.6667, origen_x_px: 12 }]),
  ]);
  const {
    rows: [metaGuardada],
  } = await db.query('select name, scale from public.cf_planos where id = 1');
  assert.equal(metaGuardada.name, 'Piso 1');
  assert.equal(Number(metaGuardada.scale), 66.6667);
  // El guardado de calibración cambió el meta, pero no invalida la versión de los trazos.
  const plan2 = await savePlan(plan1);
  assert.notEqual(plan1, plan2);
  await assert.rejects(savePlan(plan1), /conflicto_concurrencia/);
  // ── D-07: OMITIDA vs VACÍA y escrituras concurrentes ──
  // Partida limpia: presupuesto cerrado con 1 insumo; el proveedor existe en la base.
  /* H-01: el token base sale de version() — la representación TEXTUAL exacta de
   *  PostgreSQL (via to_jsonb #>> '{}'), que conserva microsegundos. Un .toISOString()
   *  corta a milisegundos y, si el trigger avanzó el reloj por debajo del milisegundo,
   *  el guardado choca con un conflicto FALSO. Ej: version() = '2026-…12:00:00.000001+00'. */
  const cierre = await saveCrudo(
    {
      proveedores: [{ id: 'prov', nombre: 'Base' }],
      insumos: [{ id: 'ins', costo_unitario: 100 }],
      presupuestos: [
        {
          id: 'pc',
          codigo: 'C-1',
          nombre: 'Cerrado',
          estado: 'cerrado',
          items: [],
          insumos_snap: [{ id: 'ins', costo_unitario: 100 }],
        },
      ],
    },
    await version(),
  );
  // OMITIDA: guardar solo config NO borra el insumo existente. Cada save usa el token que
  // devolvió el anterior (la versión avanza en cada confirmación serializada).
  let tok = await saveCrudo({ config: { pais: 'CO' } }, cierre);
  let snap = await read(project);
  assert.equal(snap.insumos.length, 1, 'omitida preserva la colección');
  // VACÍA: enviar [] SÍ borra (borrar todo es una edición legítima).
  tok = await saveCrudo({ config: { pais: 'CO' }, insumos: [] }, tok);
  snap = await read(project);
  assert.equal(snap.insumos.length, 0, 'vacía borra la colección');
  // H-03: el snapshot del cierre se verifica LEYENDO el presupuesto, sin reenviarlo.
  snap = await read(project);
  const cerrado = snap.presupuestos.find((p) => p.id === 'pc');
  assert.equal(cerrado.estado, 'cerrado');
  assert.deepEqual(cerrado.insumos_snap, [{ id: 'ins', costo_unitario: 100 }]);
  // Actualizar el catálogo a 999 con un payload que OMITE presupuestos: si el guarda
  // parcial repusiera snaps desde la base o el payload, el costo histórico se rompería.
  tok = await saveCrudo(
    {
      config: { pais: 'CO' },
      insumos: [{ id: 'ins2', costo_unitario: 999 }],
    },
    tok,
  );
  snap = await read(project);
  const cerradoDespues = snap.presupuestos.find((p) => p.id === 'pc');
  assert.equal(cerradoDespues.estado, 'cerrado', 'el cierre sobrevive al save parcial');
  assert.deepEqual(
    cerradoDespues.insumos_snap,
    [{ id: 'ins', costo_unitario: 100 }],
    'el snapshot histórico conserva el costo 100',
  );
  assert.equal(snap.insumos[0]?.costo_unitario, 999, 'el catálogo refleja 999');
  // H-04 · VERSIÓN OBSOLETA EN UNA SESIÓN: dos guardados comparten la misma instancia de
  // PGlite y la misma base — exactamente uno confirma y el otro (que reutilizó la versión
  // inicial ya consumida) rechaza con conflicto_concurrencia. NO es contención real entre
  // sesiones: PGlite es de una sola conexión. La prueba de contención con dos conexiones
  // (A mantiene transacción abierta, B espera el bloqueo y rechaza al confirmar A) queda
  // PENDIENTE de un PostgreSQL desechable multi-conexión con datos ficticios.
  const baseCon = tok;
  const resultados = await Promise.allSettled([
    db.query('select public.cm_save_state_versioned($1,$2,$3) as token', [
      project,
      JSON.stringify({ ...state, config: { pais: 'CO', salario_base: 1 } }),
      baseCon,
    ]),
    db.query('select public.cm_save_state_versioned($1,$2,$3) as token', [
      project,
      JSON.stringify({ ...state, config: { pais: 'CO', salario_base: 2 } }),
      baseCon,
    ]),
  ]);
  const confirmadas = resultados.filter((r) => r.status === 'fulfilled' && r.value.rows[0]?.token);
  const chocadas = resultados.filter(
    (r) =>
      r.status === 'rejected' &&
      /conflicto_concurrencia/.test(String(r.reason?.message ?? r.reason)),
  );
  assert.equal(confirmadas.length, 1, 'exactamente una confirmó');
  assert.equal(chocadas.length, 1, 'exactamente una chocó');
  const vigente = confirmadas[0].value.rows[0].token;
  // H-02 · Rollback tras fallo intermedio (referencia fuera de proyecto): el estado y el
  // token se LEEN ANTES del intento — comparar dos lecturas posteriores no demostraría
  // nada (ambas verían el mismo estado ya revertido).
  const antesRollback = JSON.stringify(await read(project));
  await assert.rejects(
    saveCrudo(
      {
        config: { pais: 'CO' },
        proveedores: [{ id: 'prov', nombre: 'Rollback' }],
        insumos: [{ id: 'insMal', proveedor_id: 'otro', costo_unitario: 1 }],
      },
      vigente,
    ),
    /referencia_fuera_de_proyecto/,
  );
  // Ni las filas NI la versión del proyecto cambiaron: la transacción completa se revierte.
  assert.equal(JSON.stringify(await read(project)), antesRollback);
  assert.equal(await version(), vigente);
  console.log('D-07: omitida vs vacía, cierre, concurrentes y rollback OK');
  // Cliente ANTERIOR sobre el backend nuevo (H-08, G3): las firmas sin versión siguen
  // funcionando durante la transición. El cliente nuevo retoma el token exacto de la BD.
  await as(owner);
  await db.query('select public.cm_save_state($1, $2)', [
    project,
    JSON.stringify({ ...state, proveedores: [{ id: 'prov', nombre: 'Antiguo' }] }),
  ]);
  const snapAntiguo = await read(project);
  assert.equal(snapAntiguo.proveedores[0].nombre, 'Antiguo');
  await db.query('select public.save_plano_data(1, \'{"v":2}\', null)');
  const planoTs = await versionPlano();
  assert.notEqual(planoTs, plan2, 'el guardado anterior sin token también avanza la versión');
  const plan3 = (
    await db.query('select public.save_plano_data_versioned(1, \'{"v":3}\', $1) as token', [
      planoTs,
    ])
  ).rows[0].token;
  assert.notEqual(plan3, planoTs);
  console.log('Cliente anterior (firmas sin versión) sobre el backend nuevo: OK');
  return plan3;
}

async function checkReaderEditorRoles(
  { project, reader, editor, as, version, save, read, rename, savePlan, pdfs, addPdf },
  plan3,
) {
  // Para las pruebas de roles, relee el token de Manager y conserva plan3 devuelto por Flow.
  const third = await version();
  await as(reader);
  assert.equal((await read(project)).proveedores.length, 1);
  await assert.rejects(save({}, third), /no_autorizado/);
  assert.equal((await rename()).rows.length, 0);
  await assert.rejects(savePlan(plan3), /plano_no_encontrado_o_sin_acceso/);
  assert.equal((await pdfs()).rows.length, 1);
  await assert.rejects(addPdf(), /row-level security/i);
  await as(editor);
  const edited = await save({}, third);
  assert.notEqual(edited, third);
  assert.notEqual(await savePlan(plan3), plan3);
  assert.equal((await rename()).rows.length, 0);
  await addPdf();
  assert.equal((await pdfs()).rows.length, 2);
}

async function checkLwwPlano({ db, owner, project, as }) {
  // ── Caracterización LWW (última escritura gana) del guardado de DIBUJO de Flow ──
  // Decisión de producto: LWW se MANTIENE. Esto DOCUMENTA el contrato vigente en SQL, no lo
  // cambia (sin rechazo de escrituras obsoletas en el cliente ni RPC nuevo). Plano sintético
  // del owner (id 2), reloj adelantado como el plano 1 del fixture: cada guardado de dibujo
  // avanza el token exactamente +1 microsegundo, así que comparar tokens como TEXTO ordena
  // igual que en el tiempo (el texto ISO de timestamptz es de ancho fijo).
  // cf_planos NO tiene INSERT para authenticated (la escritura va SOLO por RPCs security
  // definer): el insert sintético se hace como el rol de sesión, igual que el fixture.
  await db.exec('reset role');
  await db.exec(`insert into public.cf_planos (id,user_id,updated_at,payload,proyecto_id)
    values (2,'${owner}',date_trunc('milliseconds', clock_timestamp()) + interval '1 day 456 microseconds','{}','${project}')`);
  await db.exec('set role authenticated');
  const versionPlano2 = async () =>
    (
      await db.query(
        "select to_jsonb(updated_at) #>> '{}' as token from public.cf_planos where id=2",
      )
    ).rows[0].token;
  const guardaPlano2 = async (data, token) =>
    (
      await db.query('select public.save_plano_data_versioned(2, $1, $2) as token', [
        JSON.stringify(data),
        token,
      ])
    ).rows[0].token;
  const autorPlano2 = async () =>
    (
      await db.query("select payload #>> '{autor}' as autor from public.cf_planos where id=2")
    ).rows[0].autor;
  await as(owner);
  // 1) Reloj del dibujo vs metadatos: A guarda por la versioned con el token actual -> t2.
  //    save_planos_meta (lista/calibración de planos) NO adelanta el reloj del dibujo
  //    (20261124000000 quitó `updated_at = now()` del upsert de metadatos).
  const t1 = await versionPlano2(); // el token que el "Cliente B" del bloque 2 conservará viejo
  const t2 = await guardaPlano2({ v: 1, autor: 'A' }, t1);
  assert.notEqual(t2, t1);
  const metasPlano = JSON.stringify([
    { id: 1, name: 'Piso 1', scale: 66.6667, origen_x_px: 12 },
    { id: 2, name: 'Piso 2', scale: 50 },
  ]);
  await db.query('select public.save_planos_meta($1, $2)', [project, metasPlano]);
  assert.equal(
    (await db.query('select name from public.cf_planos where id = 2')).rows[0].name,
    'Piso 2',
    'el guardado de metadatos sí persistió',
  );
  assert.equal(await versionPlano2(), t2, 'los metadatos NO adelantan el reloj del dibujo');
  // 2) LWW legacy documentada (la ruta que usa el cliente HOY, strokesDb con 2 args):
  //    "Cliente B" (mismo owner, OTRO proceso lógico) partió con el token viejo t1 y guarda
  //    SIN p_updated_at (el default null BYPASA el chequeo de conflicto). La escritura ENTRA:
  //    su dato pisa el de A y el reloj avanza. Última escritura gana, sin aviso.
  await db.query('select public.save_plano_data(2, $1)', [JSON.stringify({ v: 9, autor: 'B' })]);
  const t3 = await versionPlano2();
  assert.equal(await autorPlano2(), 'B', 'ganó el payload de B');
  assert.ok(t3 > t2, 'el guardado legacy sin token también avanza el reloj');
  // 3) Camino versioned disponible: el MISMO guardado de B pero declarando p_updated_at = t1
  //    (stale) es RECHAZADO con conflicto_concurrencia. La ruta existe hoy, sin llamadores
  //    en src/ — adoptarla sería la migración del cliente, no de la BD.
  await assert.rejects(guardaPlano2({ v: 9, autor: 'B' }, t1), /conflicto_concurrencia/);
  assert.equal(await versionPlano2(), t3, 'el rechazo no mueve el reloj');
  assert.equal(await autorPlano2(), 'B', 'el rechazo conservó el payload de B');
  // 4) Encadenado sin falso conflicto: guardados propios CONSECUTIVOS encadenando el token
  //    devuelto (t3->t4->t5) confirman ambos — el cliente nuevo no tropieza consigo mismo.
  const t4 = await guardaPlano2({ v: 2, autor: 'A' }, t3);
  const t5 = await guardaPlano2({ v: 3, autor: 'A' }, t4);
  assert.notEqual(t4, t3);
  assert.notEqual(t5, t4);
  assert.equal(await autorPlano2(), 'A', 'la cadena versioned dejó el último dato');
  // 5) Monotonía: entre guardados de dibujo el token crece ESTRICTAMENTE (como texto), y DOS
  //    guardados de metadatos consecutivos dejan el token del dibujo INTACTO.
  for (const [antes, despues] of [[t1, t2], [t2, t3], [t3, t4], [t4, t5]]) {
    assert.ok(despues > antes, `token de dibujo estrictamente creciente: ${antes} < ${despues}`);
  }
  const t5Releido = await versionPlano2();
  await db.query('select public.save_planos_meta($1, $2)', [project, metasPlano]);
  await db.query('select public.save_planos_meta($1, $2)', [project, metasPlano]);
  assert.equal(await versionPlano2(), t5Releido, 'dos metadatos seguidos no mueven el reloj');
  console.log(
    'Caracterización LWW plano: metadatos no adelantan reloj, legacy sin token = última escritura gana, versioned rechaza stale OK',
  );
}

async function checkStrangerAnon({ db, stranger, project, as, read, rename, pdfs }) {
  await as(stranger);
  assert.equal(await read(project), null);
  assert.equal((await rename()).rows.length, 0);
  assert.equal((await pdfs()).rows.length, 0);
  await db.exec('set role anon');
  await as('');
  assert.equal((await pdfs()).rows.length, 0);
  await assert.rejects(read(project), /permission denied/i);
  console.log('Contratos SQL: omisión, nulos, rollback, lectura por rol y versiones OK');
}

export async function runSaveRoleChecks(prepared) {
  await checkOwnerSaves(prepared);
  const plan3 = await checkFlowPlanD07AndLegacyClient(prepared);
  await checkReaderEditorRoles(prepared, plan3);
  await checkLwwPlano(prepared);
  await checkStrangerAnon(prepared);
}
