// Mock local para k6 (solo 127.0.0.1; NUNCA producción ni Supabase real).
// Uso: node performance/load/mockServer.mjs   (o bun)
// Puerto: env PERFORMANCE_MOCK_PORT (default 18080).
// Latencia simulada: header x-sim-latency-ms, capada a <=50 ms.
// Caos de red OPCIONAL (para performance/resilience.mjs): GET/POST /chaos con
// {modo:'ok'|'error500'|'rate429'|'timeout'|'reset'}. Sin llamadas a /chaos el
// comportamiento es idéntico al de siempre (200). /health nunca se ve afectado.
import { createServer } from 'node:http';

const puerto = Number(process.env.PERFORMANCE_MOCK_PORT || 18080);
const MAX_LATENCIA_MS = 50;
const MAX_CUERPO_BYTES = 1024 * 1024;
const CAOS_TIMEOUT_MS = 2000;

/** Modo de caos activo: 'ok' por defecto. */
let caos = 'ok';
const MODOS_CAOS = new Set(['ok', 'error500', 'rate429', 'timeout', 'reset']);

function latenciaSimulada(req) {
  const ms = Number.parseInt(req.headers['x-sim-latency-ms'] || '0', 10);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(ms, MAX_LATENCIA_MS);
}

function leerCuerpo(req, cb) {
  const partes = [];
  let total = 0;
  req.on('data', (chunk) => {
    total += chunk.length;
    if (total <= MAX_CUERPO_BYTES) partes.push(chunk);
  });
  req.on('end', () => cb(Buffer.concat(partes).toString('utf8')));
  req.on('error', () => cb(''));
}

function responder(res, req, status, cuerpo) {
  const json = JSON.stringify(cuerpo);
  const enviar = () => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(json);
  };
  const ms = latenciaSimulada(req);
  if (ms > 0) setTimeout(enviar, ms);
  else enviar();
}

/** Aplica el modo de caos activo a una ruta de datos; devuelve true si ya respondió. */
function aplicarCaos(req, res, responderOk) {
  if (caos === 'ok') return false;
  if (caos === 'error500') {
    responder(res, req, 500, { ok: false, error: 'caos_500' });
    return true;
  }
  if (caos === 'rate429') {
    res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '1' });
    res.end(JSON.stringify({ ok: false, error: 'caos_429' }));
    return true;
  }
  if (caos === 'timeout') {
    // Cuelga la respuesta: el cliente debe abortar por su propio timeout.
    setTimeout(() => {
      if (!res.writableEnded) responderOk();
    }, CAOS_TIMEOUT_MS);
    return true;
  }
  if (caos === 'reset') {
    req.socket.destroy();
    return true;
  }
  return false;
}

function manejarChaos(req, res, texto) {
  if (req.method === 'GET') {
    responder(res, req, 200, { modo: caos });
    return;
  }
  let modo = '';
  try {
    modo = texto ? JSON.parse(texto)?.modo : '';
  } catch {
    modo = '';
  }
  if (!MODOS_CAOS.has(modo)) {
    responder(res, req, 400, { ok: false, error: 'modo_invalido', modos: [...MODOS_CAOS] });
    return;
  }
  caos = modo;
  responder(res, req, 200, { ok: true, modo: caos });
}

const servidor = createServer((req, res) => {
  const ruta = (req.url || '').split('?')[0];
  if (ruta === '/chaos') {
    leerCuerpo(req, (texto) => manejarChaos(req, res, texto));
    return;
  }
  if (req.method === 'GET' && ruta === '/health') {
    responder(res, req, 200, { ok: true });
    return;
  }
  if (req.method === 'POST' && ruta === '/autosave') {
    leerCuerpo(req, (texto) => {
      if (aplicarCaos(req, res, () => responder(res, req, 200, { ok: true, recibido: texto.length > 0 }))) return;
      let datos = null;
      try { datos = texto ? JSON.parse(texto) : null; } catch { datos = null; }
      responder(res, req, 200, { ok: true, recibido: datos !== null });
    });
    return;
  }
  if (req.method === 'POST' && ruta === '/export') {
    leerCuerpo(req, (texto) => {
      if (aplicarCaos(req, res, () => responder(res, req, 200, { ok: true, resumen: 'export-ok', bytes: Buffer.byteLength(texto) }))) return;
      responder(res, req, 200, { ok: true, resumen: 'export-ok', bytes: Buffer.byteLength(texto) });
    });
    return;
  }
  responder(res, req, 404, { ok: false, error: 'not_found' });
});

servidor.listen(puerto, '127.0.0.1', () => {
  console.log(`mock-performance escuchando en http://127.0.0.1:${puerto}`);
});
