# PROJECT_MAP — Mapa del repo (Índice general)

> Qué vive dónde. Granularidad por **carpeta**, no por archivo — se actualiza solo cuando nace o muere una carpeta (regla en [AGENTS.md](AGENTS.md)).
> Cómo funciona: [ARCHITECTURE.md](ARCHITECTURE.md) · Reglas de trabajo: [AGENTS.md](AGENTS.md)

## Panorama

SPA React 19 + Vite con **dos productos** en un solo repo:

| Módulo | Qué es | Tamaño |
|---|---|---:|
| `src/modules/civilflow` | Diseño hidrosanitario tipo CAD sobre planos (agua, sanitaria, lluvias, gas, RCI, EP) + cálculo normativo + visores 3D | 1324 archivos |
| `src/modules/civilmanager` | Presupuestos y APU (Análisis de Precios Unitarios) de obra civil | 79 archivos |

Persistencia: **Supabase** (Postgres con RLS + RPCs SECURITY DEFINER + Edge Functions) con espejo **IndexedDB**. Deploy: **Cloudflare Pages** (Wrangler desde CI) con prerender SSR de las rutas públicas (`seo/routeMeta.ts`). Total: 1560 archivos `.ts/.tsx` (481 son tests).

## Raíz — configuración


| Archivo | Propósito |
|---|---|
| `package.json` | scripts: dev / build (cliente + prerender SSR en postbuild) / test / lint / typecheck / bundle:budget + simple-git-hooks (pre-commit lint-staged) |
| `vite.config.js` | Vite + React; relaja la CSP solo para el dev server (HMR) |
| `vitest.config.ts` | Vitest node-env; coverage v8 con ratchet (42/35/33); excluye civilmanager y pages del conteo |
| `vitest.setup.ts` | Setup global de tests |
| `eslint.config.js` | ESLint 9 flat: typescript-eslint + jsx-a11y en `error` + react-hooks + formato apagado (bun fmt manda); `--max-warnings 0` |
| `playwright.config.ts` | e2e en puerto 5200, Chromium, 90 s/test |
| `public/_headers` + `public/_redirects` | CSP estricta, cache inmutable y redirects permanentes de Pages (fuente única) |
| `tsconfig.json` | strict, bundler mode, noEmit |
| `postcss.config.js` | Tailwind 4 vía `@tailwindcss/postcss` |
| `index.html` | Entrada con CSP de producción inline |
| `.github/workflows/ci.yml` | CI: typecheck → lint → tests → build → budget → axe → sizeReport → e2e → deploy Pages (Wrangler) |
| `.nvmrc` | Node 22 pineado |

## `src/` — primer nivel

```
src/
├─ App.tsx / main.tsx / index.css     # arranque: rutas, providers, CSP
├─ components/        39              # UI global: Navbar, ProtectedRoute, ErrorBoundary,
│  ├─ help/           15              #   HelpPanel + guías contextuales por área (viewer,
│  │                                  #   isometry, networks, reports, manager, crop, flow, project)
│  ├─ tour/            3              #   TourOverlay (excepción G9/G10), tourSteps, useTour
│  ├─ subscriptions/   3              #   CheckoutModal, ModuleSelectDialog, RequireModule
│  ├─ shared/          5              #   ModalShell (dialog nativo, doctrina G9/G10), ConfirmModal, WriteGuard
│  ├─ landing/         8              #   hero/efectos de la landing pública
│  └─ modulePage/      1              #   ManageHero
├─ context/            1              # AuthContext (único context global fuera de los módulos)
├─ hooks/              6              # genéricos: usePageMeta, usePersistedState, useSubscriptions…
├─ layouts/            1              # Layout del shell autenticado
├─ lib/                6              # supabase.ts (cliente), idb.ts, subscriptions/ (catálogo Paddle)
├─ pages/             29              # públicas (Landing, Pricing, Company, legal, ModulePage)
│  ├─ auth/           10              #   login, register, reset, perfil, proyectos
│  ├─ learn/           4              #   "Aprende": artículos Hunter/NTC 1500 y fuerza tractiva
│  ├─ company/         4              #   CompanyPage: panel de suscripción, tabla de equipo, historial, hook de equipo
│  └─ pricing/        13              #   PricingPage: hero/planes/faq/estado, selección, checkout, borrador y recuperación
├─ seo/                3              # prerenderEntry.tsx (SSR), routeMeta.ts (fuente única de rutas)
├─ styles/            21              # CSS por dominio (tokens, tables, landing, dialogs…)
├─ test/              18              # infra de test: renderEnJsdom, axe, domStubs, fixtures (glbFixture: GLB intercalado de prueba)
└─ utils/              6              # saveToCloud, devError, exportLoaders, authMessage…
```

## `src/modules/civilflow` — diseño hidrosanitario (1324 archivos)

```
civilflow/
├─ components/        401
│  ├─ WorkAreaCivilFlow* (raíz 33)    # shell del área de trabajo + tablas de cálculo
│  │                                  #   (Rain*, Sanitary*, Gas*, CalcUC, PumpAR…)
│  ├─ pdfViewer/     103              # visor de planos + editor de dibujo sobre canvas
│  │  ├─ drawingElementContextMenu/ 35  # menú contextual de elementos dibujados
│  │  ├─ tramoEditor/     16          # editor de tramos (bajante/ramal/meter/heater)
│  │  └─ engineInit/       3          # inicialización del motor
│  ├─ rci/            59              # diseño Red Contra Incendio (NTC 1500): tablas floors/
│  │                                  #   rooms/ramales/hidráulica/bomba/sísmico + guía (SVG)
│  ├─ workarea/       48              # panel de planos: carga, calibración, isometría/ 15
│  ├─ fixtures/       31              # aparatos sanitarios: herencia montantes↔bajantes entre pisos
│  ├─ workareaContent/18              # tabs de contenido (networksTab, reportTab, use*Tables)
│  ├─ shared/         20              # UI común (Tbl, Card, glbCache, threeStage.ts staging 3D)
│  ├─ rci3d/ epc3d/ aparatos3d/ rciNetwork3d/ 30  # visores 3D GLB (staging común en shared/); parsers propios probados en sus __tests__/
│  ├─ Regulations/    10              # normativa visible al usuario
│  ├─ ep/ waterNetworkDesign/ supplyConnection/ rejillasVentilation/ gas/ sanitary/ …
│  └─ __tests__/       5
├─ lib/               296             # PURO: sin imports de React
│  ├─ PlanoEngine/   267              # motor CAD: fachada + delegados (renderers/ 30, drags/ 11,
│  │                                  #   creations/ 6, deleteSelected/ 6, events/ 6), PlanoState/
│  │                                  #   History/Persistence, HitTester, RCIAutoDraw — 130 tests
│  ├─ rci/            14              # motor de cálculo hidráulico RCI (network, pump, checks)
│  └─ shared/          4              # projectTypes, geometry, connectionGraph
├─ services/          18              # projectsService, projectDataService, storageService
│  └─ storage/         8              # strokesDb (trazos→BD), localStorage, strokesJournal, planPayload, planRowMappers, strokesArbitration, strokesSaveQueue, validateDocStrokes
├─ utils/             262             # cálculos y filas por disciplina (rain*, san*, gas*, water*),
│                                     #   reportes PDF/DOCX/Excel, drawingSync*, asociaciones
│  ├─ rainwater/       4              # asociaciones, áreas tributarias, distribución de Q y filas ll (re-export en rainwaterRows.ts)
│  └─ waterDemand/       9              # motor de demanda por país: supply/san/vent/bomba separados, legado preservado
├─ constants/         26              # engineeringData* (aparatos/materiales/gas), countryStandards
│                                     #   (matriz doctrina 6 países), storage-keys, rejillas/
├─ context/           11              # ProjectContext, TramosContext, PlansContext,
│                                     #   ApparatusContext, RainwaterContext (+__tests__/ H-05)
├─ pages/             26              # WorkAreaCivilFlowPage, ViewerPage, AcometidaPage,
│                                     #   CatalogMasterPage, DocsPage (+docs/data/ 14)
│  └─ viewer/          1              # usePdfReadyGate (gate de carga del PDF del visor)
└─ styles/             1              # sharedTableStyles (SI/TH/TD de las tablas de diseño)
```

## `src/modules/civilmanager` — presupuestos y APU (79 archivos)

```
civilmanager/
├─ raíz (11): WorkAreaCivilManager, context, storage, types, dto, calc (motor APU/AIU),
│             codeGen, seedData (6 perfiles país + FP por país), excelImport, excelSafe
├─ budgets/    7      # presupuestos: árbol de proyectos, ítems, resumen AIU, entregables, import
├─ calculations/ 8    # motor numérico puro: formato, moneda, cargos/jornales, recursos, APU y resumen (re-export en calc.ts)
├─ apu/        8      # catálogo + editor + export de APU
├─ catalogs/   5      # colaboradores, cuadrillas, equipos, insumos, proveedores
├─ config/    11      # parámetros APU, factor prestacional, perfil de país, listas
├─ shared/    12      # CrudTable, XlTable (estilo Excel), EditLock, NumInput, Toast
├─ storage/    5      # rpc (cm_get_data/cm_save_state), legacy (olas paralelas), serialize, idb
├─ services/   1 · components/ 1 · __tests__/ 6
```

## `supabase/`

- `tests/` — contratos de persistencia y concurrencia con datos sintéticos en PostgreSQL desechable.

| Carpeta | Contenido |
|---|---|
| `migrations/` | migraciones SQL activas en orden (fuente única del esquema; sin snapshot consolidado) |
| `functions/` | Edge Functions de pagos: `crear-checkout`, `verificar-pago`, `paddle-webhook` y `paddle-portal/` (sesiones de facturación de Paddle para el usuario autenticado), `eliminar-cuenta/` (borrado de cuenta con correo + contraseña), con utilidades en `_shared/` |
| `functions/subscription-emails/` | Envía confirmaciones de pago y avisos de vencimiento por Resend desde una cola privada. |

## Otros

| Carpeta | Contenido |
|---|---|
| `scripts/` | prerender.mjs (SSR post-build), bundleBudget.mjs (presupuesto de bundle), sizeReport.mjs, checkArtifacts.mjs (auditor de artefactos publicados), checkCycles.mjs (ciclos de importación), checkOgImages.mjs (imágenes Open Graph) |
| `performance/` | generadores sintéticos + benchmarks (Bun, k6 local, Playwright en `browser/`) y baseline JSON |
| `security/` | política de artefactos (sourcemaps OFF, checker por destino) + evaluación/piloto de protección |
| `wasm/` | prototipos WebAssembly (geometría e hidráulico) con paridad vs TS; sin uso en la app |
| `e2e/` | specs Playwright de recorridos críticos: públicas, auth, checkout, compra, solo lectura, empresa, visor/tablet, RCI, isometría y CSP (con sus fixtures `.html`/`.tsx`) |
| `graphify-out/` | grafo de conocimiento: consultar con `graphify query/explain/path` (ver regla graphify en AGENTS.md); GRAPH_REPORT.md solo para review de arquitectura |
| `.agents/skills/` | skills de dominio (ing. civil, seo, supabase…) — conocimiento del agente, no código de la app |
