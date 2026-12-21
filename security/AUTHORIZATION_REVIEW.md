# Revisión de autorización y controles preventivos (estática)

Fecha: 2026-12-21. Alcance: auditoría **estática** de autorización sobre el código del
repo (`supabase/migrations`, `supabase/functions`, `src`). Sin acceso a producción ni a
la base de datos desplegada: no se consultó `pg_policies`, `pg_proc.prosrc` ni
`app_config` vivos. Principio heredado de `IP_CLASSIFICATION.md`: esto documenta lo que
el código declara, no lo que la BD viva tiene aplicado.

## Convención de veredicto

| Veredicto | Significado |
|---|---|
| **VERIFICADO** | El control está declarado en el repo con `archivo:línea`. Prueba que la migración/código lo define; NO prueba que esté aplicado en la BD viva. |
| **NO VERIFICABLE** | Depende del estado desplegado (policies reales, `prosrc` vivo, secretos, flags de `app_config`, config de la pasarela). Exige staging. |
| **ACEPTADO** | Comportamiento intencional documentado en `AGENTS.md` o en la propia migración; no es un gap. |
| **GAP** | Operación sensible sin control declarado en el camino legible. |

Roles de la matriz: **A** anon · **D** authenticated dueño del proyecto · **ME** miembro
de empresa con `puede_editar=true` · **ML** miembro con lectura · **T** titular de la
suscripción · **SR** service_role (solo edge/funciones internas).

## 1. Superficie directa de datos (RLS + grants)

| Operación | Rol que debe pasar | Control real (fuente) | Veredicto |
|---|---|---|---|
| Leer contenido `cf_*`/`cm_*` propio | D | Policy SELECT `auth.uid() = user_id or empresa_lectura(user_id, módulo)` (recreada por destino) — `20261005000000_empresa_escritura.sql:141-170` | VERIFICADO |
| Leer contenido de un titular con asiento vigente | ML | `empresa_lectura(owner, módulo)` = dueño o miembro con `app_suscripciones` activa, `fecha_fin > now()` y asiento de cupo — `20261203000004_vigencia_tramos.sql:390-400` | VERIFICADO |
| Escribir contenido `cf_*` directo por PostgREST | nadie | `revoke insert, update, delete ... from authenticated`; solo RPCs SECURITY DEFINER — `20260813000003_rls_write_lockdown.sql:17-40` | VERIFICADO |
| Escribir tablas hijas CM directo | D / ME | Policies con `auth.uid() = user_id and cm_proyecto_de_usuario(...) and acceso_modulo(...)` **o** `empresa_escritura(user_id,'manage') and cm_proyecto_de_propietario(...) and acceso_modulo(...)` — `20261021000000_candado_suscripcion_campos_y_cm.sql:151-192` | VERIFICADO |
| Crear/editar/borrar `cm_proyectos` | D | `auth.uid() = user_id` + `acceso_modulo(uid,'manage')` en INSERT, WITH CHECK de UPDATE y DELETE — `20260924000001_suscripciones_race_y_uso.sql:207-227` | VERIFICADO |
| Escribir `cm_config` (preferencias personales) | D | Owner-only + `acceso_modulo(uid,'manage')` en INSERT/UPDATE/DELETE — `20261027000001_cm_config_candado.sql:10-32` | VERIFICADO |
| Leer/escribir como anon | ninguno | Policies basadas en `auth.uid()` (NULL para anon) y sin grants de escritura; `acceso_modulo` revocado de anon — `20260924000001_suscripciones_race_y_uso.sql:229-234` | VERIFICADO |
| Escribir como service_role | SR | Bypassa RLS por diseño de la plataforma; la clave solo se lee de env en edge functions — `supabase/functions/_shared/payment_utils.ts:8` | NO VERIFICABLE (que la clave no se filtre fuera del servidor) |

## 2. RPCs de contenido CivilFlow

| Operación | Rol que debe pasar | Control real (fuente) | Veredicto |
|---|---|---|---|
| `save_plano_data` / `save_plano_data_versioned` | D / ME | Wrapper: `no_autenticado` → `acceso_modulo(uid,'flow')` → lock/propiedad del plano (`p.user_id = v_uid or empresa_escritura(...)`) → `save_plano_data_impl` — `20261123000002_save_versions.sql:24-58`; guard de empresa en el impl — `20261005000000_empresa_escritura.sql:46-57` | VERIFICADO |
| `save_proyecto(text,text,text,text)` | D | `no_autenticado` → `acceso_modulo(uid,'flow')` → cuota 200 con advisory lock por cuenta → INSERT con `user_id = uid` — `20261128000000_cf_save_proyecto_cuota.sql:10-53` | VERIFICADO |
| `save_proyecto(text,text)` (transición) | D | `no_autenticado` → `acceso_modulo(uid,'flow')` → cuota serializada → INSERT con `uid` — `20261203000002_candado_vigencia.sql:214-241` | VERIFICADO |
| `update_proyecto_nombre` / `delete_proyecto` | D | `no_autenticado` → `acceso_modulo(uid,'flow')` → WHERE `user_id = uid` con `not found → no_autorizado` — `20260930000002_impls_correctos_y_gating.sql:124-147` | VERIFICADO |
| `save_proyecto_general_campo` | D / ME | Wrapper con `acceso_modulo(uid,'flow')`; el `_impl` no es ejecutable por clientes — `20261021000000_candado_suscripcion_campos_y_cm.sql:120-135`; revoke del impl — `20260924000002_revokes_impl.sql:22-29` | VERIFICADO |
| `save_aparatos_proyecto` | D / ME | Ownership (`owner_id = uid` o `empresa_escritura(owner,'flow')`) **y después** `acceso_modulo(uid,'flow')`; tabla `cf_aparatos_proyecto` read-only para clientes — `20261203000002_candado_vigencia.sql:34-114`; `20261201000001_cf_aparatos_proyecto_read_only.sql:5-6` | VERIFICADO |
| `*_impl` (cuerpos reales) | nadie | `revoke all ... from public, anon, authenticated`; solo los wrappers con candado las invocan — `20260924000002_revokes_impl.sql:11-19` | VERIFICADO (la ACL viva es NO VERIFICABLE) |

## 3. CivilManager (CM)

| Operación | Rol que debe pasar | Control real (fuente) | Veredicto |
|---|---|---|---|
| Leer proyecto (`cm_get_data`) | D / ML | `SECURITY INVOKER` + RLS: `proyecto_visible` filtra por policy; `cm_config` solo `auth.uid()` y sin `user_id` en la salida — `20261123000001_cm_read_scope.sql:3-29` | VERIFICADO |
| Guardar estado (`cm_save_state`) | D / ME | `no_autenticado` → `proyecto_requerido` → `acceso_modulo(uid,'manage')` → lock pesimista con `user_id = uid or empresa_escritura(user_id,'manage')` → filas hijas selladas a `v_proyecto.user_id`; `cm_config` se escribe con `uid` (nunca con el dueño) — `20261127000000_cm_save_parcial_y_cierre.sql:37-58`; `20261202000004_cm_presupuestos_patch.sql:543-556` | VERIFICADO |
| `cm_save_project_state` / `_patch` | D / ME | `_patch`: ownership + `FOR UPDATE` y luego delega en `cm_save_state` (heredando su candado); `config` va por `cm_save_economia_proyecto` (vigencia) — `20261202000004_cm_presupuestos_patch.sql:573-656`; `20261202000002_cm_economy_repair.sql:37-64` | VERIFICADO (candado heredado, no repetido en el cuerpo) |
| `cm_save_economia_proyecto` | D / ME | Ownership o `empresa_escritura` → `acceso_modulo(uid,'manage')` → versión → UPDATE — `20261203000002_candado_vigencia.sql:117-147` | VERIFICADO |
| `cm_confirmar_economia` / `cm_asignar_pais_proyecto` | D | Owner-only (`user_id = uid` bajo `FOR UPDATE`) → `acceso_modulo(uid,'manage')` → UPDATE — `20261203000002_candado_vigencia.sql:153-209` | VERIFICADO |
| `cm_apply_presupuestos` (interna) | nadie | `revoke all ... from public, anon, authenticated`; solo la llaman funciones definer dueñas — `20261202000004_cm_presupuestos_patch.sql:114` | VERIFICADO |

## 4. Suscripciones, equipo y vigencia

| Operación | Rol que debe pasar | Control real (fuente) | Veredicto |
|---|---|---|---|
| Leer `app_suscripciones` / `app_pagos` propios | T | Policy SELECT `auth.uid() = user_id`; escrituras revocadas a authenticated — `20260924000000_suscripciones.sql:47-51,71-75` | VERIFICADO |
| Leer `app_vigencia_tramos` | nadie | RLS sin policies + `revoke all ... from anon, authenticated`; solo funciones definer leen — `20261203000004_vigencia_tramos.sql:134-136` | VERIFICADO |
| Leer/escribir `app_config` | nadie | `revoke all` + RLS deny-all intencional; `service_role` bypassa — `20260924000000_suscripciones.sql:29`; `20260930000002_impls_correctos_y_gating.sql:149-150` | VERIFICADO |
| Activar suscripción desde un pago | SR | `activar_suscripciones` revocada de public/anon/authenticated y otorgada a `service_role`; idempotencia `FOR UPDATE` + estado `aprobado` — `20261203000004_vigencia_tramos.sql:316-352` | VERIFICADO |
| Crear tramos / venta manual / cupo / asiento | SR | `activar_modulo_tramos`, `registrar_venta_manual`, `cupo_efectivo_en`, `miembro_tiene_asiento`, `entorno_pagos_configurado` solo `service_role` — `20261203000004_vigencia_tramos.sql:110-111,187-189,210-213,307-310,523-526` | VERIFICADO |
| Confirmar pago Paddle | SR | `confirmar_pago_paddle` solo `service_role`; valida entorno de la orden — `20261203000003_ordenes_recuperables.sql:176-208,310-312` | VERIFICADO |
| Un tramo sandbox da acceso en producción | nadie | `acceso_modulo`, `cupo_efectivo_en` y la reproyección filtran por `entorno_pagos_configurado()`; venta manual (`entorno null`) siempre cuenta — `20261203000004_vigencia_tramos.sql:151-174,283-289,355-387` | VERIFICADO |
| Asignar puesto | T | Owner de la suscripción bajo `FOR UPDATE`, estado activo y no vencida, `FOR UPDATE`, cupo efectivo − 1 (titular), email registrado; alta por defecto solo lectura (`puede_editar=false` en la firma de 2 args) — `20261203000007_equipo.sql:3,119-177`; cupo/asiento — `20261203000004_vigencia_tramos.sql:428-467` | VERIFICADO |
| Quitar puesto / cambiar permiso / listar miembros | T | `exists (... app_suscripciones where id = ... and user_id = uid)`; sin candado de vigencia (gestión del titular, no escritura de contenido) — `20261004000000_suscripciones_empresa.sql:182-223`; `20261203000007_equipo.sql:159-177` | VERIFICADO (sin vigencia: ACEPTADO, es gestión) |
| Leer lista de miembros | T / miembro | Policy SELECT: fila propia o suscripción del titular — `20261004000000_suscripciones_empresa.sql:40-49` | VERIFICADO |
| `acceso_modulo` / `empresa_lectura` / `empresa_escritura` con `p_uid`/`p_owner` ajenos | A / D | Devuelven solo un booleano (oráculo de si otra cuenta tiene licencia/asiento). Ejecutables por authenticated porque las policies los necesitan — `20261203000004_vigencia_tramos.sql:416-421` | ACEPTADO (`AGENTS.md`, Security Notes) |
| `obtener_catalogo` para anon | A | Deliberado: solo expone los 3 precios públicos por módulo — `20261203000001_catalogo_publico.sql:21` | ACEPTADO |

## 5. Storage (`plan_pdfs`)

| Operación | Rol que debe pasar | Control real (fuente) | Veredicto |
|---|---|---|---|
| Leer PDFs propios | D | `foldername(name)[1] = auth.uid()::text`, **sin** candado de vigencia (lectura/exportación no se restringen: decisión de producto) — `20260730000002_civilflow_storage.sql:18-19`; `20261203000002_candado_vigencia.sql:3` | ACEPTADO |
| Subir/reemplazar/borrar PDFs propios | D | Carpeta propia + `acceso_modulo(uid,'flow')` + tope 500 archivos — `20261203000002_candado_vigencia.sql:247-269`; `20261027000000_plan_pdfs_limits.sql:154-160` | VERIFICADO |
| Leer/escribir PDFs del titular | ML / ME | `empresa_lectura`/`empresa_escritura` con el uuid del primer segmento; escritura con tope 500 — `20261005000000_empresa_escritura.sql:219-234`; `20261027000000_plan_pdfs_limits.sql:162-168` | VERIFICADO |
| Límites del bucket | SR / D | 25 MB por archivo y solo `application/pdf` declarado; `statement_timeout` 8 s para authenticated — `20261027000000_plan_pdfs_limits.sql:23-33` | VERIFICADO |

## 6. Edge functions

| Operación | Rol que debe pasar | Control real (fuente) | Veredicto |
|---|---|---|---|
| `crear-checkout` | T | Rol del JWT `authenticated` + `getUser()`; sandbox solo el usuario de prueba; gate `suscripciones_habilitadas` solo en production; precio SIEMPRE server-side desde `app_precios` (fail-closed) e importe esperado verificado; orden y cap por RPC con service role; reserva de transacción única — `supabase/functions/crear-checkout/index.ts:73-102,120-137,143-149,179-197,223-241,247-294` | VERIFICADO |
| `verificar-pago` | T | Usuario autenticado; lee la fila PROPIA por `referencia + user_id`; referencia ajena responde igual que inexistente (anti-IDOR) — `supabase/functions/verificar-pago/index.ts:24-50` | VERIFICADO |
| `paddle-webhook` | Paddle | `verify_jwt = false` pero valida `Paddle-Signature` con HMAC y anti-replay del SDK; el titular de `custom_data` debe coincidir con la orden, la txn debe ser la vinculada, moneda igual y monto cobrado ≥ esperado con balance 0; entorno de la orden comparado; activación solo por RPC `confirmar_pago_paddle` → `activar_suscripciones` — `supabase/functions/paddle-webhook/index.ts:40-57,130-162`; `supabase/functions/paddle-webhook/paymentEvent.ts:68-114`; `supabase/config.toml:5-6`; `20261203000003_ordenes_recuperables.sql:198-208` | VERIFICADO |
| `paddle-portal` | T | `getUser()`; clientes de Paddle filtrados por `user_id = user.id` y entorno — `supabase/functions/paddle-portal/index.ts:28-56` | VERIFICADO |
| `eliminar-cuenta` | T | Rol `authenticated` + `getUser()` + re-autenticación con contraseña (`reauth.user.id === user.id`) + borrado solo de la cuenta propia — `supabase/functions/eliminar-cuenta/index.ts:152-209,219-259` | VERIFICADO |
| `subscription-emails` | Cron | `verify_jwt = false` compensado con secreto compartido `X-Subscription-Email-Secret` comparado en tiempo constante (`timingSafeEqual`); sin secreto → 401 | VERIFICADO — `supabase/functions/subscription-emails/index.ts:146-149`; `supabase/config.toml:26-27` |

## 7. Contrato de escritura del cliente (`src`)

No es un control de autorización (la autoridad vive en Postgres), pero es el contrato que
la UI espera para pausar escrituras:

- `writeAccess.ts` combina licencia del módulo y permiso del proyecto en
  `allowed | checking | denied` y lanza `WorkspaceWritePausedError` antes de subir
  (`src/lib/subscriptions/writeAccess.ts:58-82`); reconoce rechazos `42501/403` y
  mensajes `suscripcion_requerida|no_autorizado|row-level security|permission denied`
  (`writeAccess.ts:114-148`).
- CM comprueba el scope de pestaña y el permiso antes de cada RPC de guardado
  (`src/modules/civilmanager/storage/rpc.ts:305-358`).
- La UI es un aviso, no la autoridad: el candado real es el RPC/policy. Con
  `suscripciones_activas = false`, `acceso_modulo` devuelve `true` y la app se comporta
  como antes de las suscripciones (`20260924000000_suscripciones.sql:89-100`).

## 8. Hallazgos

**No se encontró ningún GAP de autorización en el camino estático legible.** Todas las
operaciones sensibles revisadas tienen al menos un control server-side (policy RLS con
owner/miembro, candado dentro del RPC, revoke de grants, o gate de entorno/pasarela).

Observaciones que NO son gaps pero conviene conocer:

1. **Oráculos booleanos** (`acceso_modulo`, `empresa_lectura`, `empresa_escritura`):
   ejecutables por authenticated con un uuid ajeno y devuelven si esa cuenta tiene
   licencia/asiento. Aceptado en `AGENTS.md` porque las policies los necesitan; no
   exponen datos de usuario.
2. **Lectura/exportación no se restringen al vencer** (PDFs y consulta de proyecto):
   decisión de producto documentada en `20261203000002_candado_vigencia.sql:3`.
3. **`cm_save_project_state`/`_patch` no repiten `acceso_modulo` en su cuerpo**: lo
   heredan de `cm_save_state`/`cm_save_economia_proyecto`. Hoy es correcto; si una
   migración futura quitara el guard del callee, este camino lo perdería sin aviso.
   Mejora barata: guard directo tras el ownership check en la próxima migración que
   toque esas funciones.
4. **Deriva operativa documentada**: re-ejecutar `20260730000002` o `20261027000000`
   (runner de Supabase Preview) recrea las policies owner de `plan_pdfs` sin vigencia;
   hay que re-aplicar la sección de `20261203000002` después
   (`20261203000002_candado_vigencia.sql:25-27`).

## 9. No verificable localmente (requiere staging)

- `pg_policies` real: que las policies del repo estén aplicadas y sin drift (hay
  migraciones que se aplicaron a mano en SQL Editor; ver la lección de
  `20261207000001_cf_aps_lectura_una_policy.sql`).
- `pg_proc.prosrc` de los cuerpos vivos: la cirugía de guards de
  `20261005000000` depende de cuerpos que evolucionaron por migraciones dinámicas.
- ACL reales de `*_impl`, `cm_apply_presupuestos`, `activar_*`, `registrar_*`,
  `confirmar_pago_paddle`, `cupo_efectivo_en`, `miembro_tiene_asiento`.
- Valor de `app_config.suscripciones_activas` y de `entorno_pagos` en producción.
- Despliegue real de edge functions, `verify_jwt` por función, secretos de Paddle y
  de correo.
- Configuración de Paddle (webhook, customer portal) y existencia de los secrets de CI.
- Tokens de Cloudflare y permisos de despliegue.

Consultas de staging sugeridas (no ejecutadas):

```sql
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
 where schemaname = 'public' order by tablename, policyname;
select proname, pg_get_function_identity_arguments(oid), proacl
 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and proname ~ '(impl|activar|confirmar|registrar|cupo|asiento)$|_impl$';
select clave, valor, valor_texto from public.app_config;
```

## 10. Coherencia con AGENTS.md y documentos existentes

| Estado | Fuente | ¿Contradice esta revisión? |
|---|---|---|
| Sourcemaps OFF | `vite.config.js:39` (`sourcemap: false`); `security/ARTIFACT_POLICY.md:7-14` | No |
| Checker en los 3 deploys, hoy sin `--target` | `.github/workflows/ci.yml:246,305,363`; `security/ARTIFACT_POLICY.md:81-102` | No: esta revisión no toca artefactos; el checklist de destinos recoge el pendiente |
| Suscripciones DESHABILITADAS | `src/lib/subscriptions/catalog.ts:77` (`VITE_SUSCRIPCIONES === 'true'`); `app_config` nace en `false` (`20260924000000_suscripciones.sql:27`) | No: la matriz documenta el comportamiento con el flag encendido; con `false`, `acceso_modulo` pasa para todos |
| `app_*` deny-all + RPCs definer | `AGENTS.md` Security Notes; `20261203000004_vigencia_tramos.sql:134-136` | No |
| `cf_*`/`cm_*` owner + `empresa_lectura`/`empresa_escritura` | `AGENTS.md`; `20261005000000_empresa_escritura.sql:141-207` | No |
| WARN del linter Supabase aceptadas | `AGENTS.md` Security Notes | No: ídem (`acceso_modulo`/`empresa_*` ejecutables por authenticated) |
