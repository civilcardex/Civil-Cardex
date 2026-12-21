# Checklist preventivo de publicación por destino (www / app / docs)

Fecha: 2026-12-21. Qué revisar **antes** de publicar cada artefacto, con los comandos
exactos. Complementa `ARTIFACT_POLICY.md` (política), `IP_CLASSIFICATION.md` (qué es
privado en cada capa) y `AUTHORIZATION_REVIEW.md` (autorización server-side).

## Estado de partida (leer antes de bloquear un deploy)

- **Los `dist*` locales son anteriores a la compuerta de `src/App.tsx`** (cambios sin
  commitear). Si `dist`/`dist-docs` muestran chunks del editor, es **dato viejo, no una
  regresión**: hay que re-verificar con un build fresco por target
  (`security/ARTIFACT_POLICY.md:57-79`, `security/IP_CLASSIFICATION.md:49-57`).
- **En CI el checker corre hoy SIN `--target`** en los 3 deploys
  (`.github/workflows/ci.yml:246,305,363`): la regla de editor privado solo actúa al
  correrlo a mano. Cablear `--target` es un cambio pendiente de una ronda con terreno
  `ci.yml` (`security/ARTIFACT_POLICY.md:99-102`). Hasta entonces, el paso manual con
  `--target` es **obligatorio** para www/docs.
- Sourcemaps OFF verificado: `vite.config.js:39` (`sourcemap: false`).

## Destinos

| Destino | Build | Directorio | Qué DEBE contener | Qué DEBE faltar |
|---|---|---|---|---|
| **www** | `npm run build` (sin `VITE_SITE_TARGET`) | `dist/` | `index.html`, `_headers`, `_redirects`, `robots.txt`, sitemap de www sin categorías flow/manager de docs (`.github/workflows/ci.yml:237-240`) | Editor privado (marcadores/chunks), `flow/hidraulica.html` (`ci.yml:240`), `.map`, `.env*`, `*.pem/*.key/*.p12`, tests, `node_modules`, `__tests__` |
| **app** | `$env:VITE_SITE_TARGET='app'; npm run build` | `dist-app/` | `index.html`, `_headers`; el árbol de editores privados **sí** es legítimo aquí (`src/App.tsx:22`, `IP_CLASSIFICATION.md:11-22`) | `.map`, `.env*`, claves privadas, tests, `node_modules`, `__tests__`; **jamás** la service-role key (la anon key es pública por diseño) |
| **docs** | `$env:VITE_SITE_TARGET='docs'; npm run build` | `dist-docs/` | `index.html`, `_headers`; sitemap con **18** `<loc>` y canónica de docs (`.github/workflows/ci.yml:356-361`) | Editor privado, `pricing.html` (`ci.yml:361`), `.map`, secretos, tests, `node_modules`, `__tests__` |

La compuerta es `incluirPrivadas = import.meta.env.DEV || import.meta.env.VITE_SITE_TARGET === 'app'`
(`src/App.tsx:22`): en www/docs las rutas privadas caen a `RutaPrivadaFueraDeApp`
(`src/App.tsx:23-30,143-147`). Publicar un artefacto con el target equivocado lo invalida
aunque el checker pase: **el directorio debe venir del build de SU target**
(`scripts/separateArtefacts.mjs:16,24-27`).

## Marcadores del editor privado (verificados)

`MARCADORES_EDITOR_PRIVADO` en `scripts/checkArtifacts.mjs:21`:

| Marcador | Origen | ¿Presente en `dist*` locales? | ¿Se usa? |
|---|---|---|---|
| `WorkAreaCivilFlowPage` | `src/App.tsx:143` (lazy tras la compuerta) | Sí: string del mapa de precarga `__vite__mapDeps` del índice y de los chunks que lo referencian | Sí |
| `CivilFlowProviders` | `src/App.tsx:26` (lazy del árbol privado) | Sí: mapa de precarga y chunk propio `CivilFlowProviders-*.js` | Sí |
| `fc_planos_ramales` | `src/lib/database.types.ts` y `ramalTypes.ts` | No: ningún `dist*` local lo contiene | No (descartado) |

La comparación es `String(contenido).includes(marcador)`: **sensible a mayúsculas y a
coincidencia exacta** (`scripts/checkArtifacts.mjs:66-71`).

## Comandos exactos

PowerShell desde la raíz del repo:

```powershell
# www
npm run build
node scripts/checkArtifacts.mjs dist --target=www

# app (la variable persiste en la sesión: limpiarla después)
$env:VITE_SITE_TARGET='app'
npm run build
node scripts/checkArtifacts.mjs dist-app --target=app
Remove-Item Env:VITE_SITE_TARGET

# docs
$env:VITE_SITE_TARGET='docs'
npm run build
node scripts/checkArtifacts.mjs dist-docs --target=docs
Remove-Item Env:VITE_SITE_TARGET

# contratos del checker
node --test scripts/checkArtifacts.test.mjs
```

Códigos de salida (`scripts/checkArtifacts.mjs:7-9,110-152`): `0` limpio · `1` hay
prohibidos (los lista por stderr) · `2` directorio ausente/no es carpeta/target inválido.
`npm run build` es `node scripts/separateArtefacts.mjs` (`package.json:12`); en CI el
build oficial es `bun run build` (mismo script).

## Criterio de bloqueo

1. **Bloquea** cualquier `exit 1` o `exit 2` del checker para ese destino.
2. **Bloquea** publicar www/docs sin haber corrido el check manual con `--target`
   (mientras `ci.yml` no lo cablee).
3. **Bloquea** que el directorio no venga del build del target correcto (env equivocado).
4. **No bloquea por sí solo**, pero se investiga: un conteo de archivos muy distinto al
   histórico, o que `dist-app` **no** traiga los chunks del editor (señal de que el árbol
   privado se perdió por un cambio de rutas, no una fuga).
5. Nunca se “arregla” un `exit 1` borrando el archivo señalado sin entender por qué está:
   primero se corrige la compuerta o el build, después se vuelve a correr.

## Cobertura real del checker: qué detecta y qué NO

### Detecta

- **Reglas por ruta, siempre** (sin importar target): `*.map`; `.env*`/`*.pem`/`*.key`/`*.p12`;
  `*.test.*`/`*.spec.*`; segmento `__tests__` o `node_modules` en cualquier parte de la
  ruta (`scripts/checkArtifacts.mjs:56-63`).
- **Con `--target=www|docs`**: archivos JS bajo `assets/` cuyo contenido contenga alguno
  de los 2 marcadores del editor (`scripts/checkArtifacts.mjs:64-72`). Solo se leen
  contenidos en www/docs y solo de esos JS (`scripts/checkArtifacts.mjs:133-138`).

### NO detecta

1. **Un secreto renombrado dentro de un `.js`**: una API key, un JWT de service-role o un
   `pdl_live_apikey_...` embebido en un chunk no tiene firma de ruta ni se escanea por
   contenido de secretos.
2. **Un chunk del editor sin los marcadores conocidos**: si Vite renombra/mangling los
   strings o deja de emitir el mapa `__vite__mapDeps`, el chunk privado pasa. La lista son
   **2 strings fijos** y la comparación es exacta.
3. Marcadores en `index.html`, CSS, JSON, scripts inline o JS fuera de `assets/`
   (`esChunkJs` exige `assets/...js|mjs`, `scripts/checkArtifacts.mjs:24-26`).
4. **Sourcemaps inline** (`//# sourceMappingURL=data:...`) o un `.map` renombrado.
5. `node_modules` o tests **empaquetados dentro** de un chunk: solo se detectan por
   segmento de ruta o nombre de archivo, no por contenido.
6. Otros nombres de secretos: `secrets.json`, `config.production.json`, `*.pfx`,
   `*.jks`, `id_rsa`, `.npmrc`.
7. Contenido de binarios (`*.wasm`, `*.glb`): no se escanean.
8. En `--target=app` no hay regla de editor (es su destino legítimo) ni de otras rutas
   privadas.
9. Un marcador codificado o partido en concatenaciones (`'Work' + 'AreaCivilFlowPage'`)
   evade `includes`.

## Mejoras propuestas (baratas, NO implementadas en esta ronda)

1. **Cablear `--target=www|app|docs`** en los 3 steps de deploy de `ci.yml` (pendiente de
   ronda con ese terreno; es la mejora de mayor retorno).
2. Escanear **todo** `.js`/`.mjs` del artefacto (no solo `assets/`) y también
   `index.html` por marcadores.
3. Añadir marcadores de segunda capa (`WorkAreaCivilManagerPage`, `CatalogoMaestroPage`,
   `CompanyPage`, `ProfilePage`, `ViewerPage`) y/o afirmar que www/docs no contienen
   ningún chunk `CivilFlowProviders-*.js`.
4. Escaneo de secretos por contenido en `.js/.json/.html`: `pdl_live_apikey_`,
   `pdl_sdbx_apikey_`, `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, `sk_live_`,
   `whsec_`, `-----BEGIN (RSA )?PRIVATE KEY-----` y JWT largos.
5. Marcar sourcemaps inline (`sourceMappingURL=data:`) además de `*.map`.
6. Ampliar nombres prohibidos: `*.pfx`, `*.jks`, `id_rsa*`, `secrets*.json`, `.npmrc`.
7. Un test por regla nueva en `scripts/checkArtifacts.test.mjs` (ya cubre targets y CLI:
   `:81-140,173-220`).

## Procedimiento para regenerar los 3 destinos

Solo cuando el usuario autorice preparar el commit/push (regla del repo: nada se commitea
ni se pushea sin orden explícita):

1. `bun install --frozen-lockfile` (o `npm ci`) desde la raíz.
2. Confirmar que no haya `VITE_SITE_TARGET` en la sesión: `Remove-Item Env:VITE_SITE_TARGET -ErrorAction SilentlyContinue`.
3. Regenerar en orden www → app → docs con los comandos de arriba. Cada build debe
   terminar en su directorio (`dist`, `dist-app`, `dist-docs`).
4. Correr inmediatamente el check con `--target` de cada destino y `node --test scripts/checkArtifacts.test.mjs`.
5. Si un check falla: **detener** y reportar el chunk/marcador concreto. No commitear,
   no publicar, no borrar el archivo señalado sin diagnóstico.
6. Registrar en la nota de preparación del commit: exit de cada check, conteo de
   archivos de cada destino y fecha/hora del build.
7. Recién entonces, con la suite y los 3 checks en verde, sigue el flujo de commit/push.

## Coherencia con los estados documentados

| Estado | Fuente | ¿Contradice este checklist? |
|---|---|---|
| Sourcemaps OFF | `vite.config.js:39`; `security/ARTIFACT_POLICY.md:7-14` | No |
| Checker en los 3 deploys, hoy sin `--target` | `.github/workflows/ci.yml:246,305,363`; `security/ARTIFACT_POLICY.md:81-102` | No: se documenta el pendiente, no se da por hecho |
| Suscripciones DESHABILITADAS | `src/lib/subscriptions/catalog.ts:77`; `app_config` nace en `false` (`20260924000000_suscripciones.sql:27`) | No: el checklist aplica igual, con o sin suscripciones |
| 17 chunks de editor en `dist*` locales = dato viejo | `security/ARTIFACT_POLICY.md:57-79`; `security/IP_CLASSIFICATION.md:49-57` | No: se repite la advertencia |
| Marcadores `WorkAreaCivilFlowPage`/`CivilFlowProviders`; `fc_planos_ramales` descartado | `scripts/checkArtifacts.mjs:21`; `security/IP_CLASSIFICATION.md:41-47` | No |
