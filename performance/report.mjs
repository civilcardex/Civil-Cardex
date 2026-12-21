// Dashboard LOCAL de rendimiento (sin servidor): lee los baselines del banco y los
// resúmenes de k6 y emite tablas markdown por stdout.
// Uso: bun performance/report.mjs
// No es un gate: imprime OK/REVISAR con umbrales de ORDEN DE MAGNITUD (los finos los
// aplican los specs con sus baselines de no-regresión).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const baselines = path.join(aqui, 'baselines');
const resultados = path.join(aqui, 'load', 'results');

function leerJson(ruta) {
  if (!existsSync(ruta)) return null;
  try {
    return JSON.parse(readFileSync(ruta, 'utf8'));
  } catch {
    return null;
  }
}

function tabla(filas, columnas) {
  const lineas = [`| ${columnas.join(' | ')} |`, `| ${columnas.map(() => '---').join(' | ')} |`];
  for (const fila of filas) lineas.push(`| ${fila.join(' | ')} |`);
  return lineas.join('\n');
}

const estado = (valor, limite) => (limite === null || valor <= limite ? 'OK' : 'REVISAR');

// Umbrales de orden de magnitud para el banco de cálculo puro (ms). No son gates de CI.
const LIMITES_CALCULO = [
  [/^hunterCurve\./, 5],
  [/^calcSanitaryCore\./, 5],
  [/^gasUtils\./, 5],
  [/^rci\.compute/, 10],
  [/^rci\.extract/, 500],
  [/^loopEndToEnd\./, 50],
  [/^geometry\.projectCross/, 100],
  [/^manager\.apuBudget/, 50],
  [/^export\./, 200],
];

function limiteCalculo(nombre) {
  for (const [patron, limite] of LIMITES_CALCULO) if (patron.test(nombre)) return limite;
  return null;
}

// ─── Banco de cálculo puro (baselines/latest.json = última corrida) ───
// reference.json es el baseline versionado que compara el CI; el Δ solo se muestra
// en la misma máquina (mismas medianas comparables; ver compare.mjs).
const latest = leerJson(path.join(baselines, 'latest.json'));
const reference = leerJson(path.join(baselines, 'reference.json'));
const refPorId = new Map(
  (reference?.resultados ?? []).map((r) => [r.nombre + ' / ' + r.perfil, r]),
);
const mismaMaquina =
  latest && reference && JSON.stringify(latest.entorno) === JSON.stringify(reference.entorno);
console.log('# Dashboard de rendimiento (local)\n');
if (latest) {
  console.log(
    `## Cálculo puro (última corrida) — ${latest.fecha} · head ${String(latest.head).slice(0, 8)}\n`,
  );
  const filas = latest.resultados.map((r) => {
    const limite = limiteCalculo(r.nombre);
    const ref = refPorId.get(r.nombre + ' / ' + r.perfil);
    const delta = mismaMaquina && ref?.medianaMs ? 100 * (r.medianaMs / ref.medianaMs - 1) : null;
    return [
      r.nombre,
      r.perfil,
      String(r.medianaMs),
      String(r.checksum),
      delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)} %`,
      limite === null ? '—' : String(limite),
      estado(r.medianaMs, limite),
    ];
  });
  console.log(tabla(filas, ['caso', 'perfil', 'mediana (ms)', 'checksum', 'Δ vs reference', 'umbral (ms)', 'estado']));
  if (reference && !mismaMaquina) {
    console.log('\n_Δ vs reference oculto: entornos distintos (medianas solo comparables en la misma máquina)._');
  }
  console.log('');
} else {
  console.log('_Sin baselines/latest.json (correr `bun performance/benchmarks.mjs`)._\n');
}

// ─── Navegador: hidráulica (browser.json) ───
const browser = leerJson(path.join(baselines, 'browser.json'));
console.log('## Referencia histórica del navegador — hidráulica (browser.json)\n');
if (browser) {
  const r = browser.resultados;
  const filas = [
    ['browser.calculo.1000tramos', 'browser', `${r.calculo.medianaMs} ms`, String(r.calculo.checksum), '2000 ms', estado(r.calculo.medianaMs, 2000)],
    ['browser.fps', 'browser', `${r.fps.fps} fps`, '—', '≥ 30 fps', r.fps.fps >= 30 ? 'OK' : 'REVISAR'],
    ['browser.longTaskMax', 'browser', `${r.longTasks.maxMs} ms`, '—', '200 ms', estado(r.longTasks.maxMs, 200)],
    [
      'browser.heapUsado',
      'browser',
      r.memoria.soportada ? `${r.memoria.usadaMiB} MiB` : 'no soportada',
      '—',
      '1024 MiB (informativa)',
      r.memoria.soportada ? estado(r.memoria.usadaMiB, 1024) : 'OK',
    ],
  ];
  console.log(tabla(filas, ['caso', 'perfil', 'mediana/valor', 'checksum', 'umbral', 'estado']));
} else {
  console.log('_Sin baseline browser.json._');
}
console.log('');

// ─── Navegador: PDF (browser-pdf.json) ───
const pdf = leerJson(path.join(baselines, 'browser-pdf.json'));
console.log('## Referencia histórica del navegador — PDF (browser-pdf.json)\n');
if (pdf) {
  const umbrales = pdf.umbrales ?? {};
  const filas = [];
  for (const caso of pdf.resultados.casos) {
    for (const e of caso.escalas) {
      filas.push([
        `pdf.${caso.caso}@${e.escala}`,
        `${(caso.bytes / 2 ** 20).toFixed(2)} MiB`,
        `carga ${e.cargaMs} ms · render ${e.renderMs} ms`,
        String(e.checksum),
        `carga ${umbrales.cargaMs?.[caso.caso] ?? '—'} · render ${umbrales.renderMs?.[e.escala] ?? '—'}`,
        estado(e.cargaMs, umbrales.cargaMs?.[caso.caso] ?? null) === 'OK' &&
        estado(e.renderMs, umbrales.renderMs?.[e.escala] ?? null) === 'OK'
          ? 'OK'
          : 'REVISAR',
      ]);
    }
  }
  console.log(tabla(filas, ['caso', 'perfil', 'mediana/valor', 'checksum', 'umbral (ms)', 'estado']));
} else {
  console.log('_Sin baseline browser-pdf.json._');
}
console.log('');

// ─── Navegador: WebGL (browser-webgl.json) ───
const webgl = leerJson(path.join(baselines, 'browser-webgl.json'));
console.log('## Referencia histórica del navegador — WebGL/isometría (browser-webgl.json)\n');
if (webgl) {
  const u = webgl.umbrales ?? {};
  const r = webgl.resultados;
  const filas = r.casos.map((c) => [
    `webgl.${c.cubos}.fps`,
    `${c.cubos} cubos`,
    `${c.fps} fps`,
    '—',
    `≥ ${u.fpsMin?.[c.cubos] ?? '—'} fps`,
    c.fps >= (u.fpsMin?.[c.cubos] ?? 0) ? 'OK' : 'REVISAR',
  ]);
  for (const c of r.casos) {
    filas.push([
      `webgl.${c.cubos}.build`,
      `${c.cubos} cubos`,
      `${c.construccionMs} ms`,
      '—',
      `${u.construccionMaxMs ?? '—'} ms`,
      estado(c.construccionMs, u.construccionMaxMs ?? null),
    ]);
  }
  filas.push([
    'webgl.contexto.restauracion',
    r.glInfo.slice(0, 40),
    `${r.contexto.restauracionMs} ms`,
    '—',
    `${u.restauracionMaxMs ?? '—'} ms`,
    estado(r.contexto.restauracionMs, u.restauracionMaxMs ?? null),
  ]);
  console.log(tabla(filas, ['caso', 'perfil', 'mediana/valor', 'checksum', 'umbral', 'estado']));
  console.log(
    `\n_${r.contexto.restaurado ? 'Contexto restaurado' : 'Contexto NO restaurado'} · ${r.ciclos.length} ciclos abrir/cerrar con geometrías ${r.ciclos.map((c) => c.geometriasTrasDispose).join('→')}._`,
  );
} else {
  console.log('_Sin baseline browser-webgl.json._');
}
console.log('');

// ─── Navegador: visor PDF (browser-viewer.json) ───
const viewer = leerJson(path.join(baselines, 'browser-viewer.json'));
console.log('## Referencia histórica del navegador — visor PDF harness (browser-viewer.json)\n');
if (viewer) {
  const u = viewer.umbrales ?? {};
  const r = viewer.resultados;
  const filas = [
    ['viewer.carga', `${r.paginas} págs`, `${r.cargaMs} ms`, '—', `${u.cargaMs ?? '—'} ms`, estado(r.cargaMs, u.cargaMs ?? null)],
    ['viewer.primerPaint', `${(r.bytes / 1024).toFixed(0)} KiB`, `${r.primerPaintMs} ms`, String(r.checksum), `${u.primerPaintMs ?? '—'} ms`, estado(r.primerPaintMs, u.primerPaintMs ?? null)],
    ['viewer.zoomPanFps', 'zoom/pan 3 s', `${r.zoomPan.fps} fps`, '—', `≥ ${u.zoomPanFpsMin ?? '—'} fps`, r.zoomPan.fps >= (u.zoomPanFpsMin ?? 0) ? 'OK' : 'REVISAR'],
  ];
  console.log(tabla(filas, ['caso', 'perfil', 'mediana/valor', 'checksum', 'umbral', 'estado']));
} else {
  console.log('_Sin baseline browser-viewer.json._');
}
console.log('');

// ─── Navegador: isometría/CAD (browser-isometry.json) ───
const iso = leerJson(path.join(baselines, 'browser-isometry.json'));
console.log('## Referencia histórica del navegador — isometría/CAD (browser-isometry.json)\n');
if (iso) {
  const u = iso.umbrales ?? {};
  const r = iso.resultados;
  const filas = [
    ['isometry.mapas', `${r.elementos} elementos`, `${r.mapas.medianaMs} ms`, String(r.mapas.checksum), `${u.mapasMs ?? '—'} ms`, estado(r.mapas.medianaMs, u.mapasMs ?? null)],
    ['isometry.arbol', `${r.redes} redes × ${r.pisos} pisos`, `${r.arbol.medianaMs} ms`, String(r.arbol.checksum), `${u.arbolMs ?? '—'} ms`, estado(r.arbol.medianaMs, u.arbolMs ?? null)],
    ['isometry.dibujo', `${r.elementos} elementos`, `${r.dibujo.medianaMs} ms`, String(r.dibujo.checksum), `${u.dibujoMs ?? '—'} ms`, estado(r.dibujo.medianaMs, u.dibujoMs ?? null)],
  ];
  console.log(tabla(filas, ['caso', 'perfil', 'mediana/valor', 'checksum', 'umbral', 'estado']));
} else {
  console.log('_Sin baseline browser-isometry.json._');
}
console.log('');

// ─── Capacidad k6 (load/results/*-summary.json) ───
console.log('## Capacidad k6 (load/results/*-summary.json)\n');
const resumenes = existsSync(resultados)
  ? readdirSync(resultados)
      .filter((n) => n.endsWith('-summary.json'))
      .sort()
  : [];
if (resumenes.length === 0) {
  console.log('_Sin resúmenes k6 (ver comandos en README)._\n');
} else {
  const filas = [];
  for (const nombre of resumenes) {
    const j = leerJson(path.join(resultados, nombre));
    if (!j?.metrics) continue;
    const m = j.metrics;
    const umbrales = Object.entries(m)
      .flatMap(([metrica, datos]) => Object.keys(datos?.thresholds ?? {}).map((t) => `${metrica}: ${t}`))
      .join('<br>');
    // En el summary-export de k6, el booleano es true si el threshold se CRUZÓ (falló).
    const umbralesOk = Object.values(m).every((datos) =>
      Object.values(datos?.thresholds ?? {}).every((cruzado) => cruzado === false),
    );
    const extra = m.recovery_ms ? ` · recovery p95 ${m.recovery_ms['p(95)']} ms` : '';
    filas.push([
      nombre.replace('-summary.json', ''),
      String(m.http_reqs?.count ?? '—'),
      `${Math.round(m.http_req_duration?.['p(95)'] ?? 0)} ms${extra}`,
      `${((m.http_req_failed?.value ?? 0) * 100).toFixed(1)} %`,
      umbrales || '—',
      umbralesOk ? 'OK' : 'REVISAR',
    ]);
  }
  console.log(tabla(filas, ['escenario', 'requests', 'p95', 'failed', 'thresholds', 'estado']));
}

const resiliencia = leerJson(path.join(resultados, 'resilience.json'));
if (resiliencia) {
  console.log(
    `\n_Resiliencia local: recuperación mediana ${resiliencia.resumen.recuperacionMedianaMs} ms · máxima ${resiliencia.resumen.recuperacionMaxMs} ms · fallas ${resiliencia.resumen.fallas} (detalle en load/results/resilience.json)._`,
  );
}
console.log('\n_Regenerar: benchmarks.mjs · specs de Playwright (browser/) · resilience.mjs · k6 (load/)._');
