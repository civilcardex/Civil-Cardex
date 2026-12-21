// Carga REAL del diseño RCI contra STAGING (RPC save_rci_datos).
// NUNCA producción: guard.js rechaza el host de producción y exige K6_CONFIRMA_STAGING=1.
// p_cliente_ts se omite a propósito (contrato del cliente viejo: null escribe siempre);
// así la carga mide la escritura sin chocar con el árbitro de versiones entre VUs.
// Uso (ver README): k6 run performance/staging/rci-real.js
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
    'http_req_duration{endpoint:save_rci_datos}': ['p(95)<800', 'p(99)<2000'],
    http_req_failed: ['rate<0.01'],
  },
};

export function setup() {
  return iniciarSesion('rci');
}

export default function (sesion) {
  // Estado RCI mínimo válido por forma (pareceRciState exige meta + pisos; el RPC no valida forma).
  const datos = {
    meta: { nombre: `Carga ${__VU}-${__ITER}` },
    pisos: { rows: [{ planId: 'p1', riesgo: 'Riesgo leve', S: 4.3, L: 3.5 }] },
    redes: { p1: { mat: 'Acero SCH 40' } },
    clas: { riesgo: 'Riesgo leve' },
  };
  const res = http.post(
    `${STAGING}/rest/v1/rpc/save_rci_datos`,
    JSON.stringify({ p_proyecto_id: PROYECTO, p_datos: datos }),
    { redirects: 0, headers: headers(sesion.token), tags: { endpoint: 'save_rci_datos' } },
  );
  check(res, {
    'save ok (2xx)': (r) => r.status >= 200 && r.status < 300,
  });
}
