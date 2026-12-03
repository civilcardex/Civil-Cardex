# Seguimiento del plan de rendimiento y monolitos

Plan fuente: `Plan de rendimiento y monolitos de CivilCardex.md` (2 dic 2026).
Auditoría base `6938c448`; árbol contrastado en el plan `2a6bc12d`; HEAD al empezar `20dfb3fa` (4 commits después del árbol contrastado).

Regla: cada ronda lleva medición antes/después con la misma semilla, equipo y compilación. Los objetivos numéricos son metas de aceptación, no resultados. Nada se commitea sin orden explícita.

## Ronda 0 · Línea base

Estado: en curso. Gates locales repetibles ya ejecutados en HEAD `20dfb3fa`:

| Comprobación | Resultado |
| --- | --- |
| `npm run typecheck` | OK |
| `npm run lint` | OK (`--max-warnings 0`) |
| `npm run bundle:budget` | OK — entry `index-YgbpsWar.js` 368 KB ≤ 550; chunks ≤ 1400 |
| `node --test scripts/bundleBudget.test.mjs` | 1/1 OK |
| `git status --short` | limpio |

Pendiente de medir con el protocolo de `docs/viewer-performance.md`:

- Páginas públicas en Chromium con CPU 4×: LCP y JS inicial por ruta.
- Apertura con 6 PDF y uno retrasado 5 s: raster del plano elegible antes del secundario.
- Tableta física ~10", Supabase de pruebas y producción: mediciones propias, no disponibles en este entorno.

### Mediciones ya tomadas (reproducibles, este entorno)

`node --test supabase/tests/benchManagerSave.mjs` — base real (PGlite, migraciones aplicadas),
8 muestras por caso, misma semilla. Meta del plan: ≤110 KiB y ≥70 % menos mediana.

| Escenario | Guardado completo | Parche por ID | Reducción mediana |
| --- | --- | --- | --- |
| 1 presupuesto × 1.000 ítems | 9,1 ms (68,3 KiB) | 2,1 ms (0,2 KiB) | 77 % |
| 10 presupuestos × 1.000 | 57,9 ms (683,2 KiB) | 2,3 ms (0,2 KiB) | 96 % |
| 20 presupuestos × 1.000 | 189,7 ms (1.366,3 KiB) | 6,0 ms (0,2 KiB) | **97 %** |

Cumple las dos metas: 0,2 KiB ≤ 110 KiB y 97 % ≥ 70 %.

`BENCH=1 npx vitest run .../planoHistorySnapshotCost.test.ts` (Node, 200 muestras / 50 capturas):

| Ramales | Marca duplicada (mediana / p95) | Solo clonar `ramales` (p95) | Heap tras 50 capturas |
| --- | --- | --- | --- |
| 500 | 0,87 / 1,44 ms | 1,47 ms | 46,0 MiB |
| 2.000 | 4,11 / 6,78 ms | 15,26 ms | 81,7 MiB |
| 5.000 | 25,40 / 29,49 ms | 44,06 ms | 162,9 MiB |

El documento base ya declara la línea base publicada en su §2 (mediana 5,9/24,9/67,2 ms y heap
18/72/179 MiB). Esas cifras son de otra máquina y perfil: no se mezclan con estas, y la
comparación válida aquí es la de antes/después dentro del mismo proceso.

## Rondas 1–7

| Ronda | Estado | Evidencia |
| --- | --- | --- |
| 1 Manager, guardado incremental y división SQL | implementada; pendiente de medir en red y con backend desplegado | Ver §3 |
| 2 Flow, historial CAD sin capturas redundantes | primitiva de grupo hecha y probada; cableado de gestos pendiente | Ver §4 |
| 3 Flow, apertura de proyecto y primer plano | implementada (falta avance/reintento por plano en UI y medición en navegador) | Ver §6 |
| 4A Manager, selector APU único | implementada | Ver §7 |
| 4B Flow, incendios por plano y `RCIDesign` | parcial: identidad del evento en los 3 emisores; índice por plano y división pendientes | Ver §8 |
| 5 Web pública, presupuesto por ruta y arranque diferido | no iniciada; cadena de Supabase mapeada | Ver §9 |
| 6 Visores 2D y 3D bajo demanda | parcial: 3D bajo demanda en el visor de equipo de presión; faltan aparatos, incendios y el 2D | Ver §10 |
| 7A/7B/7C Monolitos restantes | extracciones implementadas | Ver §11 |

Cada fila se actualiza con: antes/después, pruebas funcionales y casos pendientes de medir.

## 6. Ronda 3 · Apertura de proyecto y primer plano

### Cambios

- `supabase/migrations/20261202000005_cf_proyecto_data_nombre.sql`: `get_proyecto_data` devuelve `proyecto_nombre` (de `cf_proyectos`, no de la ficha general). El cliente conserva la consulta separada solo como respaldo de backend antiguo.
- `src/modules/civilflow/services/projectOpen.ts` (nuevo): coordinador de apertura. UNA lectura por proyecto la comparten workarea, planos y redes; el resultado distingue `vacio` / `datos` / `error`; los errores NO se cachean; la caché se tira al cambiar de proyecto o cerrar sesión (`invalidarLecturaProyecto`).
- `src/modules/civilflow/services/planRestoreQueue.ts` (nuevo): orden por plano seleccionado persistido (`VISOR_ACTIVE_PLAN_ID_KEY`) y cola corta con concurrencia limitada.
- `PlansContext.tsx`: el PDF seleccionado baja y se publica primero; el resto entra por cola de 2 y se anexa por ID (actualización funcional). Un PDF caído no aborta la cola.
- `ProjectContext.tsx`, `PlansContext.tsx`, `workspaceReset.ts`: consumen el coordinador en vez de llamar a `get_proyecto_data` cada uno. `clearLocalWorkspace` invalida la lectura salvo la del proyecto que se está abriendo.
- División: `projectRows.ts` (formas de fila y mappers) y `projectReadService.ts` (lectura). `projectDataService.ts` los re-exporta para no romper imports.

### Evidencia

- `supabase/tests/cfProyectoDataNombre.test.mjs` (PGlite): la clave nueva convive con las 6 existentes y el rename se refleja sin tocar la ficha.
- `projectDataNombre.test.ts` 4/4: con `proyecto_nombre` hay CERO consultas a `cf_proyectos`; sin la clave se usa el respaldo.
- `projectOpen.test.ts` 5/5: una lectura por proyecto, fallo no cacheado, invalidación selectiva, vacío ≠ error.
- `planRestoreQueue.test.ts` 5/5: selección al frente, concurrencia ≤ 2, publicación por ID, fallo aislado.
- `npm run typecheck`, `npm run lint`, `npm run build` (entry 376,95 KB), prerender 31/31 y 100/100 Vitest de `services`+`context`+componentes.

### Pendiente

- Avance/reintento por plano IMPLEMENTADO: `PlansContext` expone `planRestore {cargando, fallidos}` y `reintentarPlano(id)` (reintenta SOLO ese plano con su meta guardada); `LoadedPlansList` muestra "Cargando…" o "REINTENTAR" por fila. Se instaló `@testing-library/react` + `user-event` y `ApuCell.test.tsx` cubre el caso de componente.
- Medir en navegador: seis PDFs con uno retrasado 5 s, caché fría/caliente, dos cambios rápidos de plano, desconexión, cambio de cuenta a mitad de carga.
- El fixture PGlite no valida permisos con `security invoker` (PGlite deniega SELECT a `authenticated` en ese montaje); el contrato de RLS se verifica en el entorno real.

## 7. Ronda 4A · Selector de APU único

### Cambio

- `src/modules/civilmanager/budgets/ApuCell.tsx` (nuevo): en reposo muestra `código — nombre`
  del APU asignado (o "— sin APU —", en rojo si alerta); al pulsar o con Enter/Espacio monta el
  `<select>` SOLO en esa fila. Escape y blur cierran; el foco se pide en un efecto (no
  `autoFocus`, vetado por jsx-a11y).
- `ItemsPanel.tsx`: el estado `apuActivo` guarda el **id del ítem**, no el índice, y la
  confirmación busca el índice real por id al aplicarse (paginar o filtrar no asigna al ítem
  equivocado). Si el ítem activo sale de la página, el editor se considera cerrado.

### Antes / después

| Con 50 filas y 1.000 APU | Antes | Después |
| --- | --- | --- |
| Selectores de APU montados en reposo | 50 | **0** |
| Opciones de APU en el DOM en reposo | ~50.000 | **0** |
| En edición | 50 selectores | **1** selector (~1.000 opciones) |

### Evidencia

- `npm run typecheck`, `npm run lint`, `npm run build` (entry 376,95 KB), prerender 31/31.
- `npx vitest run src/modules/civilmanager/__tests__` — 66/66.

### Pendiente

- Test de componente de la celda (cero selectores en reposo, uno en edición, foco, Escape,
  cambio de página). El repo no tiene `@testing-library/react`, así que no hay harness de
  render para hacerlo aquí; queda como deuda explícita.
- Medición de nodos y tiempo de apertura del editor en navegador.

## 8. Ronda 4B · Incendios por plano (parcial)

### Cambio

- `fixtureEvents.ts`: `EV_TRAZOS_SAVED` gana el contrato `TrazosSavedDetail { proyectoId, planoId }`, el emisor acepta el detalle y `trazosSavedDe(evento)` lo valida (null = emisor antiguo → invalidación amplia, como antes).
- `persistStrokes.ts`: el autosave emite la identidad del plano guardado (o sin detalle si es el doc `'work'`).
- `RCIDesign.tsx`: el listener descarta eventos de OTRO proyecto antes de incrementar el tick.

### Evidencia

- `fixtureEvents.test.ts` 3/3: identidad válida, sin detalle → null, detalle incompleto rechazado.
- `npm run typecheck`, `npm run lint`, `npm run build`, prerender 31/31 y **1.049/1.049** tests de `rci`+`utils`+`pdfViewer`+`services`.

### Pendiente

- Indexar documentos por plano y releer SOLO el que cambió. Intento hecho y revertido: el índice vivía en un `useRef` leído dentro del `useMemo` de `fuentes`, y el linter del repo (`react-hooks/refs`) prohíbe tocar refs durante el render. Patrón que sí cumple: estado (`useState`) + efecto que actualice solo la entrada del plano del evento.
- Separar la carga remota inicial de la extracción/recálculo local y descartar respuestas tardías.
- Los emisores `elementEditor` y `RCIHydraulics` ya emiten con identidad (`trazosDe(getActiveProyectoId(), planId)`); quedó pendiente invalidar explícitamente altas/bajas de planos y cambios de niveles, que hoy dependen del re-render por cambio de `plans`/`pisos`.
- Extraer de `RCIDesign.tsx` carga/sincronización, regla pura de extracción/mezcla y presentación.
- Medición en navegador/tableta: no disponible en este entorno.
- Regenerar `src/lib/database.types.ts`: requiere `supabase start` (Docker), no disponible.

## 9. Ronda 5 · Web pública (no iniciada, con mapeo)

- Cadena actual: `src/context/AuthContext.tsx:2` importa `supabase` de forma estática, y
  `src/lib/supabase.ts:1` importa `@supabase/supabase-js` (chunk de 214,69 kB en el build).
  Por eso el SDK entra en la carga inicial de CUALQUIER ruta, incluidas las públicas.
- Baseline medido: entry `index` 376,95 KB (límite 550), chunks ≤ 1400 con `bundle:budget`.
- El cambio exige diferir import e inicialización sin romper auth/hidratación y verificar
  acceso anónimo, sesión válida/expirada, storage bloqueado, login desde portada, recovery,
  logout y ruta privada directa. No se hizo: es un cambio de arranque que no se puede
  validar en este entorno (sin navegador con la app real ni Supabase) y dejarlo a medias
  rompería la autenticación.

## 10. Ronda 6 · Visores (mapeo, sin cambio)

- 3D: `src/modules/civilflow/components/epc3d/useEpc3DScene.ts:277-287` corre un
  `requestAnimationFrame` CONTINUO que, en cada cuadro, hace `controls.update()`, render,
  etiquetas y gizmo. El mismo patrón existe en `useAparatos3DScene.ts` y `useRCI3DScene.ts`.
- Para pasarlo a demanda hay que invalidar por fuente: controles (evento `change`, que con
  damping se re-dispara solo hasta estabilizarse), selección/hover, resize, animación de
  cámara (`cancelAnim`, `defPos`/`isoTgt`), materiales y recursos que llegan tarde. Dejar
  fuera una sola fuente congela el visor o deja de repintar.
- HECHO en `useEpc3DScene.ts`: el bucle continuo se sustituyó por render a demanda. Se pide
  cuadro al cambiar la cámara (`controls` evento `change`, que con damping se re-dispara
  hasta estabilizarse), al redimensionar, al cambiar la selección y en el primer cuadro. Un
  cuadro se reprograma solo si la cámara o el target se movieron, o si `needsRender` está
  activo. Tests de visores 3D 19/19, typecheck/lint/build/prerender verdes.
- Pendiente: aplicar el mismo patrón a `useAparatos3DScene.ts` y `useRCI3DScene.ts` (tienen
  disparadores propios) y el índice 2D por revisión.
- La medición visual (cero cuadros en 10 s, fluidez, CPU/GPU) sigue pendiente: exige
  navegador con la escena real.
- 2D: `renderers/frameIndex.ts` recalcula la firma completa por cuadro; el plan pide una
  revisión por motor incrementada en cada mutación. Tampoco se tocó.

## 11. Ronda 7 · Área de trabajo, edición CAD y motores de cálculo

- **7A.** `useWorkAreaNavigation.ts` se encarga de pestaña, URL, ayuda y paginación por red. `useWorkAreaFloorEditor.ts` conserva el borrador del generador de niveles. `useWorkAreaPlanSelection.ts` mantiene la selección, la vista previa y la lista filtrada. Planos e Isometría reciben los datos que usan.
- **7B.** `handleMouseDown.ts` conserva la secuencia de selección. Delega texto, áreas, guías y búsqueda de etiquetas. La prueba de precedencia cubre el aviso de red inactiva que consume el clic. `finishRamal.ts` conserva la entrada del editor y delega la propuesta, las comprobaciones con recorte y unión, y la aplicación de conexiones, accesorios y diámetros.
- **7C.** `RCIFloorsTable.tsx` delega el encabezado y su ayuda, las celdas de diseño y la asignación de tipologías. `epEngine.ts` conserva la entrada de cálculo y delega la selección de diámetros y el diagnóstico en `epPipeSizing.ts` y `epDiagnostics.ts`. Las alertas conservan su orden y sus valores.

## 5. Apuntes iniciales de la implementación

Esta nota conserva el punto de partida de la primera sesión, cuando únicamente se habían
trabajado las rondas 1 y 2 y la lectura compartida de la ronda 3. El estado vigente está en la tabla de rondas.

Apuntes concretos para retomarlas sin repetir la investigación:

- **Ronda 3.** La consulta extra del nombre está en
  `src/modules/civilflow/services/projectDataService.ts` (~L545-556): tras `get_proyecto_data`
  se hace un `supabase.from(CF_TABLES.proyectos).select('nombre').eq('id', ...).maybeSingle()`.
  Quitar esa consulta exige que `get_proyecto_data` devuelva también `cf_proyectos.nombre`.
  Bloqueo real: la definición viva de `get_proyecto_data` no es una migración única y legible
  — se regeneró con `execute format(...)` en la familia `2026100500000*_rpc_uuid_reparacion`
  /`20261006000002` (firma uuid hoy, bigint en las definiciones de 2026-08/09). Antes de
  tocarla hay que extraer el cuerpo REAL desde una base local (`supabase db reset --local` +
  `select pg_get_functiondef('public.get_proyecto_data(uuid)'::regprocedure)`). Ahí va la
  ronda 3 entera: coordinador por sesión+proyecto+generación, metadatos en orden estable,
  PDF seleccionado primero, y división de `projectDataService.ts`.
- **Ronda 4A / 4B / 6 / 7.** Sin mapear en esta sesión. El plan trae rutas y números de línea
  de partida; eso alcanza para empezar.
- **Lo que SÍ quedó medido aquí** es local: bytes de payload (ronda 1) y mediana/p95 de
  registro (ronda 2) en Node/Vitest. Las cifras del documento base (Chromium con CPU 4×,
  PGlite, tableta, Supabase de pruebas) requieren medición propia y siguen pendientes.

## 4. Ronda 2 · Historial CAD

### Cambio

`src/modules/civilflow/lib/PlanoEngine/PlanoHistory.ts`: el dedupe ya existía (hash + un stringify) pero `captureSnapshot` clonaba SIEMPRE las siete colecciones, los conteos y `_netCounts` antes de poder decidir. Ahora `saveSnapshot` calcula el hash sobre una vista ligera (referencias, sin clonar), solo hace el stringify de confirmación si el hash coincide con el tope, y congela únicamente cuando la captura realmente se apila. `captureSnapshot`/`redoLast` conservan la misma semilla de hash que antes vía `congelar`.

### Antes / después (mediana local, 2000 ramales)

| Camino | Antes | Después |
| --- | --- | --- |
| Marca duplicada (2.º mark de una edición) | clonar 7 colecciones + hash + 2 stringify | hash + 2 stringify, **0 clones** |
| Coste medido de la marca duplicada | ≈ igual a clonar (3,41 ms medidos de micro-benchmark) | 3,00 ms (p95 3,87) vs 4,66 ms solo clonar `ramales` |

Réplicas locales del micro-benchmark (mismo proceso): clonar 2000/5000 ramales 3,41/8,38 ms; hash 1,06/2,51 ms; stringify 0,66/1,52 ms. El clon domina, por eso la ganancia está en no clonar el duplicado.

### Evidencia

- `npx vitest run .../planoHistoryDedupe.test.ts .../planoHistoryGeneral.test.ts .../planoHistoryGuideLines.test.ts` — 14/14 OK, incluido el caso nuevo "cero clones, cero entradas".
- `npx vitest run .../undoAparatosIntegration.test.ts .../phaseE.test.ts .../phaseBCD.test.ts .../multiDeleteTrib.test.ts` — 20/20 OK.
- `npx vitest run .../planoHistorySnapshotCost.test.ts` (nuevo, 200 muestras por caso) — 3/3 OK, 500/2000/5000 ramales.
- `npm run typecheck`, `npm run lint` — OK.

### Pendiente

- **Cableado de gestos (mapa exacto hecho, aplicación pendiente)**. Producción solo tiene dos sitios que llaman `saveSnapshot`: `dirtyPipeline.ts:98` (todo pasa por markDirty) y `loadWork.ts:51`. El gesto de arrastre se detecta en `events/canvasSetup.ts:82` (`rollback = captureDragGeometry(engine)`), se cancela en `interrupt()` (líneas 39-40) y se confirma en `_touchEndHandler` (líneas 134-137). Cablear: `engine.iniciarGrupoHistorial()` en la 82, `cerrarGrupoHistorial(true)` en el cancel y `cerrarGrupoHistorial()` en el commit.
  **Advertencia**: esos tres puntos son SOLO del camino táctil (`rollback` no se usa con ratón), así que cablear únicamente eso dejaría el grupo abierto para siempre en el camino de ratón y el undo quedaría mudo. Hay que cubrir también inicio/commit del arrastre con ratón antes de activarlo. Por eso no se cableó a medias.
- Migrar gesto por gesto: empezar por mover elemento y editar valores de un elemento ya identificado (los dos que nombra el plan).
- Heap retenido y p95 de 50 ediciones representativas en navegador real; las cifras de arriba son de Node/Vitest, no del perfil del documento base.
- Revisar que `captureDragGeometry` siga siendo la única foto de arrastre cancelado.

## 3. Ronda 1 · Guardado incremental de presupuestos

### Cambios

- `supabase/migrations/20261202000004_cm_presupuestos_patch.sql`: extrae la normalización viva de `cm_presupuestos` a `cm_apply_presupuestos` (interna, sin EXECUTE para clientes) y la usan tanto `cm_save_state` como la RPC nueva `cm_save_project_state_patch(uuid, jsonb, jsonb)`. El parche valida duplicados, conflicto alta/borrado, IDs de otro proyecto, referencias de padre después de aplicar, y revierte todo en una sola transacción. `cm_save_state` conserva su contrato y su borrado por ausencia.
- `src/modules/civilmanager/storage/rpc.ts`: `cmPatchDePresupuestos` compara por ID contra la base confirmada; `saveToSupabase` envía solo `upserts` + `deleteIds` cuando cambia `presupuestos`, con detección de disponibilidad de la RPC y caída al protocolo anterior solo si la función no existe. Un error de permisos/red NUNCA se reinterpreta como lista completa.
- `src/modules/civilmanager/storage/{idb,../storage}.ts`: el borrador registra también IDs editados y eliminados; al recuperar, un presupuesto borrado localmente no reaparece y las filas que otro cliente guardó fuera del alcance sobreviven.

### Antes / después

| Métrica (20 presupuestos × 1.000 ítems, una celda) | Antes | Después |
| --- | --- | --- |
| JSON enviado (solo presupuestos) | 1366,3 KiB | **68,3 KiB** (−95,0 %) |
| Presupuestos escritos | 20 filas | 1 fila |
| RPC | `cm_save_project_state` | `cm_save_project_state_patch` (con fallback) |
| Entrada `index` del build | 368 KB | 376,91 KB (límite 550 KB) |

### Evidencia

- `node --test supabase/tests/cmPresupuestosPatch.test.mjs` — 1/1 OK con PGlite y esquema real: completo, parche, borrado explícito, duplicados, conflicto, ID ajeno, roles lector/tercero.
- `npx vitest run src/modules/civilmanager/__tests__/cmPatchPresupuestos.test.ts` (+ `cmConcurrencia`, `cmUpsertSanitize`) — 15/15 OK: diff por ID, reordenación, base por ID, error de permisos propagado, fallback por `PGRST202`, recuperación de borrador.
- `npm run typecheck`, `npm run lint`, `npm run build` y `npm run bundle:budget` — OK. Prerender 31/31.

### Pendiente

- Regenerar `src/lib/database.types.ts` con `node scripts/genDbTypes.mjs` cuando haya base Supabase local: no había base levantada y las dos firmas nuevas se añadieron a mano. Confirmar que la salida generada coincide.
- Comprobación de despliegue añadida: `cm_presupuestos_patch_disponible()` (anon) y su guard en `.github/workflows/ci.yml` antes de publicar. Extender también `supabase/tests/saveContracts.mjs` con la migración nueva.
- Medir latencia real en PostgreSQL de pruebas y en navegador (la cifra de bytes es de serialización local, no red).
- Probar cliente anterior sobre backend nuevo, borrador mixto, respuesta perdida tras commit y dos clientes simultáneos con el protocolo activo.
