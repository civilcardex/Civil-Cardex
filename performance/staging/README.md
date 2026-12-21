# Pruebas de carga REALES contra staging (k6)

Miden la capacidad de la infraestructura real de Supabase sin tocar producción.
El destino, la cuenta y el proyecto sintético están fijados en `guard.js`.
Estas pruebas reemplazan datos. Reserva todo el proyecto exclusivamente para carga.

## 0. Requisitos

1. Usa el lote de CivilCardex-Staging identificado en la sección de resultados históricos.
2. Comprueba que los planos del lote sean desechables y registra sus identificadores reales.
3. Para rotar el lote revisa las constantes de `guard.js` y actualiza la documentación.
4. Nunca uses datos de clientes en staging.

## Aplicación real del esquema (2026-12-21, verificado)

Se aplicó desde una **copia temporal aislada** (el directorio real del repo sigue enlazado
a producción y no se tocó) usando un token de acceso limitado a staging y el pooler de
staging. Hallazgos que debes conocer si repites el proceso:

| Migración                                        | Problema real                                                                                                  | Tratamiento                                                                                                          |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `20260730000003_civilflow_legacy_data_migration` | su guard `DO $$ ... return ... $$` no detiene el script; en una BD limpia falla por `legacy_proyectos` ausente | se aplicó como no-op (ya documentado en `supabase/tests/_planoChain.mjs`)                                            |
| `20260813000004_renombra_ingles_espanol`         | debe correr ANTES de las RLS de `20260813`; si no, `20260813000001` falla por tablas renombradas ausentes      | se adelantó en la copia y se reconcilió con `migration repair --status applied`                                      |
| `20261005000025_reparacion_trigger_y_pk`         | aborta por construcción (el fix real es `20261005000026` + `20261006000002`); su PK ya existía                 | `migration repair`; PK de `cf_proyectos` verificada                                                                  |
| `20261027000000_plan_pdfs_limits`                | usa `regexp_instr`, ausente en este Postgres (igual que en PGlite)                                             | `migration repair`; las policies de storage de PDFs no existen en staging (no hacen falta para las pruebas de carga) |

Verificación tras aplicar: **52 tablas, las 52 con RLS**, `deployment_schema_version()` =
`20261217000000` (era la última migración del repo en ese momento) y RPCs clave presentes
(`save_plano_data`, `save_rci_datos`, `cm_save_project_state`, `acceso_modulo`,
`empresa_lectura`). Desde 2026-12-21 la última es `20261221000000_restore_down_dropped_columns`
(cura los DOWN que deshacían su propio UP): un entorno aplicado antes debe correrla para que
el gate de despliegue (`scripts/schemaGate.mjs`) vea la versión esperada.

## Resultados de carga real (2026-12-21, plan Free, staging us-east-1)

Cuenta sintética: `perf-staging@civilcardex.com` (creada en staging, NO es la de producción),
proyecto `1162bcf5-0480-4593-a2b5-22222603111e`, plano `1`.

| Escenario                              | VUs / dur. | Iteraciones |    Errores |        p95 |    Máx |
| -------------------------------------- | ---------: | ----------: | ---------: | ---------: | -----: |
| autosave (`save_plano_data`)           |  10 / 60 s |       4.372 |        0 % |   178,7 ms | 697 ms |
| RCI (`save_rci_datos`)                 |  10 / 60 s |       4.755 |        0 % |   160,9 ms | 821 ms |
| CivilManager (`cm_save_project_state`) |  10 / 60 s |       4.603 |        0 % |   168,7 ms |  1,6 s |
| autosave                               | 50 / 120 s |      10.713 |        0 % | **1,18 s** | 9,25 s |
| autosave                               | 25 / 120 s |       4.251 | **0,70 %** | **1,25 s** | 50,2 s |

Lectura honesta: a 10 VUs concurrentes el servicio es holgado (p95 < 200 ms). A 25-50 VUs se
satura: p95 > 1 s y aparecen errores/timeouts. La cifra exacta de la rodilla NO es fiable en
el plan Free (CPU compartida: la corrida de 25 VUs salió peor que la de 50 por ruido y por
esperas de bloqueo). Además este test escribe SIEMPRE en el mismo plano (50 usuarios
editando el mismo piso), que es el peor caso de contención de fila; usuarios reales en
planos distintos deberían rendir mejor.

### Plano por VU (capacidad estimada, repetida) — SUPERA la tabla anterior

Con `STAGING_PLANO_POR_VU=1` cada VU escribe en su propio plano (100 planos sembrados),
que modela usuarios editando pisos distintos. Corridas de 90 s:

| Escenario           | VUs | Iteraciones | Errores |        p95 |
| ------------------- | --: | ----------: | ------: | ---------: |
| autosave, corrida a |  25 |      12.343 |     0 % |   324,5 ms |
| autosave, corrida b |  25 |      14.197 |     0 % |   232,7 ms |
| autosave, corrida a |  50 |      16.963 |     0 % |   412,6 ms |
| autosave, corrida b |  50 |      14.975 |     0 % |   524,7 ms |
| autosave, corrida c |  50 |      11.700 |  0,05 % |   676,5 ms |
| autosave, corrida d |  50 |       5.062 |     0 % | **2,67 s** |

Conclusión: ~10 VUs es holgado; 25 VUs ronda 230-325 ms; **50 VUs está en la rodilla**
(≈150-185 req/s, p95 entre 0,4 y 2,7 s según la corrida, con algún error esporádico). El
plan Free no da una cifra más fina: la varianza entre corridas idénticas es mayor que la
diferencia entre escalones.

Muestreo del servidor: la API de gestión deja de devolver filas durante la carga intensa
(no se pudo muestrear); a 10 VUs una sonda aislada vio 17 conexiones, 0 esperas de bloqueo
y 0 transacciones ociosas en transacción.

## Contratos del cliente real descubiertos al preparar la carga

- `save_plano_data` exige `p_data.header.proyecto_id` (el wrapper verifica propiedad con él)
  y `p_updated_at` (null = LWW; además desambigua la sobrecarga de 2/3 argumentos).
- Las filas de `cf_planos_ramales` usan columnas de BD (`client_id` es **bigint**, no `id`).
- `cm_save_project_state` valida contra `cm_proyectos`: el proyecto de prueba necesita
  fila propia en `cm_proyectos` (id compartido con `cf_proyectos` en este seed).
- Los DOWN ejecutables de 8 migraciones ya no se aplican: sus secciones quedaron como
  comentarios documentales y `20261221000000_restore_down_dropped_columns` re-agrega de forma
  idempotente las columnas que un entorno viejo haya perdido (`line_width`, `fixtures`,
  `uc_aplicado`, …). `supabase/tests/_planoChain.mjs` ahora FALLA si reaparece un DOWN
  ejecutable (antes lo recortaba en silencio); ver «Aplicación real del esquema».

## 1. Variables

```bash
export SUPABASE_URL=https://<REF_STAGING>.supabase.co
export SUPABASE_ANON_KEY=<anon key de staging>
export TEST_EMAIL=<usuario de prueba>
export TEST_PASSWORD=<contraseña del usuario de prueba>
export STAGING_PROYECTO_ID=<uuid>
export STAGING_PLANO_POR_VU=0
export STAGING_PLANO_IDS=<id del único plano sintético compartido>
export K6_CONFIRMA_STAGING=1
```

La lista `STAGING_PLANO_IDS` es el manifiesto explícito del autoguardado. Elimina la
variable anterior `STAGING_PLANO_ID`. Para un plano por usuario virtual activa
`STAGING_PLANO_POR_VU=1` e indica todos los identificadores separados por comas
(por ejemplo `8,31,54` para tres usuarios si esos son los planos sembrados).
Los identificadores pueden ser discontinuos. La lista debe cubrir la concurrencia
efectiva y no admite duplicados. En modo compartido exige un solo identificador.
CivilManager y la red contra incendio solo requieren el proyecto.

El inicio valida la sesión y consulta el propietario del proyecto de cada módulo.
En autoguardado también comprueba proyecto y propietario de todos los planos antes
de habilitar escrituras. Un fallo cancela la corrida. Evita editar o reasignar los
datos mientras se ejecuta. Los escenarios admiten un único ejecutor constant-vus.
Pruebas sin red: `node --test performance/staging/guard.test.mjs`.

## 2. Escalones (sesión compartida, capacidad del escenario)

```bash
K6_VUS=10  K6_DURACION=5m k6 run performance/staging/autosave-real.js
K6_VUS=50  K6_DURACION=10m k6 run performance/staging/autosave-real.js
K6_VUS=100 K6_DURACION=15m k6 run performance/staging/autosave-real.js
K6_VUS=200 K6_DURACION=15m k6 run performance/staging/autosave-real.js
```

Sube al siguiente escalón solo si el anterior cumple: `p95 < 500 ms` (autosave),
`p99 < 1500 ms` y errores `< 1 %`. Detente antes si algo se degrada.
Repite con `rci-real.js` y `manager-real.js` (sus thresholds son `p95 < 800 ms`).

## 3. Vigilar mientras corre

- Dashboard de Supabase: CPU, conexiones, IOPS, memoria.
- `pg_stat_activity` y consultas lentas.
- Errores 429 (rate limit) o 5xx.

## 4. Límites del plan Free

CPU compartida, 500 MB RAM, 500 MB de BD. Una corrida de carga puede agotar cuotas
compartidas de la organización: usa duraciones cortas y limpia lo generado.

## 5. Qué NO cubre

- Página completa en navegador (eso es `performance/browser/`).
- Pagos (Paddle) ni correos: fuera de alcance por diseño.
- Capacidad de un plan Pro/Team: se repite el mismo procedimiento si se cambia de plan.
