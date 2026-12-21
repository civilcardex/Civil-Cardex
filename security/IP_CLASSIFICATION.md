# Clasificación IP por capa de exposición

Qué código propio viaja en cada artefacto publicable y qué protección vale la
pena. Evidencia: `src/App.tsx` (compuerta `incluirPrivadas`, línea 22),
`scripts/separateArtefacts.mjs` (`DESTINOS`, línea 16) y rutas verificadas en
disco el 2026-12-21. Principio: el JS minificado siempre es legible con
esfuerzo; esto sube el costo de copia, no crea secreto absoluto.

## Destinos

| Target (`VITE_SITE_TARGET`) | Directorio | Árbol de rutas (`App.tsx`) |
|---|---|---|
| www (sin variable o `=www`) | `dist/` en CI; `dist-www/` con target explícito | `RutasWww` |
| app | `dist-app/` | `RutasApp` |
| docs | `dist-docs/` | `RutasDocs` |

La compuerta `incluirPrivadas = DEV || VITE_SITE_TARGET === 'app'`
(`src/App.tsx:22`) deja los editores lazy solo en app: `CivilFlowProviders`,
`ProfilePage`, `ViewerPage`, `WorkAreaCivilFlowPage`,
`WorkAreaCivilManagerPage`, `CatalogoMaestroPage` y `CompanyPage` caen a
`RutaPrivadaFueraDeApp` en www/docs. En www esas rutas son `CompatRedirect`
a app; en docs solo se enrutan las 18 de `ROUTE_META_DOCS` + `DocsPage`.

## Capas

| Capa | Ejemplos reales (verificados) | Expuesto hoy www / app / docs† | Recomendación |
|---|---|---|---|
| Motor CAD (dibujo e interacción) | `src/modules/civilflow/lib/PlanoEngine/PlanoEngine.ts`, `PlanoEngineDrawing.ts`, `PlanoEngineHitTesting.ts`, `PlanoEngineNetwork.ts`, `RCIAutoDraw.ts` | No / Sí / No | **Candidato WASM**: corre por puntero/evento; servidor implicaría round-trip por gesto. WASM solo encarece la lectura |
| Cálculo puro hidráulico/RCI | `src/modules/civilflow/lib/rci/hydraulics.ts`, `network.ts`, `networkTraversal.ts`, `tables.ts`, `pump.ts`, `checks.ts`; `src/modules/civilflow/utils/rci/RCIReport.ts`, `RCIRowsModel.ts`, `ExtractNetwork.ts` | No / Sí / No | **Candidato WASM** el núcleo (`lib/rci`); cliente ok en reportes/filas (presentación) |
| Geometría y normativa compartidas | `src/modules/civilflow/lib/shared/geometry.ts`, `connectionGraph.ts`; `src/modules/civilflow/lib/normative/evaluate.ts`, `rules.ts`, `reportGate.ts`; `src/modules/civilflow/constants/rciCountryStandards.ts` | No / Sí / No | Cliente ok: reglas publicadas en learn/docs; el valor está en el motor, no en la tabla |
| Cálculo CivilManager (APU/presupuesto) | `src/modules/civilmanager/calc.ts`, `seedData.ts` | No / Sí / No | **Candidato WASM** el núcleo de `calc.ts` si se quiere ocultar coeficientes; `seedData.ts` es dato: cliente ok |
| Persistencia/RPC cliente | `src/modules/civilflow/services/storage/strokesDb.ts` (`save_plano_data`), `src/modules/civilflow/services/projectsService.ts` (`save_proyecto`), `src/modules/civilmanager/storage/rpc.ts` (`cm_save_project_state`) | No / Sí / No | Cliente ok: cliente fino; la autoridad (propiedad, suscripción, validación) ya vive en RPCs Postgres SECURITY DEFINER |
| Contenido público (docs/learn) | `src/modules/civilflow/pages/DocsPage.tsx`, `src/modules/civilflow/pages/docs/data/rci.tsx`, `src/pages/learn/RciSprinklerPage.tsx` y demás `src/pages/learn/*Page.tsx` | Sí (learn) / No / Sí (docs) | Cliente ok: publicación deliberada (método Hunter/Manning/Renouard); enseñar el método no revela el motor |
| Shell compartido | `src/lib/siteOrigins.ts`, imports estáticos de `src/App.tsx` (`Layout`, `AuthProvider`, `GlobalAlertDialog`) | Sí / Sí / Sí | Cliente ok: enrutado/tema sin lógica de negocio |
| Servidor (no viaja en el bundle) | `supabase/migrations/` (cuerpos RPC), `supabase/functions/paddle-webhook/index.ts`, `supabase/functions/crear-checkout/index.ts` | No / No / No | Ya servidor: mantener ahí reglas, precios y credenciales; el cliente solo llama |

## Notas

- `vite.config.js:39` fija `sourcemap: false` explícito: sin `.map` no se
  filtra la estructura fuente, pero el JS minificado sigue siendo inspeccionable.
- `scripts/checkArtifacts.mjs` (exit 1 bloquea el deploy en CI) prohíbe
  sourcemaps, secretos, tests y `node_modules`; con `--target=www|docs` además
  bloquea chunks de `assets/` que contengan marcadores del editor privado:
  `WorkAreaCivilFlowPage` (`src/App.tsx:143`) o `CivilFlowProviders`
  (`src/App.tsx:26`), ambos visibles como strings del mapa de precarga
  `__vite__mapDeps` en los `dist*` locales. `fc_planos_ramales` se descartó como
  marcador: solo vive en `database.types.ts`/`ramalTypes.ts`, en ningún `dist*`.
  `--target=app` no aplica esa regla (es el destino legítimo del editor).
- Resultado verificado el 2026-12-21 con los `dist*` locales:
  `dist --target=www` → exit 1, 17 chunks de editor de 437 archivos;
  `dist-app --target=app` → exit 0, 398 archivos;
  `dist-docs --target=docs` → exit 1, 17 de 416. App limpio; www/docs
  pendientes de rebuild con la compuerta actual.
- †Exposición según compuerta/árbol de rutas del código actual. Los `dist*`
  locales del 17-19/12/2026 anteceden a cambios sin commitear de `src/App.tsx`,
  así que chunks de editor visibles ahí no prueban el estado actual: re-verificar
  con un build fresco por target.
