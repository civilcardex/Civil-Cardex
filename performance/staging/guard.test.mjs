import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGING,
  PROYECTO,
  CUENTA,
  validarLote,
  comprobarDestinos,
  planoParaUsuario,
} from './guard.js';

const env = {
  SUPABASE_URL: STAGING,
  K6_CONFIRMA_STAGING: '1',
  TEST_EMAIL: CUENTA,
  STAGING_PROYECTO_ID: PROYECTO,
  STAGING_PLANO_IDS: '8,31',
  STAGING_PLANO_POR_VU: '1',
};
const user = { id: 'synthetic', email: CUENTA };
const proyecto = { id: PROYECTO, user_id: user.id };
const planos = [31, 8].map((id) => ({ id, user_id: user.id, proyecto_id: PROYECTO }));

test('rechaza otros entornos, usuarios y proyectos antes del login', () => {
  for (const escenario of ['manager', 'rci', 'autosave']) {
    for (const cambios of [
      { SUPABASE_URL: 'https://other.supabase.co' },
      { SUPABASE_URL: STAGING + '/path' },
      { K6_CONFIRMA_STAGING: '0' },
      { TEST_EMAIL: 'other@example.invalid' },
      { STAGING_PROYECTO_ID: 'otro' },
    ])
      assert.throws(() => validarLote({ ...env, ...cambios }, escenario, 2));
  }
});

test('rechaza lotes inválidos, repetidos o insuficientes y configuración anterior', () => {
  for (const lista of ['', '1,2,', '1,0', '8,8', '21', '8,9007199254740992']) {
    assert.throws(() => validarLote({ ...env, STAGING_PLANO_IDS: lista }, 'autosave', 2));
  }
  assert.throws(() => validarLote({ ...env, STAGING_PLANO_ID: '8' }, 'autosave', 2));
  assert.throws(() => validarLote({ ...env, STAGING_PLANO_POR_VU: '0' }, 'autosave', 2));
});

test('acepta planos discontinuos, respeta orden del lote y aísla el modo compartido', () => {
  const ids = validarLote(env, 'autosave', 2);
  comprobarDestinos('autosave', ids, user, (ruta) =>
    ruta.startsWith('cf_planos?') ? planos : [proyecto],
  );
  assert.equal(planoParaUsuario(ids, 1), 8);
  assert.equal(planoParaUsuario(ids, 2), 31);
  assert.throws(() => planoParaUsuario(ids, 3));
  const compartido = validarLote(
    { ...env, STAGING_PLANO_POR_VU: '0', STAGING_PLANO_IDS: '8' },
    'autosave',
    10,
  );
  assert.equal(planoParaUsuario(compartido, 10), 8);
});

test('un solo plano ausente o ajeno impide habilitar cualquier escritura', () => {
  for (const filas of [
    [planos[0]],
    [planos[0], planos[0]],
    [planos[0], { ...planos[1], user_id: 'otro' }],
    [planos[0], { ...planos[1], proyecto_id: 'otro' }],
    [planos[0], { ...planos[1], id: 13 }],
  ]) {
    assert.throws(() =>
      comprobarDestinos('autosave', [8, 31], user, (ruta) =>
        ruta.startsWith('cf_planos?') ? filas : [proyecto],
      ),
    );
  }
});

test('verifica la sesión y la propiedad del proyecto de cada módulo', () => {
  for (const escenario of ['manager', 'rci', 'autosave']) {
    assert.throws(() =>
      comprobarDestinos(escenario, [], { ...user, email: 'otra' }, () => [proyecto]),
    );
    assert.throws(() => comprobarDestinos(escenario, [], user, () => []));
    assert.throws(() =>
      comprobarDestinos(escenario, [], user, () => [{ ...proyecto, user_id: 'otro' }]),
    );
    comprobarDestinos(escenario, [], user, (ruta) => {
      assert.ok(ruta.startsWith(escenario === 'manager' ? 'cm_proyectos?' : 'cf_proyectos?'));
      return [proyecto];
    });
  }
});
