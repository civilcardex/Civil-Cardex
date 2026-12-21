// k6 local contra mockServer.mjs (POST /autosave). NUNCA producción.
// Uso: & 'C:\Program Files\k6\k6.exe' run performance/load/autosave.js
// Base: env K6_BASE_URL (default http://127.0.0.1:18080); setup() rechaza hosts no-locales.
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 20,
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = (__ENV.K6_BASE_URL || 'http://127.0.0.1:18080').replace(/\/+$/, '');

export function setup() {
  const host = BASE_URL.split('://')[1]?.split(/[:/]/)[0] || '';
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`K6_BASE_URL debe apuntar a localhost/127.0.0.1 (recibido: ${host || BASE_URL})`);
  }
  return {};
}

export default function () {
  const payload = JSON.stringify({ proyecto: 'mock', trazo: { n: __VU, iter: __ITER }, datos: [1, 2, 3] });
  const res = http.post(`${BASE_URL}/autosave`, payload, {
    headers: { 'Content-Type': 'application/json', 'x-sim-latency-ms': '10' },
  });
  check(res, {
    'status 200': (r) => r.status === 200,
    'ok true': (r) => r.json('ok') === true,
  });
}
