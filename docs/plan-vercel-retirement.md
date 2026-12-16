# Plan: retirar Vercel por completo

Fecha: 2026-12-16 · Migración a Cloudflare Pages ya ejecutada (ver `CLOUDFLARE_MIGRATION.md`).

## Objetivo

Que no quede ninguna dependencia — funcional, de CI, de tests, de textos ni de
configuración — del proyecto de Vercel. La app ya corre en Cloudflare Pages;
Vercel queda solo como rollback DNS hasta el 2026-12-23.

## Regla de oro (orden innegociable)

1. **Borrar el proyecto de Vercel es lo ÚLTIMO.** Es el punto sin retorno:
   desde ahí ya no existe rollback por DNS; el rollback pasa a ser redeployar
   la versión anterior en Pages.
2. Nada se commitea ni pushea sin orden explícita del usuario (regla del repo).
3. Las migraciones SQL aplicadas NO se editan, ni por un comentario.

## Puerta de entrada (paso 0 — todo debe ser cierto)

- [ ] Han pasado ≥7 días desde el cutover (no antes del **2026-12-23**).
- [ ] Usuario confirmó en `www`: login, un PDF, rotación 3D y correo Zoho
      (enviar y recibir).
- [ ] El job `deploy` con Wrangler corrió verde en un push real a `main`
      (secrets `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` en GitHub).
      Si el CI nuevo aún no desplegó, primero se activa el CI; recién después
      se retira Vercel.

## Inventario (grep `-i vercel` en todo el repo, 2026-12-16)

### A. Borrar

| Archivo | Acción |
|---|---|
| `vercel.json` | Borrar tras el paso 1 (los tests ya no lo importan). No tiene functions, crons ni rewrites externas: solo headers/redirects/rewrites ya duplicados en Pages. |

### B. Tests acoplados a `vercel.json` (re-apuntar a la fuente Pages)

| Archivo | Hoy | Re-apunte |
|---|---|---|
| `src/test/__tests__/cspStatic.test.ts:14-31` | Parsea `vercel.json > headers['/(.*)']` para la CSP HTTP y la compara con el `<meta>` de `index.html`. | Leer `public/_headers` y extraer el valor de `Content-Security-Policy` del bloque global. Misma comparación meta vs header (es la fuente real en producción). |
| `src/seo/__tests__/routeMeta.test.ts:2,33-35,88-102` | Importa `vercel.redirects` (formato `{source, destination, permanent}`). | Parsear `public/_redirects`: líneas no-comentario `origen destino estado`. Ojo: el splat Pages es `/aprende/* → /aprender/:splat` (no `:slug*`) y `permanent:true` pasa a ser estado `301`. Ajustar las 3 expectativas del test de Hunter/`/aprende`. |
| `e2e/csp.spec.ts:6,16` | Inyecta una CSP literal con `va.vercel-scripts.com`. | Quitar ese origen de `script-src`/`connect-src` de la literal y del comentario. |

### C. CSP de producción: quitar `va.vercel-scripts.com`

| Archivo | Dónde |
|---|---|
| `index.html:62` | Meta CSP: fuera de `script-src` y de `connect-src`. |
| `public/_headers:67` | Header CSP global: idem. Mantener ambas en sync (lo vigila `cspStatic`). |

Si antes del retiro se activa el beacon de Cloudflare Web Analytics, ese
origen se sustituye por `https://static.cloudflareinsights.com` (script-src) +
`https://cloudflareinsights.com` (connect-src) en el mismo gesto. Si no, fuera
y listo: hoy el loader es no-op y nada carga desde Vercel.

### D. Textos visibles (legales)

| Archivo | Cambio |
|---|---|
| `src/pages/PrivacyPage.tsx:76` | «Vercel (publicación del sitio)» → «Cloudflare (publicación del sitio, DNS y CDN)». |
| `src/pages/CookiesPage.tsx:44,51` | Reescribir el párrafo de analytics/alojamiento según el estado real del beacon: con beacon activo, «Cloudflare Web Analytics, sin cookies»; sin beacon, quitar la mención a analytics de terceros. Nunca dejar un hecho falso en texto legal. |

### E. Comentarios internos (solo nombran a Vercel; cero lógica)

- `index.html:37-62` — reescribir el bloque de rationale CSP: la fuente de
  verdad pasa a ser `public/_headers` (+ meta en sync); `frame-ancestors`/HSTS
  por header de Pages.
- `public/_headers:1` y `public/_redirects:1` — «espejo de vercel.json» →
  «fuente única» (ya no hay espejo).
- `public/scripts/analytics.js` — quitar la referencia al loader anterior.
- `src/App.tsx:53` — «En producción lo hace vercel.json» → `_redirects`.
- `src/components/CookieBanner.tsx:7` — comentario analytics (va con D).
- `src/components/help/VideoTutorial.tsx:4` — «index.html + vercel.json» → «index.html + _headers».
- `vite.config.js:14` — «index.html + vercel.json» → «index.html + _headers».
- `scripts/prerender.mjs:4,187,222` — «build rojo en Vercel» → «build rojo»;
  la nota de URL plana se mantiene sin nombrar plataforma.
- `supabase/functions/_shared/payment_utils.ts:42` — ejemplo de preview
  `*.vercel.app` → `*.pages.dev`.
- `supabase/functions/deno.json:3` — quitar «no afecta a Vercel» del comentario.
- `.env.example:20,23` — ejemplo de preview → `civilcardex.pages.dev`.

### F. Documentación viva del repo

| Archivo | Cambio |
|---|---|
| `AGENTS.md:106` | «`VITE_SUSCRIPCIONES=true` en Vercel + redeploy» → «…en el build de CI que despliega a Cloudflare Pages». |
| `AGENTS.md:129,136-154` | Sección de security headers: `vercel.json` → `public/_headers` como origen; la tabla de headers cambia su columna a «public/_headers»; quitar «Vercel» de la lista de CDN de ejemplo. |
| `ARCHITECTURE.md:16,97,105,108` | Fila Deploy → «Cloudflare Pages (direct upload por Wrangler desde CI)»; CSP sincronizada `index.html` + `_headers`; diagrama y párrafo de deploy reescritos a wrangler. |
| `PROJECT_MAP.md:15,29,33` | Deploy → Pages; borrar la fila de `vercel.json`; CI «deploy Vercel» → «deploy Pages (Wrangler)». |
| `CLOUDFLARE_MIGRATION.md` | No reescribir: es el registro del plan. Al cerrar, marcar la retirada como hecha en su sección de estado. |

### G. Intocables (residual aceptado)

- `supabase/migrations/20260924000000_suscripciones.sql:11` — comentario en
  migración aplicada; jamás se edita historia migrada.
- `package-lock.json` — sin paquetes `@vercel/*` (verificado: `package.json`
  no tiene ninguno); nada que purgar.

### H. Fuera del repo (dashboards)

| Dónde | Acción | Cuándo |
|---|---|---|
| GitHub → Secrets | Borrar `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. | Tras un push verde con Wrangler (paso 0). |
| Cloudflare → DNS | Borrar el TXT `_vercel.civilcardex.com` (verificación de dominio Vercel, ya inútil). | Paso 6. |
| Vercel dashboard | **Checklist previa a borrar** (15 min): listar env vars del proyecto y confirmar que sus equivalentes `VITE_*` viven en GitHub secrets; listar dominios (incluido cualquier `*.vercel.app`); anotar último deployment bueno; revisar integraciones (GitHub estaba apagada en `vercel.json`). | Paso 7. |
| Vercel dashboard | Borrar el proyecto. Revocar cualquier token personal asociado. Si hubiera plan pagado, cancelarlo. | **Paso 7, último.** |

## Secuencia de ejecución

**Paso 0 — Puerta.** Verificar la checklist de arriba. Sin esto, no se toca nada.

**Paso 1 — Tests re-apuntados (B).** Re-escribir las tres fuentes de verdad en
los tests (`_headers`, `_redirects`, literal e2e) SIN borrar aún
`vercel.json`. Correr: `cspStatic`, `routeMeta`, e2e `csp.spec` si aplica.
Verde = la red de seguridad ya no depende de Vercel.

**Paso 2 — Limpieza repo (C + D + E + F).** CSP sin `va.vercel-scripts.com`
en `index.html` + `_headers`; textos legales; comentarios; docs vivas.
`grep -ri vercel` (excluyendo `node_modules`, `dist*`, `graphify-out`, `.git`)
debe quedar solo con: migraciones históricas (G), `CLOUDFLARE_MIGRATION.md` y
este plan.

**Paso 3 — Build + deploy manual + verificación en vivo.**
`npm run build` → deploy Wrangler a Pages → con curl: `www/login` 200,
`Content-Security-Policy` sin `va.vercel-scripts.com`, HSTS presente,
`/aprende` redirige permanente, `/aprender/metodo-hunter` 200. Abrir `www` en
navegador: consola sin violaciones CSP (ojo Paddle checkout y pdf.js/WASM).

**Paso 4 — Borrar `vercel.json` (A).** Suite afectada + typecheck en verde
(sin el import, `routeMeta.test.ts` debe compilar). Recién aquí el archivo sale.

**Paso 5 — Commit/push (solo con orden del usuario).** Todo lo anterior viaja
junto en el working tree acumulado. Verificar el run de CI completo en verde
con el job `deploy` de Wrangler ya activo.

**Paso 6 — Cloudflare.** Borrar TXT `_vercel`. Confirmar que nada más en la
zona referencia a Vercel (`www`/raíz ya apuntan a `civilcardex.pages.dev`).

**Paso 7 — Vercel dashboard (PUNTO SIN RETORNO).** Checklist H completa →
borrar proyecto → revocar tokens → cancelar plan si aplica. Desde aquí,
rollback = redeploy de la versión anterior en Pages (el workflow de Fase 5),
no DNS.

## Verificación final (checklist de cierre)

- [ ] `grep -ri vercel .` limpio salvo G + `CLOUDFLARE_MIGRATION.md` + este plan.
- [ ] Tests afectados verdes: `cspStatic`, `routeMeta`, typecheck.
- [ ] Build verde 42/42 prerender; deploy Pages desde CI verde.
- [ ] En vivo: CSP sin `va.vercel-scripts.com`, redirects permanentes OK,
      login/PDF/3D OK, correo Zoho OK.
- [ ] GitHub sin secrets `VERCEL_*`; Cloudflare sin TXT `_vercel`.
- [ ] Proyecto Vercel borrado; sin cargos en la cuenta.
- [ ] `CLOUDFLARE_MIGRATION.md` marcado como cerrado.

## Riesgos

- **CSP mal editada** rompe Paddle (checkout) o pdf.js (WASM): por eso el
  paso 1 re-apunta el guardián ANTES de tocar la política, y el paso 3
  verifica en vivo con consola abierta.
- **CI aún en Vercel en el commit remoto**: hasta el paso 5, un push a `main`
  sin estos cambios desplegaría a un Vercel invisible. No pushear parcial.
- **Token de Cloudflare expira** (~90 días): renovarlo antes pone en riesgo
  el deploy, no el sitio servido. Incluido en la rutina, no en este plan.
- **Dashboard de Vercel con algo manual** (env var no versionada, dominio
  extra): por eso la checklist del paso 7 se hace ANTES de borrar, con el
  proyecto aún recuperable.
