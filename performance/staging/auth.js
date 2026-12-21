// Login contra Supabase de STAGING (password grant) y cabeceras para los RPC.
// Un login por corrida en setup(): mide los endpoints de datos, no bcrypt por iteración.
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD (ver README).
import http from 'k6/http';
import exec from 'k6/execution';
import { STAGING, CUENTA, validarLote, comprobarDestinos } from './guard.js';

const ANON_KEY = __ENV.SUPABASE_ANON_KEY || '';

export function iniciarSesion(escenario) {
  const escenarios = Object.values(exec.test.options.scenarios);
  if (escenarios.length !== 1 || escenarios[0].executor !== 'constant-vus')
    throw new Error('Solo se admite un escenario de usuarios constantes');
  const ids = validarLote(__ENV, escenario, escenarios[0].vus);
  if (!ANON_KEY || !__ENV.TEST_PASSWORD) throw new Error('Faltan credenciales de staging');
  const res = http.post(
    STAGING + '/auth/v1/token?grant_type=password',
    JSON.stringify({ email: CUENTA, password: __ENV.TEST_PASSWORD }),
    {
      redirects: 0,
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      tags: { endpoint: 'auth' },
    },
  );
  if (res.status !== 200) throw new Error('Login falló (' + res.status + ')');
  const { access_token: token, user } = res.json();
  if (!token) throw new Error('Sesión incompleta');
  comprobarDestinos(escenario, ids, user, (ruta) => {
    const respuesta = http.get(STAGING + '/rest/v1/' + ruta, {
      redirects: 0,
      headers: headers(token),
      tags: { endpoint: 'preflight' },
    });
    if (respuesta.status !== 200) throw new Error('Falló la comprobación del lote');
    return respuesta.json();
  });
  return { token, ids };
}

/** Cabeceras estándar de PostgREST/RPC autenticadas (las etiquetas van en params.tags).
 *  Ej: http.post(url, body, { headers: headers(jwt), tags: { endpoint: 'save_plano_data' } }). */
export function headers(token) {
  return {
    apikey: ANON_KEY,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}
