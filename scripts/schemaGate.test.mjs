import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { clasificar, llamarRpc, listarVersionesRepo, versionRepoMax } from './schemaGate.mjs';

test('versionRepoMax toma el mayor prefijo de 14 dígitos e ignora subcarpetas como _retired', () => {
  const dir = mkdtempSync(join(tmpdir(), 'civilcardex-schema-gate-'));
  try {
    writeFileSync(join(dir, '20261202000003_pais.sql'), '-- ok');
    writeFileSync(join(dir, '20261202000004_patch.sql'), '-- ok');
    writeFileSync(join(dir, '20261202000006_schema_version_bump.sql'), '-- ok');
    writeFileSync(join(dir, 'notas.sql'), '-- sin prefijo numérico');
    writeFileSync(join(dir, 'README.md'), '# ignorar');
    const retired = join(dir, '_retired');
    mkdirSync(retired, { recursive: true });
    writeFileSync(join(retired, '20261299999999_retirada.sql'), '-- debe ignorarse');

    assert.equal(versionRepoMax(dir), '20261202000006');
    assert.deepEqual(listarVersionesRepo(dir), [
      '20261202000003',
      '20261202000004',
      '20261202000006',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('versionRepoMax falla con error claro si no hay migraciones válidas', () => {
  const dir = mkdtempSync(join(tmpdir(), 'civilcardex-schema-gate-empty-'));
  try {
    assert.throws(() => versionRepoMax(dir), /No se encontraron migraciones SQL/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// H-07: el repo real debe cumplir el invariante que la guía del piloto da por hecho.
test('la migración más nueva redefine deployment_schema_version() con su propio prefijo', () => {
  const dir = fileURLToPath(new URL('../supabase/migrations', import.meta.url));
  const max = versionRepoMax(dir);
  const archivo = readdirSync(dir).find((n) => n.startsWith(max) && n.endsWith('.sql'));
  assert.ok(archivo, `falta el archivo de la versión ${max}`);
  const sql = readFileSync(join(dir, archivo), 'utf8');
  assert.match(sql, /create or replace function public\.deployment_schema_version\(\)/);
  assert.match(sql, new RegExp(`select\\s+${max}::bigint`));
});

test('la guía del piloto deriva la versión del gate (sin número fijo) y trae la plantilla de resultados', () => {
  const doc = readFileSync(
    fileURLToPath(new URL('../docs/subscription-pilot.md', import.meta.url)),
    'utf8',
  );
  assert.match(doc, /node scripts\/schemaGate\.mjs/);
  assert.match(doc, /--remote/);
  assert.doesNotMatch(
    doc,
    /deployment_schema_version\(\);\s*--\s*\d{14}/,
    'la guía no debe fijar la versión a mano: se deriva de schemaGate',
  );
  assert.match(doc, /## Resultado del piloto/);
  for (const campo of [
    'Versión de esquema esperada',
    'Versión remota de pruebas',
    'Entorno de pagos',
    'Flags',
  ]) {
    assert.ok(doc.includes(campo), `la plantilla debe incluir «${campo}»`);
  }
});

test('clasificar: contrato ausente si deployment_schema_version no responde un número', () => {
  for (const remota of [null, undefined, '', 'null', 'PGRST202', { code: 'PGRST202' }]) {
    const res = clasificar('20261202000006', remota, true);
    assert.equal(res.ok, false);
    assert.match(res.mensaje, /Contrato ausente/);
    assert.match(res.mensaje, /deployment_schema_version/);
  }
});

test('clasificar: esquema atrasado lista los prefijos posteriores a la versión remota', () => {
  const versiones = [
    '20261202000003',
    '20261202000004',
    '20261202000005',
    '20261202000006',
  ];
  const res = clasificar('20261202000006', '20261202000003', true, null, versiones);
  assert.equal(res.ok, false);
  assert.match(res.mensaje, /atrasado \(remota=20261202000003, repo=20261202000006\)/);
  assert.match(res.mensaje, /20261202000004, 20261202000005, 20261202000006/);
  assert.match(res.mensaje, /SQL Editor/);

  const sinLista = clasificar('20261202000006', 20261202000003, true);
  assert.equal(sinLista.ok, false);
  assert.match(sinLista.mensaje, /20261202000006/);
});

test('clasificar: esquema remoto adelantado respecto al checkout actual', () => {
  const res = clasificar('20261202000006', '20261203000001', true);
  assert.equal(res.ok, false);
  assert.match(res.mensaje, /checkout no conoce/);
  assert.match(res.mensaje, /no despliegues/i);
});

test('clasificar: falla con mensaje propio si cm_presupuestos_patch_disponible no es true', () => {
  for (const patch of [false, 'false', null, undefined, '']) {
    const res = clasificar('20261202000006', '20261202000006', patch);
    assert.equal(res.ok, false);
    assert.match(res.mensaje, /cm_save_project_state_patch/);
    assert.match(res.mensaje, /no existe en el destino/);
  }
});

test('clasificar: devuelve ok cuando versión coincide (número, texto o bigint) y patch es true', () => {
  for (const remota of ['20261202000006', 20261202000006, 20261202000006n]) {
    for (const patch of [true, 'true']) {
      const res = clasificar('20261202000006', remota, patch);
      assert.equal(res.ok, true);
      assert.match(res.mensaje, /OK/);
      assert.match(res.mensaje, /20261202000006/);
    }
  }
});

// ─── H-07: sonda de contratos del frontend (deployment_contratos_requeridos) ───

test('clasificar: esquema al día + un contrato false bloquea NOMBRANDO solo los ausentes', () => {
  const contratos = {
    cm_save_project_state_patch: true,
    get_proyecto_data: false,
    pais_codigo_normativo: true,
    save_proyecto_pais: false,
    cf_set_project_country: true,
    cf_set_normative_evidence: true,
    save_cf_network_material: true,
  };
  const res = clasificar('20261202000008', '20261202000008', true, contratos);
  assert.equal(res.ok, false);
  assert.match(res.mensaje, /Contratos requeridos ausentes en el destino/);
  assert.match(res.mensaje, /get_proyecto_data/);
  assert.match(res.mensaje, /save_proyecto_pais/);
  assert.match(res.mensaje, /Aplica la migración que crea ese contrato \(ver supabase\/migrations\/\)/);
  // Los contratos que SÍ existen no se nombran (mensaje accionable, no ruido).
  assert.doesNotMatch(res.mensaje, /cm_save_project_state_patch/);
  assert.doesNotMatch(res.mensaje, /save_cf_network_material/);
});

test('clasificar: todos los contratos true -> aprueba igual que antes', () => {
  const contratos = {
    cm_save_project_state_patch: true,
    get_proyecto_data: true,
    pais_codigo_normativo: true,
    save_proyecto_pais: true,
    cf_set_project_country: true,
    cf_set_normative_evidence: true,
    save_cf_network_material: true,
  };
  const res = clasificar('20261202000008', { estado: 'ok', valor: '20261202000008' }, { estado: 'ok', valor: true }, contratos);
  assert.equal(res.ok, true);
  assert.match(res.mensaje, /OK/);
});

test('clasificar: un valor no-true en la sonda (false, null, texto) cuenta como ausente', () => {
  for (const malo of [false, null, 'true', 1]) {
    const res = clasificar('20261202000008', '20261202000008', true, { get_proyecto_data: malo });
    assert.equal(res.ok, false, `valor=${String(malo)} debe bloquear`);
    assert.match(res.mensaje, /get_proyecto_data/);
  }
});

test('clasificar: contratos null (destino legado sin sonda) conserva el comportamiento anterior', () => {
  const ok = clasificar('20261202000006', '20261202000006', true, null);
  assert.equal(ok.ok, true);
  const patchMalo = clasificar('20261202000006', '20261202000006', false, null);
  assert.equal(patchMalo.ok, false);
  assert.match(patchMalo.mensaje, /cm_presupuestos_patch_disponible/);
});

test('clasificar: sobre de llamarRpc distingue "sin conexión" (red) de "contrato ausente"', () => {
  const red = clasificar('20261202000008', { estado: 'red', valor: null }, null, null);
  assert.equal(red.ok, false);
  assert.match(red.mensaje, /Sin conexión/);
  assert.match(red.mensaje, /reintentos/);
  assert.doesNotMatch(red.mensaje, /Contrato ausente/);

  const ausente = clasificar('20261202000008', { estado: 'ausente', valor: null }, null, null);
  assert.equal(ausente.ok, false);
  assert.match(ausente.mensaje, /Contrato ausente/);
  assert.doesNotMatch(ausente.mensaje, /Sin conexión/);

  // Un objeto crudo que NO es el sobre (p. ej. error PostgREST) sigue tratándose como ausente.
  const crudo = clasificar('20261202000008', { code: 'PGRST202' }, null, null);
  assert.equal(crudo.ok, false);
  assert.match(crudo.mensaje, /Contrato ausente/);
});

test('llamarRpc con fetch mockeado: clasifica ok (texto y jsonb), ausente y red', async () => {
  const fetchOriginal = globalThis.fetch;
  const url = 'https://destino-prueba.supabase.co';
  const clave = 'anon-key-de-prueba-nunca-se-loguea';
  try {
    // Número suelto (bigint de deployment_schema_version): texto crudo para no perder precisión.
    globalThis.fetch = async () => new Response('20261202000008', { status: 200 });
    assert.deepEqual(await llamarRpc(url, clave, 'deployment_schema_version'), {
      estado: 'ok',
      valor: '20261202000008',
    });

    // jsonb de la sonda: se parsea como objeto.
    globalThis.fetch = async () => new Response('{"get_proyecto_data":true,"save_proyecto_pais":false}', { status: 200 });
    assert.deepEqual(await llamarRpc(url, clave, 'deployment_contratos_requeridos'), {
      estado: 'ok',
      valor: { get_proyecto_data: true, save_proyecto_pais: false },
    });

    // 404 de PostgREST para un RPC inexistente -> ausente.
    globalThis.fetch = async () =>
      new Response('{"code":"PGRST202","message":"function deployment_contratos_requeridos() does not exist"}', { status: 404 });
    assert.deepEqual(await llamarRpc(url, clave, 'deployment_contratos_requeridos'), {
      estado: 'ausente',
      valor: null,
    });

    // 200 con cuerpo vacío -> ausente.
    globalThis.fetch = async () => new Response('', { status: 200 });
    assert.deepEqual(await llamarRpc(url, clave, 'deployment_schema_version'), {
      estado: 'ausente',
      valor: null,
    });

    // 200 con JSON roto -> ausente.
    globalThis.fetch = async () => new Response('<html>gateway</html>', { status: 200 });
    assert.deepEqual(await llamarRpc(url, clave, 'deployment_schema_version'), {
      estado: 'ausente',
      valor: null,
    });

    // Conexión caída tras los reintentos -> red (los sleeps de reintento suman ~1.5 s).
    globalThis.fetch = async () => {
      throw new Error('ECONNREFUSED');
    };
    assert.deepEqual(await llamarRpc(url, clave, 'deployment_schema_version'), {
      estado: 'red',
      valor: null,
    });
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
