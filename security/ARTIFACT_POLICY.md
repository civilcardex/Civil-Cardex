# Política de artefactos publicables

Objetivo: ningún directorio que se publique a producción puede revelar código
fuente ni secretos. Esta política la aplica `scripts/checkArtifacts.mjs`
(etapas 1-2 del programa de protección IP).

## Sourcemaps: OFF en producción (verificado)

- `vite.config.js` fija `build.sourcemap: false` de forma explícita (línea 39):
  el build de producción no emite `.map`.
- Estado verificado al escribir esta política: `dist/` local contiene
  **0 archivos `.map`**.
- Si algún día se activa `build.sourcemap`, el checker de abajo debe fallar
  el deploy: nadie publica sourcemaps.

## Qué prohíbe el checker

`clasificarArtefactos(rutas, opciones)` marca prohibido cualquier ruta que cumpla:

1. `*.map` — sourcemaps (revelan el código fuente y su estructura).
2. Nombres `.env*`, `*.pem`, `*.key`, `*.p12` — posibles secretos/claves.
3. Archivos de test `*.test.*`, `*.spec.*` dentro del artefacto.
4. Segmentos `__tests__` o `node_modules` en cualquier parte de la ruta.

Las reglas 1-4 son globales: aplican siempre, con o sin target. Además,
`opciones.target` activa reglas por destino (siguiente sección).

## Reglas por destino (`--target=www|app|docs`)

La compuerta `incluirPrivadas = DEV || VITE_SITE_TARGET === 'app'`
(`src/App.tsx:22`) deja el árbol de editores privados solo en el destino app.
Por eso, para `www` y `docs`, el checker prohíbe cualquier JS bajo `assets/`
cuyo contenido traiga un marcador del editor privado. Para `app` no aplica
(es su destino legítimo). Sin `--target` no se aplican reglas de destino
(compatibilidad con llamadas previas).

| Marcador | Origen confirmado | ¿Se usa? |
|---|---|---|
| `WorkAreaCivilFlowPage` | `src/App.tsx:143` (lazy import tras `incluirPrivadas`); en los `dist*` locales queda como string del mapa de precarga `__vite__mapDeps` del índice y de los chunks que lo referencian | Sí |
| `CivilFlowProviders` | `src/App.tsx:26` (lazy import del árbol privado); mismo mapa de precarga y chunk propio `CivilFlowProviders-*.js` en todos los `dist*` locales | Sí |
| `fc_planos_ramales` | Solo en `src/lib/database.types.ts` y `src/modules/civilflow/lib/PlanoEngine/ramalTypes.ts`; **ningún** `dist*` local ni `src/` de UI lo contiene | No (descartado) |

## Cómo correrlo

```powershell
node scripts/checkArtifacts.mjs                          # revisa dist/ sin reglas de destino
node scripts/checkArtifacts.mjs dist --target=www        # www: reglas globales + editor privado
node scripts/checkArtifacts.mjs dist-app --target=app    # app: solo reglas globales
node scripts/checkArtifacts.mjs dist-docs --target=docs  # docs: reglas globales + editor privado
node --test scripts/checkArtifacts.test.mjs
```

Códigos de salida: `0` limpio · `1` hay prohibidos (los lista por stderr) ·
`2` el directorio no existe, no es una carpeta o el `--target` no es
`www|app|docs` (mensaje claro por stderr). Sin dependencias: solo `node:fs`.

## Resultados reales (2026-12-21, `dist*` locales)

Estos `dist*` son de días previos a los cambios sin commitear de
`src/App.tsx`: si www/docs muestran chunks del editor, es dato viejo, no una
regresión del código actual (ver nota al final de `IP_CLASSIFICATION.md`).

| Comando | Salida | Resultado |
|---|---|---|
| `node scripts/checkArtifacts.mjs dist --target=www` | exit `1` | **17** prohibidos de 437 archivos (todos por editor privado) |
| `node scripts/checkArtifacts.mjs dist-app --target=app` | exit `0` | 398 archivos, ninguno prohibido |
| `node scripts/checkArtifacts.mjs dist-docs --target=docs` | exit `1` | **17** prohibidos de 416 archivos (todos por editor privado) |

Los 17 chunks marcados en www/docs (nombre sin hash, hashes distintos por
build): `AcometidaPage`, `CivilFlowProviders`, `DesignParameters`,
`DownpipesTable`, `FittingsDiamPage`, `GasDesign`, `HeaterSelection`, `index`,
`PressureEquipmentDesign`, `PumpARDesign`, `RainChannelsCheck`,
`RainDownpipesCheck`, `RainwaterDesign`, `RCIDesign`, `RejillasVentilation`,
`SanitaryDesign`, `WaterNetworkDesign`.

**Conclusión:** app OK (exit 0). www y docs quedan pendientes de rebuild con
la compuerta actual; hasta entonces `--target=www|docs` debe bloquearlos.
Ningún `dist*` local tiene `.map`, secretos ni tests: los 17 hallazgos son solo
de la regla de destino.

## Destinos obligados (mismo check antes de deploy)

El checker corre en CI pre-deploy en los tres destinos: en `.github/workflows/ci.yml`,
cada job de deploy ejecuta `node scripts/checkArtifacts.mjs <directorio>` tras su
step «Verify the artifact» y **antes** del step de deploy (Wrangler); un exit `1`
bloquea la publicación de ese artefacto. Los tres hosts publican vía
`scripts/separateArtefacts.mjs`, y los tres deben pasar el mismo check antes de
desplegar:

| Host | Directorio |
|---|---|
| www | `dist/` en CI (histórico por defecto; `dist-www/` con target explícito) |
| app | `dist-app/` |
| docs | `dist-docs/` |

Ningún destino se despliega con exit `1`: primero se elimina el artefacto
prohibido (o se corrige el build que lo generó) y se vuelve a correr.

> Pendiente en CI: `.github/workflows/ci.yml` hoy invoca el checker **sin**
> `--target`, así que la regla de editor privado solo actúa al correrlo a mano.
> Cablear `--target=www|app|docs` en cada job de deploy es un cambio de
> `ci.yml` pendiente de una ronda con ese terreno.

## Nota: ofuscación y WASM (futuro, no activado)

La ofuscación de JS y la compilación a WASM son **experimentales y futuras**
(etapas 8 y 11 del programa). No están activadas en esta etapa: la única
protección aplicada hoy es sourcemaps OFF + este checker de artefactos.
