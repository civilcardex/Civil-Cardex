// Carga REAL de autoguardado CivilFlow contra STAGING (RPC save_plano_data).
// NUNCA producción: guard.js rechaza el host de producción y exige K6_CONFIRMA_STAGING=1.
// Uso (ver README): k6 run performance/staging/autosave-real.js
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD,
//      STAGING_PROYECTO_ID, STAGING_PLANO_IDS, K6_VUS (default 10), K6_DURACION (30s).
import http from 'k6/http';
import { check } from 'k6';
import { iniciarSesion, headers } from './auth.js';
import { STAGING, PROYECTO, planoParaUsuario } from './guard.js';

const VUS = Number(__ENV.K6_VUS || 10);

export const options = {
  vus: VUS,
  duration: __ENV.K6_DURACION || '30s',
  thresholds: {
    // Objetivo de producto: autoguardado percibido (<500 ms excelente, <1 s aceptable).
    'http_req_duration{endpoint:save_plano_data}': ['p(95)<500', 'p(99)<1500'],
    http_req_failed: ['rate<0.01'],
  },
};

export function setup() {
  return iniciarSesion('autosave');
}

export default function (sesion) {
  const planoId = planoParaUsuario(sesion.ids, __VU);
  // Payload sintético con forma de documento de trazos (no datos de clientes).
  // header.proyecto_id es contrato del RPC: el wrapper lo usa para verificar propiedad.
  // Los ramales usan las COLUMNAS de cf_planos_ramales (client_id bigint, no `id`).
  const base = __VU * 1000000 + __ITER * 2;
  const data = {
    header: { proyecto_id: PROYECTO },
    ts: Date.now(),
    ramales: [
      {
        client_id: base + 1,
        net: 'san',
        tipo: 'ramal',
        material: 'PVC',
        diametro: '4"',
        pts: [
          [0, 0],
          [10, 0],
        ],
        total_l: 10,
      },
      {
        client_id: base + 2,
        net: 'san',
        tipo: 'ramal',
        material: 'PVC',
        diametro: '4"',
        pts: [
          [10, 0],
          [20, 0],
        ],
        total_l: 10,
      },
    ],
    bajantes: [],
  };
  const res = http.post(
    `${STAGING}/rest/v1/rpc/save_plano_data`,
    // p_updated_at null = LWW (sin árbitro de versión): contrato del cliente actual y
    // además desambigua la sobrecarga (2 vs 3 argumentos) de PostgREST.
    JSON.stringify({
      p_plano_id: planoId,
      p_data: data,
      p_updated_at: null,
    }),
    { redirects: 0, headers: headers(sesion.token), tags: { endpoint: 'save_plano_data' } },
  );
  check(res, {
    'save ok (2xx)': (r) => r.status >= 200 && r.status < 300,
  });
}
