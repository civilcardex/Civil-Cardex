# Performance — benchmarks locales de cálculo puro

Banco sintético y determinista de CivilCardex (etapas 1-2, terreno rendimiento).
Sin staging ni red real: mide funciones puras de cálculo en esta máquina, más k6
**local contra un mock** (`load/`, ver abajo) — nunca producción ni Supabase real.

## Cómo correr

```sh
bun performance/benchmarks.mjs            # todos los perfiles (XS..XXL) + puntos dedicados + exports
bun performance/reports.mjs              # generación de tablas de memoria (EP + bajantes/vent) con datos sintéticos grandes
bun performance/benchmarks.mjs --max-perfil=XL   # recorta el loop por perfil hasta XL (o --max-perfil XL)
bun performance/benchmarks.mjs --output=<ruta>   # además de latest.json, copia a <ruta>
bun performance/exports.mjs               # solo los benchmarks de exportación de documentos
node performance/compare.mjs performance/baselines/reference.json performance/baselines/latest.json   # exige mismo entorno + checksum, reporta delta de medianaMs
bunx playwright test -c performance/browser/playwright.perf.config.ts   # harness de navegador (hidráulica + PDF + WebGL)
bun performance/resilience.mjs            # caos de red local (mock) + k6 de caos; escribe load/results/resilience.json
bun performance/report.mjs               # dashboard markdown por stdout (baselines + resúmenes k6)
```

`performance/baselines/reference.json` es el **baseline de referencia versionado** (el que compara el CI con `--solo-checksums`). `performance/baselines/latest.json` es la **salida de la última corrida**: `benchmarks.mjs` lo reescribe siempre. En la misma máquina, comparar ambos da el delta de medianas; en otra máquina solo tienen sentido los checksums.

Salida: JSON por stdout **y** en `performance/baselines/latest.json`:

```json
{ "fecha": "2026-…", "head": "<git rev-parse HEAD>", "resultados": [
  { "nombre": "hunterCurve.hunterQ", "perfil": "micro", "ops": 20000, "medianaMs": 0.42, "checksum": 12345.678 }
] }
```

- `ops`: operaciones por repetición. `medianaMs`: mediana de 7 reps (micro) / 5 reps (loopEndToEnd) / 3 corridas consecutivas (exports), tras 1 calentamiento.
- `checksum`: suma de resultados de una repetición — huella de corrección: si cambia sin cambio de código, cambió un cálculo.
- Antes de medir corren asserts livianos: `hunterQ` monótona no decreciente en n=0..1000 **salvo el quiebre conocido en 240** (ver nota abajo), `caudalHunterLPS(0)=0`, `diametroManning` finita y > 0 en entradas válidas, `renouardByType({})=0`, y determinismo de `generarRedDeterminista('XS', 42)` (misma semilla ⇒ misma red).

> **Nota (hallazgo, 2026-12-21): la curva de Hunter NO es monótona en 240.** `hunterQ(239)=5.020` pero `hunterQ(240)=4.522` L/s (−9.9 %): la rama baja (`0.1163·n^0.6875`, n<240) y la alta (`0.074·n^0.7504`) recién se cruzan en n≈1323, no en 240. El test existente `hunterCurve.test.ts` fija `hunterQ(240)=4.522`, así que el assert aquí lo trata como quiebre documentado (monótona en todo 0..1000 excepto la transición 239→240, y valores del quiebre fijados). Si producto decide corregir la fórmula, este assert y ese test deben cambiar juntos; fuera del alcance del banco (no se toca `src/`).

## Qué mide

| Nombre | Función | Entrada de cada rep |
|---|---|---|
| `hunterCurve.hunterQ` | `src/modules/civilflow/utils/hunterCurve.ts` | 20 000 llamadas, n = 0..1000 cíclico |
| `hunterCurve.hunterCurva` | ídem, sin redondear | 20 000 llamadas |
| `calcSanitaryCore.caudalHunterLPS` | `calcSanitaryCore.ts` (alias de `hunterCurva`) | 20 000 llamadas, UD 0..1000 |
| `calcSanitaryCore.diametroManning` | `calcSanitaryCore.ts` | 20 000 llamadas, Q∈{1,3,10,50} L/s, S∈{0.5,1,2} % |
| `gasUtils.renouardByType(gn\|glp)` | `gasUtils.ts` | 5 000 llamadas con `{est4:2, cal11:1}` |
| `loopEndToEnd.<PERFIL>` | recorrido sintético por tramo | aparatos en orden, acumula UC/UD; por tramo `caudalHunterLPS(UD acum.)` + `diametroManning(Q, pendiente del tramo)`; `ops = aparatos + 2·tramos` |
| `rci.compute` (micro) | `lib/rci.compute` + `clasificar` sobre `ejemploVerificacion()` | 1 caso; assert `bomba.Pnom = 141` |
| `geometry.projectCross.<PERFIL>` | `proyectarEnSegmento` + `segmentosSeCruzan` (`lib/shared/geometry.ts`) | pares sintéticos según perfil (`ops = 2·pares`); checksum = `4.5·pares` |
| `rci.extract.<PERFIL>` | `extraerGris` (`utils/rci/extract.ts`) sobre `pisosRci(n)` (ver `scenarios.mjs`) | asserts: filas = n ramales, Σdib = 5n; checksum = ΣLr |
| `manager.apuBudget.<PERFIL>` | `calcAPU` + `calcResumenPresupuesto` (`civilmanager/calc.ts`) | items según perfil (`ops = items`); assert de total esperado |
| `rci.extractCompute/rci{50,250,1000}` (dedicado) | `extraerGris` + `compute`/`clasificar` sobre `pisosRci(50/250/1000)` | asserts: redes/filas no vacías, `Pnom` y `Qroc` finitos > 0, checks > 0; checksum = `Pnom+Qroc+Nop+ΣLr` |
| `geometry.projectCross/geo100000` (dedicado) | ídem geometría | 100 000 pares (`ops = 200000`); checksum = 450000 |
| `manager.apuBudget/presupuesto{100,1000,5000,10000}` (dedicado) | ídem presupuesto | 100 / 1000 / 5000 / 10000 items; assert de total esperado. Con presupuesto de 30 s por caso corta las reps (hoy ninguna escala lo alcanza: 10000 = 2.7 ms) |
| `export.docx.200filas` | `exports.mjs` (docx) | `Document`+`Paragraph`+`Table` de 200 filas -> `Packer.toBuffer`; 3 corridas consecutivas; checksum = huella FNV-1a del buffer |
| `export.xlsx.200filas` | `exports.mjs` (xlsx) | `book_new`+`aoa_to_sheet`+`write(type:'buffer')`; 3 corridas consecutivas; checksum = huella del buffer |
| `export.pdf.200filas` | `exports.mjs` (jspdf+autotable) | Autotable de 200 filas SIN DOM -> `doc.output('arraybuffer')`; 3 corridas consecutivas; checksum sobre el PDF normalizado |

Los tres módulos importan limpios en Bun (verificado 2026-12-21, Bun 1.5.0): `hunterCurve` y `calcSanitaryCore` son hojas puras; `gasUtils` arrastra solo constantes (`constants`, `engineeringDataGas`, `round`) — sin DOM ni supabase (verificado ejecutando `renouardByType` en Bun: GN `{est4:2}` → 2.7, GLP → 1.08). Ninguno fue descartado.

## Perfiles (`generators.mjs`)

`generarRedDeterminista(perfil, semilla)` — PRNG mulberry32 con semilla; misma semilla ⇒ ids (`AP-000001`, `TR-000001`) y valores idénticos. Aparatos con `tipo`, `uc`, `ud`, `piso` y `tramoId` (partición contigua por tramo); tramos con `piso`, `largoM` (0.5–8 m), `diametroMm` (20–150 mm), `pendiente` (0.005–0.03).

| Perfil | Pisos | Tramos | Aparatos |
|---|---|---|---|
| XS | 1 | 25 | 10 |
| S | 3 | 100 | 50 |
| M | 10 | 500 | 250 |
| L | 25 | 2000 | 1000 |
| XL | 50 | 5000 | 2500 |
| XXL | 100 | 10000 | 5000 |

## k6 local contra mock (`load/`)

Concurrencia HTTP ejercitada contra un servidor local efímero — **nunca** `civilcardex.com` ni Supabase real:

- `load/mockServer.mjs` — `node:http` en `127.0.0.1:${PERFORMANCE_MOCK_PORT:-18080}`: `GET /health`, `POST /autosave` (200 `{ok:true}`), `POST /export` (200 con resumen). Latencia simulada vía header `x-sim-latency-ms`, capada a ≤50 ms. Caos OPCIONAL por `GET/POST /chaos` con `{modo:'ok'|'error500'|'rate429'|'timeout'|'reset'}` (default `ok`: comportamiento idéntico al anterior; lo usa `resilience.mjs`).
- `load/autosave.js` / `load/export.js` — escenarios cortos (20 VUs, 30 s), checks de status 200 y `ok=true`; thresholds `p(95)<500` ms (autosave) y `p(95)<1000` ms (export). Base URL desde env `K6_BASE_URL` (default `http://127.0.0.1:18080`); el `setup()` **lanza error si el host no es `localhost`/`127.0.0.1`**.
- `load/chaos.js` — caos (5 VUs, 10 s) orquestado por `resilience.mjs`: tolera 500/429/timeouts intencionales y mide `recovery_ms` (ver "Resiliencia simulada").

```powershell
$proc = Start-Process node -ArgumentList 'performance/load/mockServer.mjs' -PassThru -WindowStyle Hidden
$env:K6_BASE_URL = 'http://127.0.0.1:18080'
& 'C:\Program Files\k6\k6.exe' run --summary-export performance/load/results/autosave-summary.json performance/load/autosave.js
& 'C:\Program Files\k6\k6.exe' run --summary-export performance/load/results/export-summary.json performance/load/export.js
Stop-Process -Id $proc.Id -Force   # verificar puerto libre: Get-NetTCPConnection -LocalPort 18080 -State Listen
```

Corrida 2026-12-21 (k6 2.4.0, mock local): autosave p95 ≈ 25 ms (33 173 reqs, 0 checks fallidos), export p95 ≈ 35 ms (19 669 reqs, 0 fallidos); salida en `load/results/*.log` + `*-summary.json`. El guard se verificó además apuntando `K6_BASE_URL` a un host externo: k6 aborta en `setup()`.

## Exports de documentos (`exports.mjs`)

Genera los tres documentos reales en memoria con las libs instaladas (`docx`, `xlsx` desde el CDN de SheetJS, `jspdf`+`jspdf-autotable`) sobre un dataset sintético determinista de 200 partidas. Se mide con `medirConsecutivas` (mismo formato de salida; docx empaqueta en async) y se integra en `benchmarks.mjs` tras los escenarios dedicados.

- **3 corridas consecutivas** por export (con 1 calentamiento descartable antes: en frío el JIT infla la 1ª y escondería una fuga). Se reporta la mediana y `terceraVsPrimeraPct`; `fugaRecursos` se marca si la 3ª tarda >1,5× la 1ª (y se avisa por consola). No es un gate: queda en el JSON.
- docx y jspdf estampan la fecha actual en los metadatos: `conFechaFija` congela `Date` SOLO durante la generación (el banco monohilo) para que el checksum sea reproducible.
- **Integridad antes de medir** (fuera del benchmark): cada documento se valida una vez y se reporta OK/FALLO por formato — docx: firma ZIP local `PK\x03\x04` + tamaño plausible; xlsx: `XLSX.read` del buffer y primera/última celda del rango `!ref`; pdf: firma `%PDF` y texto de la última fila presente. Un FALLO tumba la corrida: el checksum solo prueba determinismo, no que el documento abra.
- El `/ID` del PDF es aleatorio por corrida: se normaliza antes de la huella (si jsPDF cambia el formato, el assert de determinismo lo delata).
- Los tres corren sin DOM bajo Bun (verificado 2026-12-21). Corrida real (`latest.json`): docx 20.6/17.8/14.9 ms (mediana 17.8, 3ª vs 1ª −27.8 %), xlsx 3.8/3.6/3.5 ms (3.6, −7.4 %), pdf 35.4/33.6/31.0 ms (33.6, −12.4 %) por documento de 200 filas. **Sin fuga**: la 3ª nunca supera 1,5× la 1ª. Si jspdf+autotable fallara sin DOM en otro runtime, el escenario se descarta con aviso y motivo, sin romper la corrida.

## Harness de navegador (`browser/`, Playwright)

Rendimiento real de la página instrumentada en Chromium, sin la app completa ni backend:

```sh
bunx playwright test -c performance/browser/playwright.perf.config.ts
PERF_UPDATE=1 bunx playwright test -c performance/browser/playwright.perf.config.ts
```

- Config PROPIA (`browser/playwright.perf.config.ts`): `testDir: tests`, Chromium escritorio, 1 worker, y arranca solo el server Vite de dev en 5300 con `VITE_E2E_LOCAL=true` (puerto distinto de los 5200-5202 de la E2E; `reuseExistingServer: false`). Cada spec abre únicamente su página: jamás Supabase, Paddle ni producción. **Excepción documentada**: `viewer.spec.ts` además abre la ruta real `/flow/dibujo` (solo lectura, sin auth) para verificar que redirige a `/login`.
- Usa el cache de navegadores ya instalado de Playwright; si el navegador falta, NO se instala: el test falla con el mensaje de Playwright y queda documentado.
- Baselines SEPARADOS por dominio (`baselines/browser.json`, `browser-pdf.json`, `browser-webgl.json`, `browser-viewer.json`, `browser-isometry.json`) para no cambiar la estructura de los existentes: cada prueba regenera solo su referencia con `PERF_UPDATE=1` en local. Los modos de snapshots de Playwright no cambian las referencias. Si falta una referencia, la comparación falla.
- Cada medición se guarda en la salida de Playwright con fecha, revisión y entorno. El informe general identifica las referencias históricas por separado. El visor usa credenciales ficticias y bloquea las peticiones externas.

```sh
bunx playwright test -c performance/browser/playwright.perf.config.ts viewer     # visor + redirect sin auth
bunx playwright test -c performance/browser/playwright.perf.config.ts isometry   # mapas/tramoTree/dibujo 10k
bunx playwright test -c performance/browser/playwright.perf.config.ts resilience # offline/cuota/500-429
```

### Hidráulica (`hydraulic.html` + `hydraulicHarness.ts`)

Importan por módulos ES las funciones puras (`hunterCurve.ts`, `calcSanitaryCore.ts`) y miden:
  - **cálculo por lote**: 1000 tramos sintéticos (UD acumuladas -> `caudalHunterLPS` + `diametroManning` + `hunterQ`), 5 reps, mediana y checksum;
  - **long tasks** (`PerformanceObserver` durante 5 s de dibujo + un lote pesado de 300 000 tramos en macrotask);
  - **FPS** con `requestAnimationFrame` dibujando 5 s un plano sintético (grilla + 200 ramales) en canvas 2D;
  - **memoria JS** (`performance.memory` si existe) y usuario/navegador.
- Umbrales SUAVES: FPS ≥ 30, long task máx < 200 ms, 1000 tramos < 2 s, heap < 1024 MiB. Si existe `baselines/browser.json` se exige no-regresión (cálculo ≤ 1.5×, FPS ≥ 0.7×, long task ≤ máx(2×, +100 ms)); la memoria es informativa (ruido de GC).
- Corrida real 2026-12-21 (Chromium headless, Windows): 1000 tramos mediana 0.2-0.6 ms, FPS 60.2, long task máxima 81 ms, heap 20-40 MiB. Baseline en `baselines/browser.json`.

### PDF real (`pdf.html` + `pdfHarness.ts`)

Genera PDFs sintéticos DETERMINISTAS con jspdf en el propio harness (fecha congelada; no se escriben fixtures a disco: `.gitignore` no es terreno de esta ronda) y los mide con pdfjs-dist (worker vía Vite `?url`): `getDocument`, `getPage(1)` y render de la primera página en canvas 2D a escala 1.5 y 3.0. ~7.1 KB por página de 80 líneas de texto.

| Caso | Páginas | Tamaño real | carga 1.5 (ms) | carga 3.0 (ms) | render 1.5 (ms) | render 3.0 (ms) |
|---|---|---|---|---|---|---|
| ligero | 210 | 1.37 MiB | 329.6 | 288.6 | 42.2 | 25.3 |
| medio | 700 | 4.56 MiB | 268.9 | 255.3 | 36.9 | 33.5 |
| grande | 2100 | 13.68 MiB | 348.1 | 349.2 | 38.5 | 39.3 |

Valores de UNA corrida (Chromium headless): la carga no crece con el tamaño porque el parser es incremental (solo resuelve lo que la primera página necesita); mediana de las 6 cargas 309 ms.

- Umbrales SUAVES: carga < 2000/2500/3000 ms (ligero/medio/grande), render < 1000 ms (1.5) / 1500 ms (3.0), tamaño dentro de la banda esperada y checksum de píxeles no nulo. No-regresión contra `browser-pdf.json`: carga y render ≤ 2× el baseline. La memoria (`performance.memory`) es informativa.
- **Hallazgo real**: el PRIMER `getDocument` de la sesión pagó 16.7 s de arranque del worker (transformación de Vite en dev + parseo de `pdf.worker.mjs`); los siguientes ~300 ms. El harness hace un calentamiento descartable antes de medir para que ese costo único no caiga en el caso "ligero".

#### PDF grande (30 MB) y 5 ciclos abrir/cerrar

Dos tests aparte en `pdf.spec.ts` sobre el mismo harness (`runEscala` y `runCiclos`), sin baseline propio (umbrales suaves):

- **30 MB**: 4600 páginas ≈ 30.0 MiB. Carga (`getDocument`) **268.8 ms**, render de la página 1 a 1.5 **32.9 ms**, heap 141.1 MiB; la generación con jspdf (5.2-7.1 s) queda fuera de la medición. Muy por debajo del umbral de 60 s, así que **no** hizo falta bajar a 20 MB. Umbrales: carga/render < 60 s, tamaño ≥ 28 MB, checksum no nulo.
- **5 ciclos del mismo PDF** (abrir → render → `destroy()` del worker, 5 veces): cargas 256/284.8/309.8/304.4/292.2 ms, render estable y mismo checksum en los 5. Heap 141.1 → 141.1 MiB (**Δ 0**) forzando GC tras cerrar: Chromium se lanza con `--js-flags=--expose-gc`; sin GC forzado `performance.memory` es solo informativa (el GC es perezoso y el heap no se devuelve al SO). Sin crecimiento monótono: el buffer se copia por apertura y el worker muere en cada cierre.

### WebGL / isometría (`webgl.html` + `webglHarness.ts`)

Escena three.js con cubos en `InstancedMesh` (un solo draw call, como los elementos repetidos de una isometría) en 500/2000/5000/10000 instancias: FPS girando 3 s, draw calls, triángulos y memoria de GPU (`renderer.info`), construcción y dispose, 5 ciclos abrir/cerrar y pérdida/restauración de contexto con `WEBGL_lose_context`.

- Corrida real 2026-12-21 (Chromium headless, ANGLE/SwiftShader software): FPS 42.2 / 14.1 / 6.3 / 3.3; draw calls 1; triángulos 6000 / 24000 / 60000 / 120000; construcción 4.6-8.3 ms; dispose ≤ 1.8 ms. El FPS es bajo porque headless usa rasterizado por software: mide orden de magnitud, no una GPU real.
- Umbrales SUAVES por N: FPS ≥ 20 / 6 / 2 / 1; construcción < 3000 ms; dispose < 1000 ms; draw calls ≤ 3. No-regresión contra `browser-webgl.json`: FPS ≥ 0.7× y construcción ≤ 2×. Tolerancia de memoria: ±1 recurso (internos del renderer).
- **Ciclos**: `renderer.info.memory.geometries` vuelve a 0 en los 5 ciclos (0→0→0→0→0): sin crecimiento monótono.
- **Contexto**: three escucha `webglcontextlost/restored` en el canvas; al perderlo marca el renderer como perdido y los render pasan a no-ops, y al restaurar re-inicializa el estado GL y re-sube los recursos de forma perezosa en el próximo render. Medido: evento de restauración en 24.6 ms, primer frame 12 ms, 14 830 píxeles no negros y 1 geometría re-subida.

### Visor PDF (`viewer.html` + `viewerHarness.ts`, spec `viewer.spec.ts`)

**Variante harness, documentada**: la ruta real `/flow/:id/dibujo` (`src/App.tsx` → `ELEMENTO_VISOR`) vive bajo `RequireModule 'flow'` + `CivilFlowProviders` y exige sesión + proyecto (contextos desde Supabase/storageService); sin login la app redirige a `/login` y el visor real **no es accesible**. El spec lo verifica (`page.goto('/flow/dibujo')` → `/login`) y en su lugar mide la operación equivalente con pdfjs: carga de lámina, primer render a canvas 2D a escala 1.5 (primer paint) y FPS de zoom/pan sintético sobre el raster cacheado (lo que el visor hace por frame: `drawImage` con transformación, sin re-renderizar el PDF). PDF sintético pequeño de 10 páginas (~41 KiB).

- Corrida real 2026-12-21 (Chromium headless): carga 252 ms, primer paint 40 ms, zoom/pan 60.4 fps (182 frames / 3.01 s), heap 15.4 MiB, checksum no nulo.
- Umbrales SUAVES: carga < 2000 ms, primer paint < 1000 ms, FPS ≥ 30. No-regresión contra `browser-viewer.json`: carga y primer paint ≤ 2×, FPS ≥ 0.7×. La memoria es informativa.

### Isometría/CAD (`isometry.html` + `isometryHarness.ts`, spec `isometry.spec.ts`)

Edificio sintético grande 5 redes (af, ac, san, vent, gas) × 10 pisos × 200 ramales/piso (+1 bajante por celda) = 10 050 elementos, construido con las funciones puras **reales** del motor (`buildIsometryDataMaps`, `buildTramoTree`, `geometry.project`): tiempo de build de mapas, de árbol lateral y de dibujo 2D canvas del iso con 10k elementos, más **5 cambios de piso/plano** (filtra el piso activo y reconstruye mapas + árbol, como el visor). **NO WebGL pesado** (ese es `webglHarness`).

- Corrida real 2026-12-21: mapas 0-0.1 ms (mediana de 5), tramoTree 0.5-2.1 ms, dibujo 2D 3.3-5.3 ms, cambio de piso 0.1-0.5 ms (mediana de 5), heap 9.5-10.7 MiB. Checksums: árbol agrupa los 10 050 elementos; dibujo traza 10 000 segmentos; el árbol del piso activo agrupa exactamente `elementos / pisos` (invariante del cambio).
- **Perfil 25 000 elementos** (test aparte, `run({porPiso: 499})`: 5×10×499 ramales + 50 bajantes; el harness ya acepta opciones de tamaño): mapas 0.1 ms, árbol 2 ms, dibujo 5.3 ms, cambio de piso 0.5 ms, heap 9.5 MiB. Sin baseline propio: solo umbrales suaves.
- Umbrales SUAVES: mapas < 2000 ms, tramoTree < 2000 ms, dibujo < 5000 ms, cambio de piso < 2000 ms. No-regresión contra `browser-isometry.json`: cada paso ≤ máx(2× base, base + 1 ms) — en pasos sub-ms manda la resolución del timer (0.5 → 1.3 ms era ruido, no regresión).

### Resiliencia en navegador (`resilience.html` + `resilienceHarness.ts`, spec `resilience.spec.ts`)

Chromium con tres casos: **offline** (`context.setOffline(true)` → el envío se encola en banner), **localStorage lleno** (relleno hasta `QuotaExceededError` real → `rollback-cuota`, el borrador anterior queda intacto) y **500/429 del mock** (`page.route` → banner de reintento). Verifica que la UI **no pinta errores falsos**: solo rollback/banner, cero `pageerror` sin capturar.

- Corrida real 2026-12-21: 3/3 PASS. Nota: tras el relleno queda < 1 KB libre, así que el guardado de prueba usa 100 KB para exceder la cuota sí o sí (un valor chico puede caber en el residuo).
- **Qué NO cubre**: IndexedDB real, Supabase/Postgres real, RLS, edge functions, Paddle ni latencia de red real (requiere staging). La cuota de localStorage es aproximada (~5 MB en Chromium).

### CI de rendimiento (`.github/workflows/performance.yml`, borrador B17)

Archivo nuevo, **sin tocar `ci.yml` raíz**. Se dispara en PR que toquen `performance/**`, `src/modules/civilflow/**` o `src/modules/civilmanager/**`, y por schedule/manual. Jobs: `perf-smoke` (benchmarks puros; compara SOLO checksums de `baselines/reference.json` contra la corrida del runner con `compare.mjs --solo-checksums` — además, una mediana **>10×** la referencia falla como *degradación severa* (`DEGRADACION_SEVERA = 10`): detecta desastres sin falsos positivos por hardware; el resto de deltas sigue informativo —, corre `compare.test.mjs` y publica `latest.json` + el informe de `report.mjs` como artefacto `performance-report`; `perf-browser` (Playwright perf config, manual+nightly; sube las mediciones de esta ejecución desde `$RUNNER_TEMP/browser-results` como artefacto `performance-browser`), `k6-local` (mock + autosave/export/chaos con thresholds y `--summary-export` a `load/results/*.json`, subidos como artefacto `performance-k6`; k6 vía acción oficial `grafana/setup-k6`). Sin secretos, sin staging/producción. Sintaxis validada con `yaml.safe_load` (PyYAML): jobs `['perf-smoke', 'perf-browser', 'k6-local']`, paths y steps del artefacto verificados. **No ejecutado en GitHub Actions** (sin permiso para tocar CI raíz; queda como borrador verificado).

| Spec | Comando | Resultado real 2026-12-21 |
|---|---|---|
| visor (harness) | `bunx playwright test -c performance/browser/playwright.perf.config.ts viewer` | carga 252 ms · primer paint 40 ms · 60.4 fps · 15.4 MiB · PASS (2/2, incluye redirect a /login) |
| PDF grande 30 MB | ídem `pdf.spec.ts` (test propio) | 30.0 MiB · carga 268.8 ms · render 32.9 ms · heap 141.1 MiB · PASS |
| PDF 5 ciclos | ídem `pdf.spec.ts` (test propio) | cargas 256/284.8/309.8/304.4/292.2 ms · heap Δ 0 MiB (GC forzado) · PASS |
| isometría/CAD | `bunx playwright test -c performance/browser/playwright.perf.config.ts isometry` | 10k: mapas 0-0.1 ms · tramoTree 0.5-2.1 ms · dibujo 3.3-5.3 ms · cambio piso 0.1-0.5 ms · PASS (2/2, incluye 25k) |
| resiliencia navegador | `bunx playwright test -c performance/browser/playwright.perf.config.ts resilience` | offline ✅ · cuota→rollback ✅ · 500/429 ✅ · 0 pageerrors · PASS (3/3) |
| suite completa | `bunx playwright test -c performance/browser/playwright.perf.config.ts` | **12/12 PASS** (1.0 min): hidráulica, isometría 10k+25k, PDF 3 casos + 30 MB + 5 ciclos, resiliencia 3, viewer 2, WebGL |

## Resiliencia simulada (`resilience.mjs`)

Caos de INFRAESTRUCTURA LOCAL sobre `load/mockServer.mjs` (nunca producción): el mock expone `/chaos` con `{modo:'ok'|'error500'|'rate429'|'timeout'|'reset'}` (por defecto `ok`, comportamiento idéntico al anterior; `/health` no se ve afectado). El script:

1. **matar/levantar** el mock 3 veces y mide el tiempo hasta el siguiente `/health` 200.
2. Inyecta 500, 429, timeout (cliente aborta a 300 ms) y reset de socket, verifica el modo observado y mide la recuperación a 200.
3. Corre el escenario k6 `load/chaos.js` (5 VUs, 10 s) mientras alterna 500 → 429 → timeout → sano: thresholds `checks rate>0.5`, `http_req_failed rate<0.7`, `recovery_ms p(95)<5000` (recuperación desde el primer fallo de una racha hasta el siguiente 200; en caos sostenido mide tiempo bajo caos, no latencia pura).

Corrida real 2026-12-21 (Windows, Node 22/Bun 1.5, k6 2.4): matar/levantar 66-70 ms; 500/429/timeout/reset recuperan ~1 ms al volver a `ok`; k6: 88 163 requests, 32.5 % fallidas (caos intencional), checks 100 %, `recovery_ms` p95 4637.8 ms, thresholds OK (exit 0). Resultados en `load/results/resilience.json` + `chaos-summary.json` (ignorados por git).

**Qué NO cubre**: cuota real de `localStorage`/`IndexedDB` (jsdom no aplica cuota y aquí no hay navegador), Supabase/Postgres real, RLS, edge functions, Paddle ni latencia de red real: eso requiere staging.

## Dashboard local (`report.mjs`)

```sh
bun performance/report.mjs
```

Sin servidor: lee `baselines/latest.json` (última corrida) + `browser*.json` y los resúmenes de k6 en `load/results/` y emite tablas markdown (caso, perfil, mediana, checksum, Δ vs `reference.json` solo en la misma máquina, umbral, estado OK/REVISAR) más el resumen de capacidad de los escenarios k6. Los umbrales del banco de cálculo puro son de ORDEN DE MAGNITUD (no son gates de CI: los finos los aplican los specs con sus baselines de no-regresión). Los archivos ausentes se muestran como "sin baseline" sin romper.

## Generación de tablas de memoria (`reports.mjs`)

```sh
bun performance/reports.mjs              # perfiles 10 / 50 / 200 pisos + EP
```

Mide la generación REAL de las tablas de memoria del informe sobre proyectos sintéticos (5 ramales por piso + un bajante por piso encadenado por `descargaEnId`): `computeBajanteVentTable` (tabla Bajantes de aguas negras y ventilación) y `computeEpTables` (12 tablas del Equipo de Presión). Usa un `localStorage` en memoria (`MemStorage`), sin DOM ni backend. Se mantiene fuera de `benchmarks.mjs` para no cambiar las claves de `baselines/reference.json` que compara `compare.mjs`.

Corrida local 2026-12-23 (Bun 1.5.0, Windows, i5-12500H):

| Caso | Perfil | Ops | Mediana |
|---|---|---:|---:|
| `report.bajanteVent` | 10 pisos (60 tramos) | 60 | ≈ 1,0–1,5 ms |
| `report.bajanteVent` | 50 pisos (300 tramos) | 300 | ≈ 5,9–6,4 ms |
| `report.bajanteVent` | 200 pisos (1200 tramos) | 1200 | ≈ 42,6–52,3 ms |
| `report.epTables` | 50 pisos (12 tablas) | 12 | ≈ 0,3–0,4 ms |

`checksum = filas + UD de la primera fila de bajante` (determinista). Comparación antes/después de la indexación (200 pisos, 1 corrida): **1270 ms → 50,5 ms (≈25×)** y la UD de la primera fila pasa de 562.800 (doble conteo) a 5.600 (igual que la pantalla). El resultado no incluye la generación del documento final: eso lo mide `exports.mjs` (docx/xlsx/pdf de 200 filas).

## Qué NO cubre

- **Sin staging no hay**: latencia de red real, Supabase/Postgres real, RLS, edge functions ni Paddle — el k6 de arriba mide concurrencia contra un mock local, no el backend real. La cuota real de `localStorage`/`IndexedDB` tampoco se simula (jsdom no aplica cuota): requiere navegador/staging.
- **Navegador: páginas instrumentadas, no la app**: los harnesses cubren funciones puras + canvas 2D, PDF real (pdfjs sobre PDFs sintéticos) y WebGL (three), pero no React, rutas, el CAD real, persistencia ni el motor completo de cálculo por grafos. El `loopEndToEnd` es un recorrido sintético tramo a tramo sobre datos generados, no el pipeline real de la app.
- **WebGL en headless usa SwiftShader (software)**: los FPS son de orden de magnitud, no de una GPU real; la memoria de `renderer.info` es la que three trackea, no la del driver.
- **PDF sintético**: mide parseo + render de páginas de texto generadas, no los PDFs reales de planos (imágenes vectorizadas, fuentes embebidas) ni la UI del visor.
- **Memoria de navegador**: `performance.memory` es solo Chromium y ruidosa (GC); informativa, no un assert.
- **Exports**: miden la generación en memoria (buffer), no la descarga, la compresión de red ni la apertura real en Word/Excel/lector de PDF.
- **Máquina local**: las medianas dependen del hardware/JIT de la máquina que corre; comparar contra `reference.json` solo tiene sentido en la misma máquina o como orden de magnitud. El `checksum` sí es portable (misma fórmula ⇒ mismo número en cualquier máquina).

- **Staging real (capacidad de Supabase)**: ver [staging/README.md](staging/README.md) — k6 contra el proyecto de pruebas con guard que rechaza producción.