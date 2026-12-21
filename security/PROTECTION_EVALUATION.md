# Evaluación de protección selectiva (C08)

Fecha: 2026-12-21. Alcance: qué herramientas de protección del código propio
están **realmente disponibles ya instaladas** en este repo, qué puede hacer
cada una y cuál se probó en el piloto (`security/pilot/`, C09). No se instaló
nada nuevo: el inventario sale de `node_modules/*/package.json` (versión y
licencia leídas de cada paquete).

Principio (ya fijado en `IP_CLASSIFICATION.md`): minificar/ofuscar sube el
costo de copia, no crea secreto absoluto. Frente a sourcemaps OFF +
`checkArtifacts`, la capa extra solo vale si no rompe la app (paridad) y no
complica el build.

## Inventario real de herramientas

Footprint = tamaño en disco del paquete dentro de `node_modules` (medido con
`Get-ChildItem -Recurse | Measure-Object Length`).

| Herramienta | Versión real | Licencia | Vía de uso | Compatible Vite/CSP | Mangle de propiedades | Tamaño (footprint) | Veredicto |
|---|---|---|---|---|---|---|---|
| `rolldown` (+ `@rolldown/binding-win32-x64-msvc`) | 1.5.1 | MIT | `rolldown/utils`: `minifySync`, `transformSync`; es el bundler de Vite 8 | Sí: es el bundler de Vite 8.4.4 (`rolldown ~1.5.0`) y corre en build, sin cambio de CSP | **Sí**: `mangleProps: { include, exclude, reserved, quoted, cache }` | 1.047 KiB + 26.931 KiB del binding | **Única herramienta de minificación JS disponible: usada en el piloto** |
| `lightningcss` | 1.33.0 | MPL-2.0 | Minificador de CSS de Vite | Sí (build), pero solo CSS | No (CSS, no JS) | 502 KiB | No protege JS: descartada |
| `wabt` | 1.0.37 | Apache-2.0 | `wasm:geometry` (`buildAndCheck.mjs`): WAT → WASM | Sí: WASM ya permitido por CSP (`'wasm-unsafe-eval'`) | No (compilador WAT, no minificador JS) | 6.953 KiB | Complementaria (mover código a WASM), no es minificador |
| `vite` | 8.4.4 | MIT | Build (`vite build`) | Sí: es el build | Hereda oxc de rolldown; se configuraría en `vite.config.js` (fuera del alcance de esta ronda) | 2.551 KiB | El camino de producción, pero su config no se tocó aquí |
| `@vitejs/plugin-react` | 6.1.2 | MIT | Plugin React de Vite | Sí | No | — | Irrelevante para protección |

**No instaladas** (verificado: no existe su `package.json` en `node_modules`):
`terser`, `esbuild`, `javascript-obfuscator`, `@rollup/plugin-terser`,
`uglify-js`, `@swc/core`, `oxc-minify` como paquete suelto. No se instalan en
esta ronda; si se quisiera una de ellas, la licencia se verifica al instalar.

Conclusión del inventario: la única vía real de minificado/mangle de JS hoy es
**oxc a través de la API pública de rolldown** (`rolldown/utils`), que es
exactamente la que el piloto usó. `lightningcss` solo aplica a CSS y `wabt` es
la vía WASM, no una ofuscación de JS.

## Piloto C09 (`security/pilot/`)

Módulo elegido: `hunterCurve.ts` (`src/modules/civilflow/utils/hunterCurve.ts`),
puro, estable y sin imports. Se copió a `security/pilot/src/` (hash SHA-256
idéntico al original); `src/` no se tocó.

Pipeline (`buildPilot.mjs`): `transformSync(..., { lang: 'ts' })` →
`minifySync(..., { module: true, compress: true, mangle: { toplevel: true },
mangleProps: { include: /^_/ } })`.

| Métrica | Resultado real |
|---|---|
| Bytes antes | 1.496 B (TS con JSDoc) |
| Bytes después | 149 B (`out/hunterCurve.min.js`) |
| Reducción | 90,0 % |
| Build (mediana de 9 corridas) | 0,10 ms |
| Paridad (`parity.mjs`, 10.000 entradas deterministas) | max abs diff **0** en `hunterCurva` y `hunterQ`; 0 divergencias exactas |

Salida protegida:

```js
export function hunterCurva(e){return e<=0?0:e<240?.1163*e**.6875:.074*e**.7504}export function hunterQ(e){return Math.round(hunterCurva(e)*1e3)/1e3}
```

Honestidad sobre `mangleProps`: este módulo no tiene propiedades de objeto, así
que el paso es inocuo aquí (mismo código con o sin él). Su valor aparece en
módulos con formas privadas de objeto (`{ leq, dp, unk, det }`, `_tribReversed`),
donde `include`/`exclude`/`reserved` permiten manglear solo lo propio y reservar
globales (`Math`, `length`, APIs del DOM). Para varios módulos hace falta pasar
un `cache` compartido (la propia API documenta que mantiene el mapeo estable).

El minificado por sí solo NO impide leer la fórmula: `240` y los coeficientes
siguen visibles. Lo que de verdad encarece la copia es mover el núcleo a WASM
(vía `wabt`) o a servidor; el minificado es higiene de build, no secreto.

## Veredicto de ofuscación (Ronda 1 C, 2026-12-21)

**Decisión: el minificado oxc ya instalado (rolldown 1.5.1, MIT, vía
`rolldown/utils`) es el baseline de protección del build de app. No se
adopta ninguna capa adicional de ofuscación en esta ronda: `javascript-obfuscator`
no está instalado (verificado: sin `package.json` en `node_modules`) y su
licencia queda pendiente de verificar al instalar, igual que `terser` y
`esbuild`. Nada nuevo se instaló.**

### Qué da el baseline y qué NO da

| Capa | Qué hace | Qué NO hace |
|---|---|---|
| oxc minify (`transformSync` + `minifySync` con `mangle: { toplevel: true }`, `mangleProps: { include: /^_/ }`) | Reduce `hunterCurve.ts` de 1.496 B a 149 B (−90,0 %, medido en el piloto C09) con paridad exacta (diff 0 en 10.000 entradas) | **No oculta las fórmulas**: en la salida del piloto siguen legibles el quiebre `240` y los coeficientes `0.1163`/`0.6875`/`0.074`/`0.7504` (ver salida en la sección del piloto). Solo sube el costo de copia, no crea secreto |
| `javascript-obfuscator` (string-array, control-flow flattening, dead-code) — **no instalado** | Sería la capa que de verdad encarece la lectura de las constantes y del flujo | Exige instalación + verificación de licencia (pendiente) y de paridad sobre cada módulo; sin eso no se adopta |

### Política propuesta (selectiva, solo en el build de app)

Proteger **solo** los módulos propietarios listados abajo, y **nunca**
`www`/`docs` (ya sin editor por la compuerta `incluirPrivadas` de
`src/App.tsx:22`; ofuscarlos no aportaría nada y ensuciaría el contenido
público deliberado de learn/docs):

| Módulo | Ruta | Por qué entra |
|---|---|---|
| `hunterCurve` | `src/modules/civilflow/utils/hunterCurve.ts` | Única copia de la fórmula Hunter de toda la app |
| Caudales | `src/modules/civilflow/utils/calcSanitaryCore.ts` (`caudalHunterLPS`, `diametroManning`, Manning a tubo lleno) y sus equivalentes de agua | Coeficientes y guardias propios del cálculo |
| `connectedRows*` | `src/modules/civilflow/utils/rci/extractNetwork/connectedRows.ts` + `connectedRowsGeometry.ts`, `connectedRowsEdges.ts`, `connectedRowsNames.ts`, `connectedRowsDerivDist.ts`, `connectedRowsRemoteKey.ts` | Lógica de extracción de filas RCI (import estático desde `pipeline.ts:13`) |

La selección se hace a nivel de módulo hoja con `cache` compartido de
`mangleProps` (documentado en el piloto), no sobre el bundle entero.

### Riesgos de rotura documentados (por qué no ofuscación global)

- **`Intl`**: verificado — hay 6 sitios con `Intl.*` en `src/` (`CompanyPage`,
  `moduleData`, `LearnIndexPage`, `subscriptionsService`, `PaymentHistory`,
  `catalog`) y **ninguno** en los módulos listados arriba. Un mangle de
  propiedades global sobre el bundle tocaría nombres de API `Intl` y claves de
  opciones de formato (`timeZone`, `locale`); la política selectiva lo evita.
- **Regex**: `connectedRowsGeometry.ts:67` usa literales `/rociador/i` y
  `/NF/`. Oxc no renombra dentro de un literal regex (semántica preservada),
  pero las transformaciones de un ofuscador tipo string-array/control-flow
  son la clase de riesgo sobre regex con estado (`lastIndex` en regex
  globales) y sobre la lógica de splitting que depende de ellas: cualquier
  adopción futura exige primero los tests de `connectedRows*` en verde.
- **Dynamic import**: el entry y los loaders usan `import()` dinámico
  (`src/App.tsx` lazy routes, `src/utils/exportLoaders.ts`, `threeStage.ts`,
  `lazyPdfjs.ts`, `paddleCheckout.ts`): ofuscar chunks/loaders puede romper
  el grafo de chunks de Vite y el mapa de precarga `__vite__mapDeps`. Los
  módulos listados se importan estáticamente (`calcSanitaryCore.ts:10`,
  `pipeline.ts:13`), así que protegerlos como hojas no toca ese grafo.
  Nunca se ofusca un entry, un loader ni un chunk con `import()`.

**Consecuencia práctica:** con el baseline oxc + sourcemaps OFF +
`checkArtifacts`, la fórmula Hunter sigue siendo recuperable con esfuerzo
(los coeficientes quedan en el bundle). La única vía que de verdad encarece
la copia sin ofuscador es mover el núcleo a WASM (piloto C14 en
`wasm/geometry/hydraulic.wat`, ver su `README.md`) o a servidor (RPCs ya
existentes); el minificado queda como higiene de build, no como secreto.

## Reproducir

```powershell
node security/pilot/buildPilot.mjs   # regenera out/ y mide bytes/tiempo
bun security/pilot/parity.mjs        # 10.000 entradas: exige diff 0
```
