## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, invoke the `skill` tool with `skill: "graphify"` before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- Run `graphify update .` and `npm run build` **only when preparing a commit/push or running the `/super-commit` command** (with an explicit user order to commit/push, after the last code edit) — never at the end of each task/block.

## Bun (gestor de paquetes)

- Instala y ejecuta scripts Bun: `bun install --frozen-lockfile`, `bun run <script>`. El gate de tipos es el checker nativo `bun check` (12,7 s vs 29,4 s de `tsc` 5.9.3 sobre el mismo árbol, ambos limpios al migrar); el script integral es `bun run validate`. El formato es `bun fmt` (lee `.prettierrc`/`.prettierignore`; salida byte-idéntica a Prettier verificada al migrar y paquete retirado de devDependencies). El lint es `bun lint --no-script` (lee `eslint.config.js` tal cual, overrides incluidos; paridad con ESLint verificada con sondas al migrar — mismos hallazgos, 2,3 s vs 60,6 s —; las dependencias ESLint/plugin permanecen porque la config las importa y las 31 reglas jsx-a11y corren en JS). Las suites puras con paridad probada (manifiesto `scripts/bunTests.txt`) corren con `bun run test:bun` — `bun test --parallel` (aislamiento por archivo como Vitest; sin `--parallel` hay contaminación entre suites, medido: 80 fallos fantasma) vía el preload de `bunfig.toml` que registra el módulo `vitest` sobre `bun:test`. Vitest conserva la cobertura oficial en main; el selector de PR reparte esas suites a Bun y degrada a Vitest si Bun no arranca. `bundle:budget` corre con Bun (paridad Node verificada, incluido el caso sobre-presupuesto); el resto de scripts críticos (schema gate, build/prerender, selector) sigue en Node porque derivan hijos de `process.execPath`. El build oficial sigue en Vite (`bun run build` = Vite + prerender SSR): el `bun build` experimental muere en el entry — los assets absolutos de `public/` referenciados desde el HTML no resuelven y los imports `?url` del worker de pdf.js no existen en Bun —; no cablearlo a CI sin resolver eso más la equivalencia de artefactos (splitting vendor-supabase, PostCSS/Tailwind, `_headers`/`_redirects` por target). Lockfile único: `bun.lock` (el histórico `package-lock.json` se retiró en 2026-12; Dependabot intentaba actualizarlo y fallaba por la convivencia de locks). `typecheck` requiere Bun en PATH aunque se lance con npm.
- Node 22 sigue siendo el runtime de build y de los CLI externos en CI (wrangler/deno/playwright vía `npx`); no sustituirlos por `bunx` sin verificar.

## Mapa y arquitectura del repo

- `PROJECT_MAP.md` — dónde vive cada cosa (por CARPETA). **Regla: carpeta nueva o eliminada → 1 línea allí en la misma ronda.**
- `ARCHITECTURE.md` — cómo funciona (capas, flujos de persistencia/concurrencia, doctrina de cálculo, visores 3D, CI).
- **Tipos de BD**: `src/lib/database.types.ts` es GENERADO (desde las migraciones). **Migración nueva → `node scripts/genDbTypes.mjs`** en la misma ronda.
- **Versión de esquema (gate de deploy)**: toda migración nueva debe redefinir `public.deployment_schema_version()` con su propio prefijo de 14 dígitos — es la verdad que `scripts/schemaGate.mjs` compara antes de desplegar, sin números hardcoded en `.github/workflows/ci.yml`.
- Este archivo es la guía viva de REGLAS — no duplicar su contenido en los otros dos.

## Git: NADA se commitea ni pushea sin orden explícita del usuario

- PROHIBIDO `git commit` y `git push` hasta que el usuario lo pida («commit», «pushea», «sube», «cierra la ronda»…). El working tree queda con los cambios preparados para su revisión.
- Al terminar cada tarea, aplica las comprobaciones de la columna «Durante la tarea» y reporta qué queda pendiente de commitear.
- Esto manda sobre cualquier flujo anterior (commits por bloque, push con CI→deploy): sin orden, ni commit ni push.

## Verificaciones locales y CI antes de publicar

Aplica todas las filas que correspondan al alcance del cambio. `graphify update .` y `npm run build` se corren **solo al preparar el commit/push o al ejecutar `/super-commit`** (con orden explícita del usuario), no al terminar cada tarea; durante la tarea corren solo los tests afectados (y lint/typecheck solo si hace falta diagnosticar).

| Cambio | Durante la tarea | Al preparar el commit |
| --- | --- | --- |
| Documentación | Revisar el diff y comprobar que el texto concuerde con el flujo real. | Revisar el diff que se va a commitear. |
| Texto, estilos o ajustes visuales pequeños | Revisar la pantalla afectada. | Ejecutar ESLint sobre los archivos `.ts` o `.tsx` modificados, si aplica. |
| Lógica, cálculos, tipos o tests | Ejecutar los tests afectados y los de sus consumidores directos. | Si cambia TypeScript, ejecutar `npm run typecheck`. Si cambian tests de Playwright, ejecutar también `npm run typecheck:e2e`. Ejecutar ESLint sobre los archivos modificados que cubre su configuración. |
| Rutas, dependencias o configuración de compilación | Ejecutar las pruebas enfocadas que correspondan. | Ejecutar `npm run typecheck`, ESLint sobre los archivos modificados que cubre su configuración y `npm run build`. Comprobar el prerender de las rutas públicas afectadas, si aplica. |

Reserva la suite completa en local para auditorías, preparaciones de una publicación o peticiones explícitas del usuario.

En GitHub Actions, `.github/workflows/ci.yml` ejecuta typecheck, lint global y build en cada pull request y push a `main`. Vitest ejecuta los tests relacionados en el pull request y la suite completa con cobertura en `main`. El despliegue de producción requiere que pasen los jobs `ci` y `e2e`.

## JSDoc standard (corto + ejemplo + ameno)
- 1-3 lines: WHAT it does (plain words, no jargon) + WHY it matters + one concrete example. Numbers carry units/range. `@param/@returns` only on pure utils. Delete obvious JSDoc (getters, one-line predicates like `esCaja`). Comments only — never change logic in a JSDoc pass.
- Tone: friendly to a NEW programmer. Name the domain idea in simple words before the technical term. Ej: "Reparte la carga de aparatos (quién alimenta a quién) entre ramales de agua fría" beats "Propaga carga por aristas".
- Template: `/** Suma UC (Unidades de Consumo, o sea cuántos aparatos sirve) de un tramo af (Agua Fría). Ej: RAF1 con 2 lavamanos -> 4 UC. */`
- Sigla rule (no exceptions): every acronym expanded in parentheses on first use per block, even if long.

### Sigla glossary (expand inline per block)
- Redes: `af` (Agua Fria), `ac` (Agua Caliente), `san` (Sanitaria), `ll` (Lluvias), `gas` (Gas), `vent` (Ventilacion), `rci` (Red Contra Incendio), `ep` (Equipo de Presion), `bom` (Bomba).
- Carga: `UC (Unidades de Consumo)`, `UD (Unidades de Desague)`, `Q (Caudal)`, `Hunter (metodo de probabilidad de uso simultaneo)`, `Manning (formula de flujo en tuberia)`, `Froude (numero adimensional de regimen)`, `Wyly-Eaton (formula de ventilacion sanitaria)`, `Renouard (formula de perdida en gas)`.
- Normas: `NTC (Norma Tecnica Colombiana)`, `RAS (Reglamento de Agua y Saneamiento)`, `NSR (Norma Sismo Resistente)`.
- Motor CAD: `XFG (fantasma entrepisos)`, `LD_ (ramal desvio entrepisos)`, `scaleM (escala metros por pixel)`, `mergesFrom (genealogia del split: anfitrion + entrantes)`, `recibeDeIds/alimentaIds (ramales que llegan/salen del bajante)`, `_tribReversed (flag de flujo invertido en tributario)`, `npt (nivel de piso topografico)`, `NETS (catalogo de redes del motor)`.

## Nombres de archivo: inglés por fuera, dominio en español

Los ARCHIVOS y CARPETAS se nombran en **inglés**, con una excepción: las palabras del **vocabulario de dominio** —las que el usuario necesita para entender el sistema— **se dejan en español**. Son objetos del sistema, no palabras de la interfaz.

- **Se traducen**: red→network · canal→channel · presión→pressure · bomba→pump · caudal→flow · cota→dimension · equipo→equipment · y las genéricas (cálculo, ayuda, guía, carga, memoria→report, proyecto, tabla, sección, tarjeta, uso, estilos, fila, datos, navegación, complejidad, portada→hero, modal, foco, diálogo, guardado→save).
- **NO se traducen** (quedan en español): bajante · montante · ramal · tributario · tramo · caja · rejilla · nodo · acometida · aparato · ldesvio · y los códigos de red (af, ac, san, ll, gas, rci, vent, ep, bom).

Convención resultante (mixta, como el repo original): `bajanteRules.ts` · `upMontante.ts` · `bajanteAssociationClear.ts` · `useCrudTable.ts` · `pumpAssociation.ts` · `channelGeometry.ts` · `publicNetwork.ts` · `sanReport.ts`.

Reglas de la operación (ronda 2026-10-21, 718 archivos movidos):
- Se traduce el NOMBRE, **nunca se restaura contenido de la historia**: los archivos se mueven (`git mv`) y solo se reescriben las rutas de import y las rutas fijadas (guard de arquitectura, baseline de complejidad, eslint, scripts, docs).
- Identificadores, comentarios y textos de UI **siguen en español** (el glosario de siglas de arriba).
- Al rehacer un renombrado: `git show --name-status --find-renames <commit>` da el mapa, pero hay que **resolver cadenas** (un archivo renombrado dos veces vuelve a su nombre original) y resolver los imports **sin extensión** (`'./complejidad'`) contra el mapa, no contra el disco (el nombre viejo ya no existe).
- **REGLA PERMANENTE (2026-11-12): todo archivo/carpeta NUEVO se crea ya con este convenio** — nombre en inglés salvo palabras de dominio. Si un archivo sale con nombre español genérico (p. ej. `bombas.ts`, `filas.ts`, `pasoRiesgo.tsx`), se traduce AL CREARLO, no en una ronda posterior. Barrido rápido al cerrar una tarea: `git status` y cualquier basename español no-dominio se corrige en el momento (`git mv` + imports).

## Suscripciones por módulo (IMPLEMENTADAS PERO DESHABILITADAS)

Suscripción por módulo (solo `flow` y `manage` en catálogo) con **Paddle Billing** y **vencimiento manual** (se paga 1 mes / 6 meses / 1 año por adelantado; la verdad de vigencia es `app_vigencia_tramos` desde `20261203000004` — cada período comprado es una fila — y `app_suscripciones` quedó como PROYECCIÓN de los tramos, sin cambios de contrato; no hay cron ni cobro automático). Precios LISTA por módulo en centavos USD: mensual 2500 ($25.00), semestral 15000 ($150.00 = 6× mensual), anual 30000 ($300.00 = 12×). Descuentos: base por periodo (mensual 0% / semestral 10% / anual 15%) + 10% acumulativo por módulo adicional (2 módulos anual = −25% → $450). La VERDAD de precios es `app_precios` en BD (RPC `obtener_catalogo` los sirve al cliente vía `sincronizarPreciosBd` — cambiar precio = UPDATE en SQL Editor, sin deploy); los literales de `catalog.ts` y `_shared/pricing.ts` son fallback (el test de paridad fue eliminado — revisar a mano si cambian).

Apagado en DOS niveles — con ambos off, la app se comporta exactamente como antes (nadie se bloquea):

1. **Cliente**: `VITE_SUSCRIPCIONES !== 'true'` (default off). Sin gating en rutas, perfil ni ModulePage; PricingPage muestra la página de marketing; no se invoca ninguna edge function.
2. **BD**: `app_config('suscripciones_activas', false)`. `public.acceso_modulo(uid, modulo)` devuelve `true` para todos con el flag apagado; con él encendido exige fila vigente. Este flag gobierna el check dentro del RPC `save_proyecto` (flow) y la política INSERT de `cm_proyectos` (manage).

### Piezas
- Migraciones: `20260924000000_suscripciones.sql` (tablas + funciones `suscripciones_habilitadas`/`acceso_modulo`/`activar_suscripciones`; candados en `save_proyecto` y policy `cm_proyectos_propietario_insertar`) · `20260924000001_suscripciones_race_y_uso.sql` (FOR UPDATE + rowcount) · `20260924000002_revokes_impl.sql` · `20260928000003_precios_bd_y_cota.sql` (`app_precios` + `obtener_catalogo`) · `20260928000004_rename_familia_suscripciones.sql` (cf_* → app_*) · `20261001000000_semestral_descuentos.sql` (semestral + descuentos acumulativos) · `20261002000001_usd_lemon.sql` (precios USD, moneda 'USD', columna de transacción → `txn_id`) · `20261006000000_pago_edge_hardening.sql` (`registrar_intencion_pago`: advisory lock + cap 5/h, service_role; grant de `suscripciones_habilitadas` a service_role) · `20261015000000_drop_intenciones_recientes.sql` (huérfana Wompi fuera) · `20261023000000_pago_en_revision.sql` (estado `'revision'` para monto insuficiente) · `20261203000002_candado_vigencia.sql` (vigencia también para el PROPIETARIO en las 5 escrituras que solo comprobaban propiedad — `save_aparatos_proyecto`, `cm_save_economia_proyecto`, `cm_confirmar_economia`, `cm_asignar_pais_proyecto` y `save_proyecto(text,text)`, que NO delega: escribe directo — más las 3 policies owner de `plan_pdfs`; el guard va SIEMPRE después del de propiedad para no cambiar los errores del ajeno; la LECTURA/exportación NO se restringe al vencer: política de producto; contratos en `supabase/tests/vigenciaEscrituraContracts.test.mjs`) · `20261203000003_ordenes_recuperables.sql` (ronda pagos: estado `'anulada'`, `app_webhook_eventos` + `registrar_evento_webhook`, sellado de `paddle_entorno` al insertar la orden y candado de entorno en `confirmar_pago_paddle`, portal por titular en `app_paddle_customers.user_id`, `cerrar_avisos_agotados`) · `20261203000004_vigencia_tramos.sql` (TRAMOS: `app_vigencia_tramos` — fila por período comprado — + `cupo_efectivo_en` + `miembro_tiene_asiento` + auxiliar compartida `activar_modulo_tramos` + `registrar_venta_manual`; `activar_suscripciones(text,text)` misma firma pero infiere compra/renovación y crea tramos; el titular OCUPA 1 puesto y los miembros entran por orden de asignación cuando el cupo baja; entorno de pagos `app_config.valor_texto='entorno_pagos'` — un tramo sandbox NO da acceso en producción; backfill informativo con estado `'historico'` NO reconstruye acumulaciones; contratos en `supabase/tests/vigenciaTramosContracts.test.mjs`) · `20261204000001_reserva_creacion.sql` (RESERVA de la creación de la transacción: `app_pagos.creacion_estado/creacion_en/creacion_detalle` + `reservar_creacion_transaccion`/`vincular_creacion_orden`/`liberar_creacion_orden` solo service_role; dos checkouts paralelos de la misma orden ya no crean dos transacciones Paddle) · `20261204000002_alcance_aceptado.sql` (ALCANCE: `app_pagos.alcance` jsonb sellado por el edge con cupo/fecha/fin/importe aceptados; `activar_suscripciones` valida TODOS los módulos antes de aplicar y usa lo guardado; incompatible → `revision` con `alcance_incompatible:<módulo>:<motivo>` sin tramos) · `20261204000003_reversion_contracargo.sql` (`registrar_ajuste_pago`: tras revertir un contracargo la orden vuelve a `aprobado` si no había otra revisión independiente) · `20261207000000_ajustes_pendientes.sql` (`registrar_ajuste_pago`: un ajuste sin orden vinculada queda `pendiente` y `reprocesar_ajustes_pendientes` lo aplica; el estado efectivo se recalcula por `occurred_at`: la reversión solo deshace el contracargo vigente más reciente y un reembolso total vigente conserva su efecto; contratos en `supabase/tests/ajustesPagosContracts.test.mjs`).
- Edge functions (ESCRITAS, falta deploy): `crear-checkout` (gated por `suscripciones_habilitadas`; precios server-side desde `app_precios` — FAIL-CLOSED si la lectura falla; `venta_manual` a 25+ puestos; inserta la fila pendiente vía RPC `registrar_intencion_pago` con el ALCANCE aceptado; RESERVA la creación de la transacción (`creacionTransaccion.ts` + `reservar_creacion_transaccion`: una request crea, las paralelas reciben 409 `creacion_en_curso`; una respuesta perdida se concilia por `custom_data.referencia`); crea TRANSAcción Paddle con ÍTEM NO-CATÁLOGO (precio inline, sin productos en el dashboard) + `custom_data = {referencia, user_id}`; devuelve `checkout.url`), `verificar-pago` (SOLO LEE el estado de la fila PROPIA — defensa IDOR; NO llama a la API Paddle ni activa; devuelve `{aprobado, estado}`), `paddle-webhook` (`verify_jwt=false`; valida `Paddle-Signature` = HMAC-SHA256 de `{ts}:{raw}` con `PADDLE_WEBHOOK_SECRET` + anti-replay 5 min; eventos `transaction.paid` Y `transaction.completed` activan; monto menor al esperado → estado `'revision'` (dinero cobrado sin activación = revisión manual); `activar_suscripciones` idempotente — ÚNICO canal de activación). Compartidos: `_shared/pricing.ts` (matemática de precios server), `_shared/purchaseType.ts` (clasificación + `alcanceDe`) y `_shared/payment_utils.ts` (clientes supabase, CORS, HMAC, firma Paddle). Secrets: `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `SITE_URL`; opcional `PADDLE_API_BASE=https://sandbox-api.paddle.com` (staging, con SU propia API key/webhook secret).
- Cliente: `src/lib/subscriptions/catalog.ts` (catálogo + `calcularTotalCentavos` + `formatUSD` + `sincronizarPreciosBd`), `subscriptionsService.ts` (`estaActiva` pura), `src/hooks/useSubscriptions.ts`, `src/components/subscriptions/{CheckoutModal,ModuleSelectDialog,RequireModule}.tsx`.
- Flujo perfil: "Nuevo proyecto" → `ModuleSelectDialog` lista SOLO módulos comprados y vigentes ("Activo hasta X"); 0 activos → "Ver planes" a `/pricing`; 1 → entra directo; flow → `ProjectCreateDialog` → `/civilflowareatrabajo`; manage → `ProjectCreateDialogCM` → `/civilmanagerareatrabajo`.
- Gating adicional: `RequireModule` envuelve los workareas en `App.tsx` (evalúa la fecha en cada render → vence en vivo); CTA de `ModulePage` redirige a `/pricing?modulo=X` sin compra; los diálogos de creación muestran aviso "Suscripción inactiva" (la BD es el candado real). Vuelta del checkout: `/pricing?ref=X` → `verificar-pago` → `{aprobado, estado}` → mensajes diferenciados (aprobado / en revisión / verificando) + refetch.

### Empresarial por puesto (fase 2 implementada)

- **Equipo y vencimiento** (`20261203000007_equipo.sql`). Los puestos nuevos son de solo lectura por defecto, incluido el cliente anterior. `equipo_suscripcion` devuelve el cupo efectivo, los excedentes y el historial al titular. El cupo incluye al titular y una reducción entra en vigor al confirmarse el pago. La ampliación conserva la fecha cotizada del tramo que amplía.
- **Interfaz de acceso**. `mis_accesos_detalle` separa el estado del sistema, la licencia del módulo y el permiso del proyecto. La app revalida al recuperar foco, vencer, renovar o recibir un rechazo. La pausa de escritura conserva los borradores de cada cuenta y proyecto. La CONSULTA nunca se bloquea: con lectura autorizada el proyecto sigue navegable y `WriteGuard` (`src/components/shared/WriteGuard.tsx`) bloquea la edición por contenedor (permite nav, acordeones y `data-lectura`); el motor de dibujo queda en modo pan y la BD sigue siendo el candado real. La versión esperada del esquema se deriva de `node scripts/schemaGate.mjs`, nunca a mano.
- **Compra**: N puestos por módulo (`app_suscripciones.puestos`; pago trae `puestos_por_modulo` jsonb). **Descuento por volumen** sobre puestos TOTALES de la compra (código, NO BD): 2-4 → −10% · 5-9 → −15% · 10-24 → −20% · **25+ → negociado** (UI: CTA "Contáctenos", `descuentoPorPuestos` devuelve null). Multiplicativo sobre base/acumulativo. Tope automático `PUESTOS_TOPE_AUTOMATICO = 24`.
- **Miembros**: `app_suscripciones_miembros (suscripcion_id, user_id, asignado_por, puede_editar)`. Solo usuarios registrados: `asignar_puesto(bigint, text)` busca `auth.users` por email (SECURITY DEFINER; `cf_perfiles.email` NO es unique). RPCs de gestión: `asignar_puesto` / `quitar_puesto` / `cambiar_permiso_miembro` / `mis_miembros`. UI: `/empresa` (`CompanyPage.tsx`), enlace "Gestionar equipo" en perfil.
- **acceso_modulo** también pasa MIEMBROS de suscripciones vigentes → wrappers CF y policies CM heredan.
- **Compartir proyectos** (dueño → miembros, mientras el asiento esté vigente):
  - Lectura: policies SELECT de tablas cf_*/cm_* con user_id recreadas con `or empresa_lectura(user_id,'flow'|'manage')` (DO dinámico sobre pg_policies; `cm_config` y catálogos globales excluidos).
  - Escritura CF: cirugía sobre CUERPOS VIVOS de los 10 impls (lección R-1): guards `p.user_id = uid` → `or empresa_escritura(...)`; el sellado de INSERTs de miembros lo hace el TRIGGER `trg_sellar_owner` (19 tablas de contenido; re-sella new.user_id al owner vía proyecto_id/plano_id/bajante_origen_id). `save_proyecto`/`update_proyecto_nombre`/`delete_proyecto` quedan owner-only (ciclo de vida).
  - Escritura CM: policies INSERT/UPDATE/DELETE de las 9 tablas hijas con `or empresa_escritura(user_id,'manage')` + helper `cm_proyecto_de_propietario`; el cliente sella `user_id` = dueño del proyecto activo (`storage.ts: ownerIdProyectoActivo` → `userIdEscritura`); `cm_config` sigue self-only.
  - PDFs: policies storage `pdfs_empresa_*` sobre bucket `plan_pdfs` (lectura con asiento, escritura con puede_editar; helper `uuid_seguro` para el cast del segmento).
  - Toggle puede-editar OFF → el server rechaza la escritura del miembro y la UI queda en solo lectura (WriteGuard bloquea edición; consulta y exportación siguen disponibles).

### ACTIVACIÓN (cuando haya cuenta Paddle Billing)
1. Cuenta Paddle (sandbox primero) + API key; NO hace falta crear productos (la transacción lleva ítem no-catálogo con precio inline calculado server-side desde `app_precios`).
2. `supabase secrets set PADDLE_API_KEY=... PADDLE_WEBHOOK_SECRET=... SITE_URL=https://civilcardex.com` (staging añade `PADDLE_API_BASE=https://sandbox-api.paddle.com`).
3. Deployar las 3 edge functions (YA ESCRITAS en `supabase/functions/`): `supabase functions deploy crear-checkout verificar-pago paddle-webhook` (bloques `verify_jwt` ya en `config.toml`). Configurar webhook en el panel Paddle (Developer tools → Notifications): `<SUPABASE_URL>/functions/v1/paddle-webhook` — suscribir a `transaction.paid` y `transaction.completed`.
4. Aplicar en SQL Editor: `20261004000000_suscripciones_empresa.sql` → `20261005000000_empresa_escritura.sql` (el DO de cirugía ABORTA si un guard vivo no matchea) → `20261023000000_pago_en_revision.sql`.
5. Probar en el SANDBOX de Paddle (tarjetas de prueba) antes de producción: el secreto de webhook del sandbox es DISTINTO al de producción — no reutilizarlos. Nota: la API de transacciones no admite success_url; tras pagar, Paddle muestra su confirmación genérica y la activación llega por el webhook (el banner "Pago aprobado" de /pricing solo se ve si el usuario vuelve manualmente).
6. `VITE_SUSCRIPCIONES=true` en el build de CI y redeploy a Cloudflare Pages.
7. `update public.app_config set valor = true where clave = 'suscripciones_activas';`

Consecuencia conocida (decisión del usuario): al activar NO existe plan gratis — todos los usuarios quedan bloqueados hasta pagar.


## Security Notes

### Linter Supabase — WARNs aceptados (2026-09-24)
- `authenticated_security_definer_function_executable` sobre los WRAPPERS de contenido (save_plano_data, save_proyecto, etc.): patrón INTENCIONAL — SECURITY DEFINER con ownership check interno (`auth.uid()` + verificación de propiedad en cada cuerpo), auditado en rondas 4-6. El lint es WARN por diseño; no hay acción.
- `acceso_modulo`/`suscripciones_habilitadas` ejecutables por authenticated: REQUERIDO — las policies RLS de cm_proyectos las invocan como el rol del usuario (sin EXECUTE las policies fallan). Solo exponen un booleano, sin datos de usuario.
- Familia EMPRESA (20261004000000/05000000, aceptada 2026-10-03): `asignar_puesto/quitar_puesto/cambiar_permiso_miembro/mis_miembros` (SECURITY DEFINER con guard `uid is null → no_autenticado` primero y check de propiedad interno) y `empresa_lectura/empresa_escritura` (para anon devuelven false constante — sin fuga de info; authenticated las necesitan las policies RLS y las storage policies de plan_pdfs). Hardening aplicado en `20261005000020_hardening_uuid_seguro_y_anon.sql` (revoke de anon; `uuid_seguro` con `set search_path = ''`).
- **NO aceptado y corregido** en `20260924000002_revokes_impl.sql`: las `*_impl` heredaron EXECUTE de authenticated vía el rename (los grants viajan con la función) — bypass del gating de USO. Revocadas de public/anon/authenticated; solo los wrappers (con candado) quedan ejecutables.
- `auth_leaked_password_protection`: toggle de Dashboard → Authentication → Policies (acción del usuario, sin migración).
- Auditoría linter 2026-12-07 (contraste contra este listado): `rls_enabled_no_policy` en las 9 tablas `app_*` (INFO) es DE DISEÑO — sin policies = deny-all al cliente; escribe el webhook vía `service_role` y la lectura va por RPCs security definer (`obtener_catalogo`, `equipo_suscripcion`…). `obtener_catalogo` ejecutable por anon es DELIBERADO (`20261203000001_catalogo_publico.sql`: la página de pricing es pública). `extension_in_public` sobre `pg_net`: lo instala la plataforma, el repo no lo usa (probar `ALTER EXTENSION pg_net SET SCHEMA extensions;`; si Postgres lo rechaza, se queda).
- Duplicados de policies en cf_aparatos_proyecto (lints 0003/0006, corregidos en `20261207000001_cf_aps_lectura_una_policy.sql`): la BD viva tenía una policy `…_propietario` CON DRIFT (creada a mano en SQL Editor, nunca en migraciones) encima de la del repo — absorbida con drop if exists y la SELECT única quedó con `(select auth.uid())` en InitPlan. Lección: policy nueva en BD = SIEMPRE migración, nunca SQL Editor suelto. Contrato: `supabase/tests/apsLecturaUnicaPolicyContracts.test.mjs`.

### Known Risks (Client-Side Only â€” Requires Backend Changes)

- **Auth tokens in localStorage**: Supabase's client SDK stores JWT auth tokens (access + refresh) under `sb-*-auth-token` keys in `localStorage`. This is the default Supabase behavior and cannot be changed without switching to a server-side auth flow (e.g., Supabase SSR with httpOnly cookies). In the current SPA architecture:
  - XSS via dependency compromise could exfiltrate tokens from localStorage.
  - No token encryption at rest.
  - ProtectedRoute.tsx explicitly reads `sb-*-auth-token` from localStorage as an optimistic cache check (lines 9-21).
  - **Mitigation**: The CSP (kept in sync between the `index.html` meta tag and the `public/_headers` HTTP header) restricts `object-src` to `'self' blob:`, restricts `script-src`, and sets `frame-src 'self' blob:` (the `blob:` is required for in-app PDF rendering), reducing injection vectors. For production, consider migrating to a BFF pattern or Supabase SSR.

- **Sensitive app data in localStorage**: Application state (plan selections, trazo data, network configuration) is stored under `civilflow_*` keys and in sessionStorage. Not encrypted but does not contain secrets.

- **No CSRF token**: This SPA uses Supabase JWT bearer tokens in the `Authorization` header, providing inherent CSRF protection. No additional CSRF mechanism is needed.

### Security Headers (Deployment Note)
- The CSP `frame-ancestors` directive and `Strict-Transport-Security` (HSTS) must be set at the CDN/reverse proxy level (nginx, Cloudflare, Netlify) â€” they do not work via `<meta>` tags. Both are configured in `public/_headers`.
- `X-Frame-Options: DENY` is set via the `public/_headers` HTTP header only â€” there is no `<meta>` tag for it in `index.html` (browsers ignore `X-Frame-Options` delivered via `<meta>` anyway, so this is correct as-is).
- `.env` is git-ignored. Supabase anon key is public by design. `VITE_` prefix correctly marks client-exposed env vars.

### Deployment Headers (Required at CDN/Reverse Proxy)

These security headers cannot be set via `<meta>` tags and MUST be configured at the deployment layer. All three are configured in `public/_headers`:

| Header | Value | Origin |
|--------|-------|--------|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | public/_headers HTTP header |
| `X-Frame-Options` | `DENY` | public/_headers HTTP header |
| `Content-Security-Policy: frame-ancestors` | `'none'` | public/_headers HTTP header |

Configure these in:
- **Nginx**: Add to `server {}` block
- **Cloudflare Pages**: Add via `public/_headers` file (this repo)
- **Netlify**: Add via `_headers` file or `netlify.toml`

### Supabase RLS — ownership por user_id en TODO el contenido
La tabla `plano_trazos` de las notas históricas **ya NO existe**: los trazos/ramales viven como
filas de `cf_planos_ramales` y demás `cf_planos_*` (migración 20261116000000 lo documenta).
El patrón de IDOR es el mismo en todas las tablas de contenido (cf_*, cm_*, app_*):
- Policies por fila: `auth.uid() = user_id` (Insert/Select/Update/Delete).
- Escritura por RPCs SECURITY DEFINER con ownership check interno (`save_plano_data`,
  `save_ep_datos`, `save_rci_datos`, `cm_save_state`, …).
- Miembros de empresa: policies con `empresa_lectura/empresa_escritura` (familia 20261004/05).
El esquema vive SOLO en las migraciones (`supabase/migrations/` en orden): el snapshot
`_consolidated/` se retiró — para volcar el esquema, `supabase db reset --local` + `supabase db dump --local --schema public`. Tipos de BD: `node scripts/genDbTypes.mjs` tras cada migración (delega en `supabase gen types typescript --local`).

## Secrets requeridos por el CI (.github/workflows/ci.yml)

Si falta uno, el job correspondiente muere (fail-closed) o el deploy no publica:

| Secret | Consumidor |
|---|---|
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | job `ci` (nivel job — las suites que importan la cadena storageService→supabase lanzan al importar sin env; el anon key es público por diseño) y job `e2e` |
| `VITE_PADDLE_CLIENT_TOKEN` / `VITE_PADDLE_ENVIRONMENT` / `VITE_SUSCRIPCIONES` | job `deploy` (entorno del build que se publica en Pages: quedan horneadas en el bundle; sin ellas `paddleCheckout` lanza error y `SUSCRIPCIONES_ACTIVAS` queda en false). Ojo: NO están en el `.env` local — su única copia era el proyecto de Vercel |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` | job `deploy` (Wrangler → Cloudflare Pages `civilcardex`; token mínimo Pages Edit + DNS Edit + Zone Read, expira — renovarlo antes de caducar o el deploy muere). Los `VERCEL_*` quedan hasta retirar Vercel (2026-12-23) |
| `E2E_EMAIL` / `E2E_PASS` | job `e2e` (OPCIONALES — sin ellas `auth.spec` salta limpio) |

## Accesibilidad de modales (regla del repo)

- Todo modal pasa por `ModalOverlay`/`ModalShell` (`src/components/shared/ModalShell.tsx`): `<dialog>` nativo con `showModal` — foco atrapado, Escape dispara `cancel`, foco devuelto al opener. Cero hooks de foco/teclado a mano.
- PROHIBIDO `role="dialog"` manual y overlay hand-rolled (portal a body con `position: 'fixed'` + `inset: 0`): lo exigen los guards **G9/G10** en disco plano de `src/test/__tests__/dialogGuard.test.ts` (el architecture.test fue eliminado; las listas blancas `DIALOG_ROL_OK`/`OVERLAY_OK` viven dentro de ese test y solo contienen TourOverlay, que se vacían, nunca crecen).
- **Top layer**: `showModal` pinta encima de TODO z-index — un portal a body mientras hay un modal abierto queda DEBAJO. Lo flotante desde un modal vive DENTRO del `<dialog>` (patrón `container` de `useTour`).
- Ratchet lint: `--max-warnings 0` en package.json — subirlo solo con acuerdo explícito; bajarlo (reducir warnings reales) siempre que se pueda. jsx-a11y estricto en `error` en `eslint.config.js` (flat, ESLint 9 — el config viejo .eslintrc.cjs ya no existe).
- Estado 2026-11-11: TODOS los modales migrados salvo 2 excepciones PERMANENTES (TourOverlay spotlight no-modal; el menú contextual ya no lleva role). Axe en 7 superficies (modales + páginas auth/empresa) con cola serial; contraste de tokens verificado offline (`contrastTokens.test.ts`, acc3/bg 2.77 excluido documentado).
