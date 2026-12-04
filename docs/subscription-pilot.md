# Piloto de suscripciones en pruebas

## Modos del piloto

- **Piloto aislado de suscripciones**: la base de pruebas ya tiene el esquema general y solo se aplican las migraciones del tramo de suscripciones/pagos. Sirve para validar licencias, equipos, tramos y ajustes sin tocar el resto.
- **Checkout completo**: el proyecto de pruebas se crea desde cero con TODAS las migraciones. Es la única forma de validar la compra de punta a punta (frontend + edge functions + webhook + Paddle Sandbox).

## Preparación

1. Migrar el proyecto de **pruebas**:
   - **Proyecto nuevo (desde cero)**: `supabase link --project-ref <ref>` + `supabase db push` — aplica todas las migraciones en orden y registra el historial (no usa Docker).
   - **Proyecto existente**: aplicar en SQL Editor SOLO las pendientes, en orden. El tramo de suscripciones va de `20261203000001_catalogo_publico.sql` a `20261204000003_reversion_contracargo.sql` (después de las `2026120200000*`). Si el editor ofrece «Run without RLS / Run and enable RLS», elegir **Run without RLS** — son DDL puro y cada archivo ya declara sus `enable row level security` y `revoke`. Pegar el archivo COMPLETO (de `begin;` a `commit;`): un pegado a medias corta un cuerpo `$$` y el editor responde «unterminated dollar-quoted string».
   - Verificar con el bloque «Verificación tras migrar» de abajo.
2. En una copia local con Docker y el mismo esquema migrado, ejecutar `node scripts/genDbTypes.mjs`. Cambiar los tipados provisionales marcados `ponytail: quitar al regenerar` por los tipos generados.
3. Publicar las funciones actualizadas y el frontend exclusivamente en pruebas: `supabase functions deploy crear-checkout verificar-pago paddle-webhook paddle-portal subscription-emails` (con los secrets de sandbox de ese proyecto). En el panel Paddle Sandbox, suscribir el webhook a `transaction.paid`, `transaction.completed`, `adjustment.created` y `adjustment.updated`. Confirmar que los tokens, la clave, el destino de notificaciones y el enlace de checkout corresponden a Paddle Sandbox y a esa misma base. Configurar los interruptores de suscripciones de ese entorno (`VITE_SUSCRIPCIONES=true` + `app_config('suscripciones_activas')`).
4. Crear cuentas sintéticas de titular, editor, lector y externo, y un proyecto de cada módulo. Usar medios de pago de Sandbox. Registrar para cada caso el resultado esperado, el observado y la referencia sintética, si existe.

## Verificación tras migrar

La versión esperada NO se escribe a mano: el gate de despliegue imprime el máximo del repo y lo compara con el destino.

```bash
node scripts/schemaGate.mjs                                        # versión esperada (repo-max)
node scripts/schemaGate.mjs --remote <SUPABASE_URL> <ANON_KEY>    # contra PRUEBAS, ANTES de validar el frontend
```

El segundo comando debe responder OK (versión remota = repo, `cm_presupuestos_patch_disponible=true` y la sonda de contratos completa). «Atrasado» = faltan migraciones; «adelantado» = el destino tiene migraciones que este checkout no conoce.

```sql
select public.deployment_schema_version();  -- debe coincidir con el número que imprimió schemaGate
select to_regprocedure('public.mis_accesos_detalle(text, uuid)') is not null
   and to_regprocedure('public.equipo_suscripcion(bigint)') is not null
   and to_regprocedure('public.estado_cupo_compra(uuid)') is not null
   and to_regprocedure('public.asignar_puesto(bigint, text, boolean)') is not null
   and to_regprocedure('public.asignar_puesto(bigint, text)') is not null as equipo_ok;
-- Ronda de remediación 2026-12-04: reserva de creación, alcance aceptado y reversión de contracargo.
select to_regprocedure('public.reservar_creacion_transaccion(text, text)') is not null as reserva_ok,
       to_regprocedure('public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text, text, text, jsonb)') is not null as alcance_ok;
select clave, valor, valor_texto from public.app_config
 where clave in ('suscripciones_activas', 'entorno_pagos');
-- Solo lectura: órdenes de sandbox y cuántos tramos alimentaron (decidir qué vigencia se conserva de la cuenta de prueba)
select p.referencia, p.estado, p.modulos, p.puestos_por_modulo, p.aprobado_at, p.motivo_revision,
       (select count(*) from public.app_vigencia_tramos t where t.pago_id = p.id) as tramos
  from public.app_pagos p
 where p.paddle_entorno = 'sandbox'
 order by p.aprobado_at desc nulls last;
```

## Matriz de ejecución

| Caso | Acción | Resultado esperado |
| --- | --- | --- |
| Compra | El titular paga un módulo y recarga al regresar del checkout. | La orden se recupera y habilita solo el módulo y período comprados. |
| Renovación | Renovar antes y después de vencer. | La renovación anticipada acumula el tiempo restante. La vencida recupera el acceso y ofrece el borrador pendiente. |
| Alta y roles | Asignar primero un lector y luego un editor. Probar ambos en Flow y Manager. | El lector puede consultar. El editor puede editar. El titular ve ambos eventos de asignación. |
| Ampliación | Consultar cupo, prorrateo y fecha desde Equipo. Cambiar el cupo antes de confirmar una cotización anterior. | El resumen coincide con lo cobrado y la ampliación termina en la fecha mostrada. Un alcance desactualizado exige volver a confirmar (o deja la orden en revisión). |
| Reducción | Bajar el cupo con miembros asignados y completar el pago. Repetir con un intento rechazado. | El pago aprobado deja fuera primero a las asignaciones más recientes. El pago rechazado conserva el acceso anterior. |
| Vencimiento | Vencer una licencia con Flow y Manager abiertos y cambios pendientes. | La aplicación pausa escrituras, informa el estado real del guardado y conserva los borradores recuperables. La consulta y las exportaciones siguen disponibles. |
| Revocación | Retirar un puesto y cambiar un editor a lector mientras tienen el proyecto abierto. | Se actualiza el permiso al revalidar. El lector conserva consulta. El miembro retirado pierde acceso al proyecto compartido. |
| Aislamiento | Consultar Equipo, proyectos y facturas desde la cuenta externa. | Cada recurso queda limitado a su titular o al miembro autorizado conforme a su rol. |
| Facturación | Abrir el portal con el titular y verificar la orden. | El portal corresponde a la cuenta Paddle vinculada en el mismo entorno. |
| Devolución | Procesar un ajuste total y uno parcial con datos sintéticos. | El total afecta el tramo de la orden ajustada. El parcial queda en revisión. Los demás períodos permanecen. |
| Contracargo | Registrar un contracargo y luego su reversión (disputa ganada). | El contracargo revoca el acceso de esa orden; la reversión lo restaura y la orden vuelve a aprobada si no había otra revisión. |
| Checkout concurrente | Dos pestañas pagan la MISMA orden a la vez. | Una sola transacción se crea; la otra recibe «en curso» y reintenta hasta recuperar la misma. Nunca dos cobros. |
| Fallo de red | Interrumpir la comprobación y restablecer la conexión. | La interfaz permite reintentar y conserva la orden o el borrador según el caso. |

## Resultado del piloto

Completar al cerrar cada corrida (una tabla por corrida).

| Campo | Valor |
| --- | --- |
| Fecha y ejecutor | |
| Modo (aislado / checkout completo) | |
| Versión de esquema esperada (`node scripts/schemaGate.mjs`) | |
| Versión remota de pruebas (`node scripts/schemaGate.mjs --remote …`) | |
| Resultado del `--remote` (OK / atrasado / adelantado / contratos) | |
| Entorno de pagos (`app_config.entorno_pagos` y Paddle) | |
| Flags (`VITE_SUSCRIPCIONES`, `app_config('suscripciones_activas')`) | |
| Casos ejecutados y resultado | |
| Referencias sintéticas / incidencias | |
| Cierre (tipos regenerados, gates locales) | |

## Cierre

Correr los contratos SQL con PGlite, los tests relacionados, Playwright de los recorridos anteriores, `typecheck`, `typecheck:e2e`, `lint`, `build`, `bundle:budget` y `node scripts/schemaGate.mjs --remote` otra vez al final. Corregir los fallos y repetir los casos afectados. El piloto cierra al registrar resultados en la plantilla, regenerar los tipos y validar nuevamente los controles locales.
