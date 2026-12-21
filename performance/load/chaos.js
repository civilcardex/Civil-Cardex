// Escenario k6 de CAOS local (nunca producción): martilla /autosave del mock mientras
// performance/resilience.mjs alterna modos de caos (500, 429, timeout). Mide con un Trend
// cuánto tarda en volver un 200 tras una racha de fallos y fija thresholds acordes al caos
// INTENCIONAL. Lo orquesta resilience.mjs; no pensado para correrse solo.
import http from 'k6/http';
import { check } from 'k6';
import { Trend } from 'k6/metrics';

const recuperacion = new Trend('recovery_ms', true);
let fallosSeguidos = 0;
let primerFallo = 0;

export const options = {
  vus: 5,
  duration: '10s',
  thresholds: {
    // El caos es intencional: se toleran errores, pero los checks deben pasar en su mayoría.
    checks: ['rate>0.5'],
    http_req_failed: ['rate<0.7'],
    // Recuperación (ms) desde el primer fallo de una racha hasta el siguiente 200.
    recovery_ms: ['p(95)<5000'],
  },
};

export default function () {
  const res = http.post(`${__ENV.K6_BASE_URL}/autosave`, JSON.stringify({ tramo: 'TR-1' }), {
    headers: { 'Content-Type': 'application/json' },
    timeout: '800ms',
  });
  check(res, {
    'status esperado (200 o caos controlado)': (r) => r.status === 200 || [0, 429, 500].includes(r.status),
  });
  if (res.status === 200) {
    if (fallosSeguidos >= 2) recuperacion.add(Date.now() - primerFallo);
    fallosSeguidos = 0;
  } else {
    if (fallosSeguidos === 0) primerFallo = Date.now();
    fallosSeguidos++;
  }
}
