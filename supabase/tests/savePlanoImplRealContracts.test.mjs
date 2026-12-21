// Contratos SQL de save_plano_data sobre la implementación REAL ensamblada desde las
// migraciones (replay completo con _planoChain — sin el stub simplificado de saveContracts).
// Cubre: (a) el cuerpo vivo lleva las cirugías extremos_etiquetas + circulos_ocultos;
// (b) el titular guarda el payload exacto que arma el cliente (strokesDb + ramalToRow de
// planRowMappers) con la fila de plano creada antes vía save_planos_meta; (c) roundtrip de
// esas columnas y de asoc_links leyendo con get_plano_data/get_proyecto_data (lo que usa el
// cliente); (d) un segundo usuario sin acceso no puede escribir (ni por wrapper, ni llamando
// el impl directo, ni por RLS); (e) reenvío idempotente no duplica filas. El candado de
// suscripción queda en su estado de fábrica (VITE_SUSCRIPCIONES off → acceso_modulo true),
// así que el rechazo del intruso es por propiedad, no por cuota.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { abrirBasePlano, como, sqlSinDown, PROPIETARIO, INTRUSO, PROYECTO, PLANO } from './_planoChain.mjs';

test('_planoChain: un DOWN ejecutable no se recorta en silencio', () => {
  assert.throws(
    () => sqlSinDown('x.sql', 'select 1;\n-- DOWN\nalter table t drop column c;'),
    /DOWN tiene SQL ejecutable/,
    'un rollback aplicado dentro de la cadena debe abortar, no desaparecer callado',
  );
  assert.equal(
    sqlSinDown('x.sql', 'select 1;\n-- DOWN\n-- alter table t drop column c;'),
    'select 1;\n',
    'un DOWN documental (solo comentarios) se recorta sin ruido',
  );
});

test('save_plano_data real: cirugías vivas, roundtrip del cliente, propiedad e idempotencia', async () => {
  const { db } = await abrirBasePlano();

  /** Payload idéntico al que strokesDb.ts manda a `rpc('save_plano_data')`: header del motor
   *  + colecciones en filas snake_case de ramalToRow/bajanteToRow (claves extra toleradas).
   *  Ej: ramales[0].extremos_etiquetas = { ini: { x: 12, y: 34 }, fin: { x: 56, y: 78 } }. */
  const payload = () => ({
    header: {
      proyecto_id: PROYECTO,
      v: 6,
      scaleM: 0.5,
      definedScaleM: 0,
      activeNet: 'af',
      zoom: 1,
      offX: 0,
      offY: 0,
      lineWidth: 1,
      ts: new Date().toISOString(),
    },
    ramales: [
      {
        plano_id: PLANO, user_id: PROPIETARIO, client_id: 'r-af-1',
        net: 'af', tipo: 'principal', padre: '',
        pts: [[0, 0], [120, 40]], total_l: 12.5, label: 'RAF1', ini: 'AF', fin: 'B1',
        piso: '0', dz: '', uc: 4, label_x: 10, label_y: 20, label_angle: 0,
        material: 'PPN', diametro: '110', pendiente: 0.01, bloqueado: false,
        accesorio_inicio: null, accesorio_fin: null,
        diametro_inicio: null, diametro_fin: null,
        aparato_inicio: null, aparato_fin: null, diam_pulg: null, trib_reversed: null,
        acc_med: null, caudal: null, lvert: null, merges_from: null,
        sifon_label_ini: null, sifon_label_fin: null,
        show_length: true, show_name: true, show_guide: true,
        show_flow_dir: true, show_mat_diam_pend: true, label_moved: false,
        fixtures: {}, hydro_accesorios: {}, gas_accesorios: {},
        yee_doble: null, copia_piso: false, sin_acc_med_interior: false, es_canal_id: null,
        ramal_final_derivacion: false,
        extremos_etiquetas: { ini: { x: 12, y: 34 }, fin: { x: 56, y: 78 } },
        circulos_ocultos: true,
      },
      {
        // Ramal FINAL DE DERIVACIÓN de rci (Red Contra Incendio): la fila R sale siempre en la
        // extracción y el flag de círculos ocultos debe sobrevivir el viaje a la BD.
        plano_id: PLANO, user_id: PROPIETARIO, client_id: 'r-rci-2',
        net: 'rci', tipo: 'ramal_final_derivacion', padre: 'R-rci-1',
        pts: [[200, 0], [220, 30]], total_l: 5.2, label: 'R', ini: 'R-rci-1', fin: '',
        piso: '0', dz: '', uc: 0, label_x: 0, label_y: 0, label_angle: 0,
        material: '', diametro: '', pendiente: 0, bloqueado: false,
        accesorio_inicio: null, accesorio_fin: null,
        diametro_inicio: null, diametro_fin: null,
        aparato_inicio: null, aparato_fin: null, diam_pulg: null, trib_reversed: null,
        acc_med: null, caudal: null, lvert: null, merges_from: null,
        sifon_label_ini: null, sifon_label_fin: null,
        show_length: true, show_name: true, show_guide: true,
        show_flow_dir: true, show_mat_diam_pend: true, label_moved: false,
        fixtures: {}, hydro_accesorios: {}, gas_accesorios: {},
        yee_doble: null, copia_piso: false, sin_acc_med_interior: false, es_canal_id: null,
        ramal_final_derivacion: true,
        // El cliente manda {} cuando el usuario no arrastró etiquetas (ramalToRow: ?? {}).
        extremos_etiquetas: {},
        circulos_ocultos: true,
      },
    ],
    bajantes: [
      {
        plano_id: PLANO, user_id: PROPIETARIO, client_id: 'B1',
        net: 'san', tipo: 'bajante', code: 'B1', x: 10, y: 20,
        piso_base: '0', piso_cima: '', npt_base: 0, npt_cima: 0, h_vert: 3, d_nominal: '4',
        material: null, uc_acum: 12, uc_extra: 0, area_m2: 0,
        desplazamientos: {}, lbl_off_x: 0, lbl_off_y: 0, label_angle: 0, label_x: 0, label_y: 0,
        label_moved: false, direccion: null, aparato: null, total_l: null, pendiente: null,
        piso: null, baj_r: null, ghost_data: null, is_fantasma: false, diam_pulg: null,
        diametro: null, aco_diam: null, capacidad: null, factor_sim: null, base: null,
        altura: null, longitud: null, angulo: null, canal_flow_dir: null, alt_deriv: null,
        copia_piso: false, copiado_de_plan: null, copiado_de_id: null, bajante_externo_id: null,
        asoc_links: { recibe: ['r-af-1'], alimenta: [], manual: [] },
        canal_id: null, descarga_en_id: null, origen_id: null, caja_origen_id: null,
        bomba_en_id: null, uc_aplicado: null, uc_aplicado_hidro: null, fixtures: {},
        recibe_de_ids: [], alimenta_ids: [],
      },
      {
        plano_id: PLANO, user_id: PROPIETARIO, client_id: 'B2',
        net: 'san', tipo: 'bajante', code: 'B2', x: 60, y: 80,
        piso_base: '0', piso_cima: '', npt_base: 0, npt_cima: 0, h_vert: 3, d_nominal: '4',
        material: null, uc_acum: 0, uc_extra: 0, area_m2: 0,
        desplazamientos: {}, lbl_off_x: 0, lbl_off_y: 0, label_angle: 0, label_x: 0, label_y: 0,
        label_moved: false, direccion: null, aparato: null, total_l: null, pendiente: null,
        piso: null, baj_r: null, ghost_data: null, is_fantasma: false, diam_pulg: null,
        diametro: null, aco_diam: null, capacidad: null, factor_sim: null, base: null,
        altura: null, longitud: null, angulo: null, canal_flow_dir: null, alt_deriv: null,
        copia_piso: false, copiado_de_plan: null, copiado_de_id: null, bajante_externo_id: null,
        asoc_links: { recibe: [], alimenta: [], manual: [] },
        canal_id: null, descarga_en_id: null, origen_id: null, caja_origen_id: null,
        bomba_en_id: null, uc_aplicado: null, uc_aplicado_hidro: null, fixtures: {},
        // Enlace BAJANTE→BAJANTE (se resuelve contra el mapa y baja a cf_bajante_conexiones).
        recibe_de_ids: ['B1'], alimenta_ids: [],
      },
    ],
    areas: [],
    dimensiones: [],
    anotaciones_texto: [],
    lineas_guia: [],
    fantasmas_entrepisos: [],
  });

  const filas = async (sql, params = []) => (await db.query(sql, params)).rows;

  try {
    // ══ La cadena completa conserva las columnas de los UP históricos ═════════════════
    // Sin recortes silenciosos de DOWN: si una migración vuelve a ejecutar su rollback, o
    // 20261221000000 no cura el entorno, estas columnas desaparecen del esquema montado.
    const columnasEsperadas = [
      ['cf_planos', 'line_width'],
      ['cf_planos_ramales', 'show_length'],
      ['cf_planos_ramales', 'show_name'],
      ['cf_planos_ramales', 'show_guide'],
      ['cf_planos_ramales', 'copia_piso'],
      ['cf_planos_ramales', 'sin_acc_med_interior'],
      ['cf_planos_bajantes', 'caja_origen_id'],
      ['cf_planos_bajantes', 'bomba_en_id'],
      ['cf_planos_bajantes', 'fixtures'],
      ['cf_planos_bajantes', 'uc_aplicado'],
      ['cf_planos_bajantes', 'uc_aplicado_hidro'],
      ['cf_planos_bajantes', 'copia_piso'],
      ['cf_planos_bajantes', 'copiado_de_plan'],
      ['cf_planos_bajantes', 'copiado_de_id'],
      ['cf_planos_bajantes', 'bajante_externo_id'],
      ['cf_bomba_datos_proyecto', 'tipo_tuberia'],
      ['cf_bomba_datos_proyecto', 'bombas'],
    ];
    const faltantes = [];
    for (const [tabla, columna] of columnasEsperadas) {
      const hay = await filas(
        `select 1 from information_schema.columns
          where table_schema = 'public' and table_name = $1 and column_name = $2`,
        [tabla, columna],
      );
      if (hay.length === 0) faltantes.push(`${tabla}.${columna}`);
    }
    assert.deepEqual(faltantes, [], 'la cadena completa conserva las columnas de los UP históricos');

    await db.exec('set role authenticated');
    await como(db, PROPIETARIO);

    // Estado de fábrica del candado de suscripciones: apagado → cualquier usuario autenticado
    // pasa acceso_modulo; el rechazo del intruso (fase d) es por propiedad del plano.
    assert.equal(
      (await filas('select public.acceso_modulo($1, $2) as a', [PROPIETARIO, 'flow']))[0].a,
      true,
      'kill-switch de suscripciones apagado → acceso flow on',
    );

    // ══ (a) Cuerpo vivo: las cirugías regex calzaron ═══════════════════════════════════
    const prosrc = (
      await filas(`
        select p.prosrc
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'save_plano_data_impl'`)
    )[0]?.prosrc;
    assert.ok(prosrc, 'save_plano_data_impl existe');
    assert.equal(
      (await filas(`
        select prosrc like '%extremos_etiquetas, circulos_ocultos)%' as calza
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'save_plano_data_impl'`))[0].calza,
      true,
      'la lista de columnas del INSERT termina en extremos_etiquetas, circulos_ocultos) — las cirugías de 20261204000004 y 20261205000000 calzaron',
    );
    assert.ok(prosrc.includes('ramal_final_derivacion'), 'cirugía de 20261204000000 presente');
    assert.ok(
      prosrc.includes("coalesce(r.extremos_etiquetas, '{}'::jsonb)")
        && prosrc.includes('coalesce(r.circulos_ocultos, true)'),
      'defaults de las columnas nuevas en el INSERT...select del impl',
    );
    const pk = await filas(`
      select kcu.column_name
        from information_schema.table_constraints tc
        join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
        where tc.table_schema = 'public' and tc.table_name = 'cf_proyectos'
          and tc.constraint_type = 'PRIMARY KEY'`);
    assert.deepEqual(pk.map((r) => r.column_name), ['id'], 'cf_proyectos con PK id (bloque 3 de 20261005000025)');

    // ══ (b) El titular crea el plano (save_planos_meta) y guarda trazos (LWW legacy) ══
    await db.query('select public.save_planos_meta($1, $2)', [
      PROYECTO,
      JSON.stringify([{ id: PLANO, name: 'Piso 1', nivel: 0, scale: 50, status: 'pending' }]),
    ]);
    await db.query('select public.save_plano_data($1, $2)', [PLANO, JSON.stringify(payload())]);

    const planoFila = (
      await filas('select user_id, proyecto_id, version, scale_m, line_width from public.cf_planos where id = $1', [PLANO])
    )[0];
    assert.deepEqual(
      [planoFila.user_id, planoFila.proyecto_id, planoFila.version, Number(planoFila.scale_m), Number(planoFila.line_width)],
      [PROPIETARIO, PROYECTO, 6, 0.5, 1],
      'el upsert de cabecera del impl sella dueño y escribe el header del cliente',
    );
    assert.equal(
      (await filas('select count(*) as n from public.cf_planos_ramales where plano_id = $1', [PLANO]))[0].n,
      2,
      'dos ramales persistidos',
    );

    // ══ (c) Roundtrip con las funciones de LECTURA del cliente ═════════════════════════
    const doc = (
      await filas('select public.get_plano_data($1) as d', [PLANO])
    )[0].d;
    assert.ok(doc, 'get_plano_data devuelve documento');
    const ramales = doc.ramales;
    assert.equal(ramales.length, 2, 'roundtrip: dos ramales');
    const af = ramales.find((r) => r.client_id === 'r-af-1');
    assert.deepEqual(
      af.extremos_etiquetas,
      { ini: { x: 12, y: 34 }, fin: { x: 56, y: 78 } },
      'extremos_etiquetas sobrevive el viaje BD (posiciones arrastradas de Inicio/Fin)',
    );
    assert.equal(af.circulos_ocultos, true, 'circulos_ocultos=true sobrevive (círculos guía rci no repintan)');
    assert.equal(af.ramal_final_derivacion, false);
    assert.equal(af.uc, 4);
    const rci = ramales.find((r) => r.client_id === 'r-rci-2');
    assert.deepEqual(rci.extremos_etiquetas, {}, 'sin etiquetas arrastradas el impl deja {} (coalesce)');
    assert.equal(rci.circulos_ocultos, true);
    assert.equal(rci.ramal_final_derivacion, true, 'el flag R del ramal final de derivación no muere en el viaje');
    assert.deepEqual(
      doc.bajantes.find((b) => b.client_id === 'B1').asoc_links,
      { recibe: ['r-af-1'], alimenta: [], manual: [] },
      'asoc_links (ramal asociado al montante) roundtrip',
    );
    assert.deepEqual(
      [doc.plano.version, Number(doc.plano.scale_m), doc.plano.active_net],
      [6, 0.5, 'af'],
      'cabecera del plano leída por get_plano_data',
    );
    const proyectoData = (await filas('select public.get_proyecto_data($1) as d', [PROYECTO]))[0].d;
    assert.equal(proyectoData.proyecto_nombre, 'Prueba');
    assert.deepEqual(
      proyectoData.planos_meta.map((p) => [p.id, p.name]),
      [[PLANO, 'Piso 1']],
      'get_proyecto_data lista el plano creado por save_planos_meta',
    );
    // El enlace B2 recibe B1 (recibe_de_ids bajante→bajante) baja a cf_bajante_conexiones.
    assert.equal(
      (await filas('select count(*) as n from public.cf_bajante_conexiones'))[0].n,
      1,
      'una conexión bajante→bajante reconstruida',
    );

    // ══ (d) Segundo usuario SIN acceso: la escritura debe fallar ═══════════════════════
    await como(db, INTRUSO);
    await assert.rejects(
      db.query('select public.save_plano_data($1, $2)', [PLANO, JSON.stringify(payload())]),
      /plano_no_encontrado_o_sin_acceso/,
      'el wrapper rechaza al no-propietario sin filtrar información (mismo mensaje que un plano inexistente)',
    );
    // El impl (el cuerpo con toda la lógica) no es ejecutable por authenticated: los revokes
    // de 20260924000002 siguen vivos pese a los create or replace posteriores.
    await assert.rejects(
      db.query('select public.save_plano_data_impl($1, $2)', [PLANO, JSON.stringify(payload())]),
      /permission denied/,
      'save_plano_data_impl revocada para authenticated — el gating de USO no se salta por PostgREST',
    );
    // Ni por tabla directa: el lockdown revoca escrituras y la RLS filtra por dueño.
    const directo = await db
      .query('update public.cf_planos_ramales set label = $2 where plano_id = $1 returning id', [PLANO, 'intruso'])
      .then((r) => ({ filas: r.rows.length }))
      .catch((error) => ({ error }));
    if (directo.error) {
      assert.match(String(directo.error.message ?? directo.error), /permission denied|row-level security/i);
    } else {
      assert.equal(directo.filas, 0, 'RLS: el intruso no ve filas ajenas que actualizar');
    }

    // ══ (e) Reenvío idempotente: mismo payload no duplica filas ═══════════════════════
    await como(db, PROPIETARIO);
    await db.query('select public.save_plano_data($1, $2)', [PLANO, JSON.stringify(payload())]);
    assert.equal(
      (await filas('select count(*) as n from public.cf_planos_ramales where plano_id = $1', [PLANO]))[0].n,
      2,
      'el replace de colección (delete + insert) no duplica ramales',
    );
    assert.equal(
      (await filas('select count(*) as n from public.cf_planos_bajantes where plano_id = $1', [PLANO]))[0].n,
      2,
      'tampoco duplica bajantes',
    );
    assert.equal(
      (await filas('select count(*) as n from public.cf_bajante_conexiones'))[0].n,
      1,
      'la reconstrucción de conexiones no acumula filas',
    );
    const doc2 = (await filas('select public.get_plano_data($1) as d', [PLANO]))[0].d;
    const af2 = doc2.ramales.find((r) => r.client_id === 'r-af-1');
    assert.deepEqual(af2.extremos_etiquetas, { ini: { x: 12, y: 34 }, fin: { x: 56, y: 78 } });
    assert.equal(af2.circulos_ocultos, true, 'roundtrip intacto tras el reenvío');

    const preferencias = payload();
    delete preferencias.ramales[0].circulos_ocultos;
    preferencias.ramales[1].circulos_ocultos = false;
    await db.query('select public.save_plano_data($1, $2)', [PLANO, JSON.stringify(preferencias)]);
    const migracion = new URL('../migrations/20261209000000_circulos_apagados_defecto.sql', import.meta.url);
    await db.exec('reset role');
    await db.exec(await readFile(migracion, 'utf8'));
    const flags = await filas(
      'select circulos_ocultos from public.cf_planos_ramales where plano_id = $1 order by client_id',
      [PLANO],
    );
    assert.deepEqual(flags.map((fila) => fila.circulos_ocultos), [true, false]);
  } finally {
    await db.close();
  }
});
