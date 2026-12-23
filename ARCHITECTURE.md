# ARCHITECTURE — Cómo funciona

> Estructura y flujos del sistema. Reglas de trabajo: [AGENTS.md](AGENTS.md) · Dónde vive cada cosa: [PROJECT_MAP.md](PROJECT_MAP.md)
> Los detalles operativos de suscripciones/empresa/migraciones viven en AGENTS.md — aquí solo la arquitectura.

## Stack

| Capa | Tecnología |
|---|---|
| UI | React 19.3 + TypeScript 5.9 strict, Tailwind 4 (CSS-first en `styles/tokens.css`) |
| Build | Vite 8 + prerender SSR propio (`scripts/prerender.mjs`, rutas públicas de `seo/routeMeta.ts`) |
| Test | Vitest 4 (node/jsdom) + axe-core en 7 superficies · Playwright e2e |
| BD | Supabase Postgres: RLS (42 tablas, 222 policies) + RPCs SECURITY DEFINER + Edge Functions |
| Cliente BD | supabase-js con espejo IndexedDB (offline-first por proyecto) |
| 3D / docs | three (lazy) con parser GLB propio · pdfjs · jsPDF · docx — todos `await import` bajo demanda |
| Deploy | Cloudflare Pages (direct upload por Wrangler desde CI; sin build integrado) |

## Capas y regla de dependencia

```
pages/components  ──▶  context (módulo)  ──▶  services  ──▶  Supabase (RPC) ──▶ Postgres + RLS
      │                                             │
      ├──▶ lib/ (PlanoEngine, rci) ── PURO, 0 imports de React ──┘
      └──▶ utils/ (cálculo por disciplina: rain/san/gas/water + reportes)
```

- `lib/` es **puro** (motor y cálculo sin React): testeable sin render, consumido por componentes y contextos.
- Los componentes y páginas **no** importan `lib/supabase` directo: la capa `services/` (projectDataService, apparatusService, profileService, strokesDb…) es el único canal a BD. Excepciones auth-only (solo `supabase.auth`, cero tablas/RPC): `AuthContext` (arranque de sesión) y `ProfilePage` (refreshSession/signOut).
- CivilFlow crea proyecto y perfil inicial (país y uso) en una transacción. Si todavía no hay pisos, guarda la elección de material por separado, sin enviar un snapshot vacío de niveles. En RCI el catálogo de tuberías alimenta las opciones del visor, el cálculo hidráulico y el Catálogo maestro; los coeficientes personalizados históricos son solo referencia.
- `utils/` hospeda el cálculo por disciplina y las memorias exportables; entra por props/context, no toca red.

## Motor CAD (PlanoEngine)

Fachada única + módulos delegados por fase (`renderers/`, `drags/`, `creations/`, `deleteSelected/`, `events/`). `PlanoState` inmutable con historia; el estado de dibujo por piso vive en `TramosContext`/`PlansContext` y se sincroniza al dibujo vía `utils/drawingSync*`.

Conceptos del motor (glosario completo en AGENTS.md): `scaleM` (m/píxel), `XFG` (fantasmas entrepisos), `mergesFrom` (genealogía de splits), `recibeDeIds/alimentaIds` (grafo bajante↔montante).

## Persistencia y concurrencia

**civilflow — trazos por plano:**
```
edición ─ autosave (debounce) ─▶ cola POR PLANO (trazosSaveQueue, planos distintos en paralelo)
   ─▶ tumba anti-vacío (push sin contenido sobre caché con contenido = bloqueado)
   ─▶ RPC save_plano_data (reemplazo atómico por colección)
```
- Carga: árbitro por `ts` con reglas anti-vacío (`trazosLocalGanaABdVacia` / `trazosBdGanaALocalVacia`) — un doc vacío nunca borra el piso.
- **Concurrencia LWW (ped. usuario 2026-11-24)**: el guardado local SIEMPRE pisa la nube — sin reloj de versión (`p_updated_at` null = sin check en el servidor); no hay conflicto ni aviso de recarga. Al abrir un piso manda el doc de ts mayor (anti-vacío primero); la próxima edición re-subel local.
- Persistencia física: IDB espejo primero, Supabase como verdad; journal local para auditar bloqueos.

**civilmanager — estado completo del proyecto:**
- `cm_save_state` reconcilia las colecciones dentro del proyecto; los campos omitidos conservan su valor. **LWW** en ediciones normales: el cliente NO manda reloj (`p_updated_at` null = sin check). Excepción de protección: un borrador recuperado SIN lectura remota se concilia al volver la red contra el servidor y solo se superpone su alcance registrado (colecciones/IDs editados); sin lectura válida no se envía nada y el borrador queda pendiente.
- Respaldo IndexedDB por cuenta y proyecto antes del autosave de 300 ms. Si falta la conexión, se conserva el reloj base del borrador y no se mezcla con otro proyecto.
- Las migraciones `20261123000000`–`20261123000002` deben estar verificadas en el entorno destino antes de publicar el cliente. Los contratos locales viven en [saveContracts.mjs](supabase/tests/saveContracts.mjs).
- **Presupuesto cerrado = congelado**: al pasar a `cerrado` se refrescan las snaps (catálogos/factores/APUs/perfil país) y `calcMapParaPres` calcula con la foto; borrador/en revisión calculan con catálogos vivos.

## Doctrina de cálculo (fuente única: `civilflow/constants/`)

- **Agua**: Hunter simplificado — curva pura f(UC) con quiebre en 240 UC, sin factor K ni n.º de descargas (`waterNetworkDesign/rowPhysics.hunterQ`).
- **Sanitaria**: Manning + chequeo en DOS niveles por país — `ftMin` (normativo = NO CUMPLE) y `ftRec` (recomendado = aviso ámbar) + pendiente mínima por diámetro (`sanPendMin`).
- **Matriz por país** (`countryStandards.ts`, 6 países CO/PE/EC/CL/AR/BO): velocidades, y/D, FT, pendientes, IVA (CM), salarios con `vigencia`. Valores verificados contra fuente oficial; lo no verificado queda `ref: true` con fallback CO documentado.
- **Gas**: Renouard con fs tabulada NTC 3728 §5.3 y GN/GLP por proyecto (`Proyecto.tipoGas`).
- **RCI**: motor puro en `lib/rci/` (NFPA 13-2022).
- **CivilManager**: APU de 5 componentes (MO+equipo+insumos+transporte+herr. menor) + AIU estilo colombiano (IVA solo sobre utilidad, tasa por país); FP (factores prestacionales) semilla por país.

## Visores 3D

4 visores GLB (`rci3d`, `epc3d`, `aparatos3d`, `rciNetwork3d`) sobre **staging común** (`components/shared/threeStage.ts`): `montarEscena(opts)` construye renderer/escena/cámaras/rig de luces ×π verbatim por visor, `disposeEscena()` fuerza la pérdida de contexto WebGL. Lo que NO se comparte: loops (RCI render bajo demanda con `framesPendientes`), cargas de modelos y framing calibrado. Parser GLB propio + caché de buffers (`glbCache`).

## Suscripciones y empresa (resumen)

Los pagos aprobados encolan una confirmación en la misma transacción que concede acceso. Supabase Cron invoca `subscription-emails`, que encola avisos al entrar en los últimos siete días de vigencia y comprueba la fecha antes de enviarlos. La cola privada desduplica por pago y por fecha de vencimiento de cada módulo. Resend entrega los mensajes al correo confirmado del titular. La función restringe Sandbox al usuario autorizado de Paddle.

Para habilitar el envío, desplegar `subscription-emails` y configurar `RESEND_API_KEY`, `SUBSCRIPTION_EMAIL_FROM` (remitente de dominio verificado) y un secreto dedicado `SUBSCRIPTION_EMAIL_CRON_SECRET`. Guardar la URL de la función y el mismo secreto en Supabase Vault con los nombres de `supabase/subscription-email-cron.sql`. Ese archivo crea el trabajo en pausa. Activarlo después de comprobar los secretos de correo. La renovación sigue siendo manual.

Doble kill-switch (cliente `VITE_SUSCRIPCIONES` + BD `app_config('suscripciones_activas')`) — con ambos apagados la app se comporta como sin gating. Compra por módulo/puestos vía Paddle Billing (3 Edge Functions fail-closed); asientos de empresa con `empresa_lectura/escritura` que extiende las policies RLS; compartir proyectos dueño→miembros. **Detalle operativo y de activación: AGENTS.md §Suscripciones.**

**Candado de vigencia en escrituras (20261203000002)**: TODAS las escrituras de contenido exigen `acceso_modulo` también para el PROPIETARIO (las 5 rutas que solo comprobaban propiedad: `save_aparatos_proyecto`, `cm_save_economia_proyecto`, `cm_confirmar_economia`, `cm_asignar_pais_proyecto`, `save_proyecto(text,text)` + las 3 policies owner de `plan_pdfs`) — vencida → `suscripcion_requerida`. La LECTURA y la exportación NO se restringen al vencer: política de producto. Contratos: [vigenciaEscrituraContracts.test.mjs](supabase/tests/vigenciaEscrituraContracts.test.mjs).

**Tramos de vigencia (20261203000004)**: cada período comprado deja una fila en `app_vigencia_tramos` (compra/renovación/ampliación/cambio de plan/venta manual, con su entorno de pasarela) y `app_suscripciones` es una proyección que se recalcula de los tramos — el contrato que lee el cliente no cambia. `acceso_modulo` cuenta tramos del entorno configurado (`app_config.valor_texto` de `entorno_pagos`, fallback `production`; un tramo sandbox no da acceso en producción) más el brazo legado de proyección para filas pre-tramos; el TITULAR ocupa 1 puesto y los miembros entran por orden de asignación cuando el cupo baja (`cupo_efectivo_en` + `miembro_tiene_asiento`). Contratos: [vigenciaTramosContracts.test.mjs](supabase/tests/vigenciaTramosContracts.test.mjs).

**Equipo y vencimiento (20261203000007)**. Equipo consulta cupo, excedentes e historial por suscripción propia. Un puesto nuevo concede lectura y el titular elige explícitamente quién edita. El servidor registra las altas, retiros y cambios de permiso en la misma transacción. La ampliación se cotiza por los puestos adicionales y la reducción surte efecto cuando se confirma el pago.

`mis_accesos_detalle` devuelve la vigencia efectiva por módulo, la próxima revisión y los permisos del proyecto consultado. El cliente revalida al volver al foco, vencer, confirmar un pago o recibir un rechazo de permisos. Si la escritura se suspende, las colas conservan sus respaldos locales por cuenta y proyecto y muestran el resultado del último guardado confirmado. La versión esperada del esquema se deriva de `node scripts/schemaGate.mjs` y se compara con `--remote` antes de validar el frontend.

**Solo lectura sin retirar la consulta (H-03)**: `RequireModule` mantiene `inert` solo mientras verifica; con lectura autorizada el proyecto sigue navegable aunque falte permiso de edición (lector, o titular vencido). `WriteGuard` (contexto `usePuedeEditar`) bloquea en captura botones, formularios y escritura de campos, y deja pasar `nav`, acordeones (`aria-expanded`/`summary`) y `[data-lectura]` (exportaciones). En el visor el motor entra en `_soloLectura` (herramienta pan, teclas y clics de dibujo ignorados) y el sidebar de edición queda `inert`; en Civil Manager `EditLock` apaga la edición y deshabilita EDITAR. La BD sigue siendo el candado real.

**Reserva y alcance del checkout (20261204000001/02)**: la creación de la transacción se reserva en la fila de la orden (`creacion_estado`), así solo una request llama a Paddle y las paralelas reciben 409 `creacion_en_curso`; una respuesta perdida se concilia por `custom_data.referencia` antes de crear otra. Al aceptar, el edge sella `app_pagos.alcance` (cupo base/objetivo, incremento, fecha, fin e importe por módulo) y `activar_suscripciones` valida TODOS los módulos antes de aplicar: si el cupo o el fin cambiaron, la orden queda en `revision` sin tramos. La reversión de un contracargo devuelve la orden a `aprobado` salvo que haya otra revisión independiente (20261204000003).

**Ajustes de pago (20261203000005)**: reembolsos y contracargos que Paddle reporta por webhook (`adjustment.created`/`adjustment.updated`, clasificados en el edge a partir de `action`/`type`/`status` reales del SDK). Reembolso total o contracargo revocan SOLO los tramos `vigente` de ESA orden y reproyectan la suscripción del titular por módulo (`reproyectar_suscripcion_tramos`: sin tramos restantes → `cancelada`); reembolso parcial pasa la orden a `revision` sin tocar tramos; `chargeback_reverse` (disputa ganada) restaura los tramos revocados. Idempotente por `adjustment_id` (ledger `app_pago_ajustes`); las órdenes quedan en `revision` con `motivo_revision` para soporte. Contratos: [ajustesPagosContracts.test.mjs](supabase/tests/ajustesPagosContracts.test.mjs).

**Ajustes pendientes y estado efectivo (20261207000000)**: un ajuste que llega ANTES de vincular su transacción queda `pendiente` (no `sin_efecto`) y `reprocesar_ajustes_pendientes` lo aplica al vincular la orden o por conciliación; el efecto se recalcula ordenando los ajustes por `occurred_at`, así una reversión solo deshace el contracargo vigente más reciente y un reembolso total vigente conserva su efecto. El webhook responde 503 si el ajuste queda pendiente para que Paddle reintente.

## Seguridad

- RLS como primera línea: policies por `user_id` recreadas con `or empresa_*` (DO dinámico); INSERTs de miembros sellados por trigger `trg_sellar_owner`.
- RPCs de escritura: wrappers con candado de uso (`acceso_modulo`) + `_impl` con revoke, guards de propiedad internos. Desde 20261203000002 el candado de vigencia cubre también al dueño en TODAS las escrituras (guard DESPUÉS del de propiedad: un ajeno conserva su error de hoy).
- CSP estricta sin `unsafe-inline`/`unsafe-eval` (`wasm-unsafe-eval` solo por pdfjs), sincronizada entre `index.html` y `public/_headers`; `frame-ancestors`/HSTS/XFO por header.
- Riesgos conocidos y aceptados (JWT en localStorage, xlsx-republish): documentados en AGENTS.md §Security.

## CI/CD y calidad

```
push a main ─▶ ci: typecheck → lint (0 warnings) → tests SUITE COMPLETA + coverage (ratchet 42/35/33)
                 → build + prerender → bundle:budget → npm audit → sizeReport
             ─▶ e2e (Playwright)  ─▶ deploy Pages (needs ci + e2e)
PR          ─▶ ídem, pero solo vitest related de los archivos tocados (rápido para iterar)
```
Deploy: Wrangler FIJADO (versión pineada en el workflow); `npm run build` en CI con las `VITE_*` de producción, presupuesto de bundle sobre ese artefacto y `wrangler pages deploy dist` del MISMO artefacto (se registran el commit y la huella SHA-256). Sin build integrado en Pages: nunca se recompila en remoto un artefacto distinto del validado.
Gates locales por cambio: los de la tabla de AGENTS.md §Verificaciones locales y CI (durante la tarea, pruebas dirigidas de lo que se cambia; lint, typecheck y build al preparar el commit según el alcance). Suite completa reservada para pre-release/auditorías — en la práctica la corre el CI en main.

## Rendimiento y protección de artefactos

`performance/` mide sin tocar la app: generadores sintéticos deterministas (XS–XXL), benchmarks de cálculo puro (Hunter, Manning, Renouard, RCI, geometría, APU) con baseline y comparador por checksum, y escenarios k6. El mock local de `performance/load/` tiene un guard que rechaza hosts no-localhost; los escenarios y resultados contra STAGING viven en `performance/staging/` (concurrencia, autosave y plano por VU). La capacidad real de Supabase bajo concurrencia se mide en staging, nunca en producción.

`scripts/checkArtifacts.mjs` audita cada artefacto antes de publicar (CI: jobs de deploy de www/app/docs): prohíbe sourcemaps, posibles secretos y tests dentro del bundle; con `--target=www|app|docs` además bloquea chunks del editor privado en los destinos que no deben llevarlos. `sourcemap: false` es explícito en `vite.config.js`. `wasm/geometry/` es un piloto experimental (paridad numérica vs TS) sin uso en la app.

## SEO / render público

Prerender SSR de las rutas públicas con fallo ruidoso si el template no matchea. `seo/routeMeta.ts` es la fuente única de rutas (sitemap, canonical, hreflang, OG/Twitter). Cada ruta lleva su imagen Open Graph (`ogImage`, generadas por `scripts/generateOgImages.mjs` y validadas por `scripts/checkOgImages.mjs` en CI); el fallback es `og-image-v2.jpg`. JSON-LD verificado en build (Organization, WebApplication, FAQPage, Article, Breadcrumb). CSS crítico externo; fuentes self-hosted con `unicode-range`.
