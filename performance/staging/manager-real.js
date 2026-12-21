// Carga REAL de persistencia CivilManager contra STAGING (RPC cm_save_project_state).
// NUNCA producción: guard.js rechaza el host de producción y exige K6_CONFIRMA_STAGING=1.
// Uso (ver README): k6 run performance/staging/manager-real.js
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD,
//      STAGING_PROYECTO_ID, K6_VUS (default 10), K6_DURACION (30s).
import http from 'k6/http';
import { check } from 'k6';
import { iniciarSesion, headers } from './auth.js';
import { STAGING, PROYECTO } from './guard.js';

export const options = {
  vus: Number(__ENV.K6_VUS || 10),
  duration: __ENV.K6_DURACION || '30s',
  thresholds: {
    'http_req_duration{endpoint:cm_save_project_state}': ['p(95)<800', 'p(99)<2000'],
    http_req_failed: ['rate<0.01'],
  },
};

export function setup() {
  return iniciarSesion('manager');
}

export default function (sesion) {
  // Delta mínimo: una colección pequeña por iteración (el RPC omite lo no enviado y
  // conserva sus filas; la base confirmada avanza con lo aceptado).
  const p_state = {
    insumos: [
      {
        id: `i${__VU}-${__ITER}`,
        codigo: `IN-${__VU}-${__ITER}`,
        nombre: 'Insumo sintético de carga',
        unidad: 'UND',
        costo_unitario: 1000,
      },
    ],
  };
  const res = http.post(
    `${STAGING}/rest/v1/rpc/cm_save_project_state`,
    JSON.stringify({ p_proyecto_id: PROYECTO, p_state }),
    { redirects: 0, headers: headers(sesion.token), tags: { endpoint: 'cm_save_project_state' } },
  );
  check(res, {
    'save ok (2xx)': (r) => r.status >= 200 && r.status < 300,
  });
}
