# Plan de implementación del equipo de presión de CivilFlow

**Estado** · Propuesta para ejecución. El alcance incluye la pestaña EPC, sus esquemas y los resultados que llegan a Informes. El HTML CIVILFLOW_EPC_Modulo V24 es la referencia funcional y visual. Las discrepancias de ingeniería se resuelven con cálculos independientes y datos del fabricante.

> **Nota de vigencia (2026-12-22).** El árbol cambió desde que se escribió este plan: `EPTankPage.tsx`, `EPResultsPanel.tsx` y `EPInputLossesCard.tsx` ya no existen. El mapa actual de la pestaña EPC es `PressureEquipmentDesign.tsx` → `EPInputPage` (`EPInputFlowsCard`, `EPInputPressuresCard`, `EPInputPumpsCard`) y `EPVerificationPage` (`EPParamsPanel`, `EPPowerPanel`, `EPControlPanel`, `EPSetpointPanel`, `epModals.tsx`). Las secciones que citan los archivos retirados son referencia histórica de V24, no rutas del repositorio.

## Estado de ejecución (2026-12-23)

| Ítem | Estado |
|---|---|
| Fase 0 (EPC-01) + Fase 1 (EPC-02 a 05) | ✅ Cerradas: errores bloqueantes únicos en pantalla/Informes, NPSHr recuperado, DN manuales, potencia manual conservada, aparato «Otro», pmax unificada |
| P1 (fuente única de potencia) | ✅ `diagnosticarEpc` usa `pins/potCom` del motor; memoria y selector leen el mismo requisito |
| P2 (nomenclatura) | ✅ Por bomba / en servicio / instalada; eléctrica simultánea; cambiar unidad conserva la selección (todo en m.c.a./HP/kW canónico) |
| P3 (NEMA/IEC) | ✅ `seriePot` + catálogo IEC en kW, sugerencia y manual por serie |
| P4 (FS documentado) | ✅ Justificación guardada, «margen ya incluido» sin duplicar |
| P5 (curva fabricante) | Parcial. La placa se compara con la máxima potencia al eje declarada. Una placa insuficiente bloquea la emisión. Falta validar la curva completa. |
| P6 (paralelo/variador) | Predimensionamiento con altura y rendimiento constantes. El peor caso se informa con `opMin` declarado. Falta contrastar las curvas de bomba y sistema por velocidad. |
| P7 (regresión/memoria) | ✅ I1 + matriz I2 (01–14) en `epEngine.test.ts`; memoria con serie, curva, totales y predimensionamiento |
| F (páginas) | ✅ 5 vistas en red / 6 en cisterna: Datos, Cisterna, Hidráulica y potencia, Diámetros y montaje, Control y tanque, Verificaciones |
| G (esquemas) | El límite técnico de representación es de 100 bombas entre trabajo y reserva. Una entrada inválida bloquea la emisión y muestra un montaje provisional. |
| H (incidencias) | ✅ `EPChecksPanel` con conteo, «Ir al dato» navegable y ficha de especificación |
| B/C/E | ✅ Memoria del motor único + detalle de pérdidas K por tramo; tanque adoptado/útil en pantalla y memoria; ciclos unificados en 20 |
| Pendiente | I3 visual en navegador (anchos útiles) y validación con curvas reales del fabricante; confirmar en staging antes de activar suscripciones |

## 1. Resultado esperado

El proyectista importa el perfil, confirma la fuente de agua, define las bombas y adopta diámetros. Al cambiar cualquier dato, ve los efectos en pérdidas, presiones, potencia, tanque y verificaciones. La vista previa y la descarga reproducen la misma revisión del proyecto. Una incidencia lleva al campo que la originó sin perder los cambios.

| Entrega | Trabajo | Depende de | Evidencia para cerrar |
|---|---|---|---|
| A | Casos de referencia y persistencia | Auditoría | Comparativa reproducible y proyectos anteriores recuperables |
| B | Un solo cálculo para EPC e Informes | A | Igualdad campo por campo entre pantalla, resumen y memoria |
| C | Diámetros, accesorios, pérdidas y presión | B | Cambiar un diámetro modifica las magnitudes dependientes |
| D | Potencia, cavitación y selección | C | Cálculos manuales y comprobaciones con ficha de bomba |
| E | Control, tanque y cisterna | C y D | Casos de control y almacenamiento con unidades verificadas |
| F | Navegación y redistribución de tablas | B para la estructura, C–E para los valores | Seis vistas en cisterna y cinco en red |
| G | Esquemas vectoriales | C–F | Correspondencia entre elementos dibujados, tablas y cálculos |
| H | Verificaciones, navegación e informes finales | B–G | Incidencia reproducible desde Informes hasta su corrección |
| I | Validación integral y revisión visual | A–H | Matriz de pruebas y diferencias justificadas |

**Primera entrega utilizable** · Completar A y B antes de cambiar las fórmulas. Así se puede distinguir una diferencia por unificación de otra debida a una corrección hidráulica. Después, entregar cada cambio de cálculo junto a sus pruebas, filas de memoria y diagnóstico.

## 2. A · Proteger los datos y fijar la referencia

### A1. Inventario reproducible

- [ ] Registrar la versión de V24 y su huella SHA-256, `112A32BB35AFF206330B72CA436673B2DB9647FF5D4F4BBE0454893AB6945648`. Las dos copias recibidas coinciden.
- [ ] Comparar las funciones de V24 `calcular`, `hfCuarto`, `actualizarDiametros`, `generarMemoria`, `svgMontaje`, `svgSetpoint`, `svgGuia`, `svgPlanta` y `svgCorte` con sus consumidores en CivilFlow. Registrar entrada, unidad, salida, redondeo, aviso y ubicación final.
- [ ] Ejecutar los mismos datos en V24, pestaña actual y memoria actual. Guardar los resultados numéricos como casos de prueba pequeños. Documentar qué resultados se conservan, cuáles cambian y por qué.
- [ ] Separar en las pruebas la reproducción histórica de V24 y la validación física. Conservar un caso de diferencia intencional cuando cambiar de unidad altera el redondeo de V24.
- [ ] Tomar medidas de las cuatro páginas actuales con red y cisterna. Registrar ancho útil, altura ocupada, espacios vacíos, textos cortados y contenedores con desplazamiento propio. Repetir al final con el mismo proyecto.

### A2. Contrato de datos

Las rutas siguientes son relativas a `src/modules/civilflow/`, excepto las que comienzan con `src/`. La carpeta principal de la interfaz es `components/ep/`.

| Dato | Entrada actual | Tratamiento previsto |
|---|---|---|
| Demanda y pérdidas | qac, qasc, hfac, hfacs | Identificar la ruta crítica y el alcance del caudal importado. Mantener caudal y pérdida del mismo escenario |
| Perfil | pmin, pmax, poffmax, pred, ztop, zbomba | Registrar unidad, procedencia y si es editable. Distinguir presión mínima de suministro y máxima estática |
| Equipo | nt, nr, etab, etam, fs | Separar cantidades en servicio y reserva. Distinguir eficiencia de bomba, motor y factor de diseño |
| Potencia | potSel, pcomercial | Conservar la selección vigente. Recuperar el dato anterior solo si falta el vigente. Marcar discrepancias |
| Diámetros | dnsuc, dnimp | Conservar valores previos como candidatos de los colectores. Validarlos contra el catálogo del material antes de usarlos |
| Ramales de bomba | Nuevas selecciones | Guardar dos diámetros independientes y la elección automática o manual por tramo |
| Pérdidas | hfauto, hfotros, hfcis | Identificar pérdidas externas, internas, de aspiración y de descarga. Registrar qué incluye cada campo |
| Control | margen, dif, ciclos, qminp, alfa | Diferenciar datos, criterios sugeridos y resultados. Conservar alfa anterior para revisión si cambia el método |
| Cavitación | npshr y margen | Distinguir vacío, cero y valor de fabricante. Vincular al caudal, velocidad de giro y bomba seleccionada |
| Cisterna | usos, diasAut, bciL, cisHu, cisHs, cisBl, cisHsum, cisQa, cisDc | Preservar usos, autonomía, reserva, alturas, abastecimiento y número de cámaras |

- [ ] Revisar `EPShared.tsx`, `epAdapter.ts`, `epUnidades.ts`, `components/PressureEquipmentDesign.tsx` y `services/epService.ts`. Documentar para cada campo el valor inicial, rango, origen, persistencia y dependencias.
- [ ] Probar primero el almacenamiento de campos adicionales mediante `extra` y `EP_EXTRA_KEYS`. Verificar que la función de guardado conserva las claves y que la recarga respeta ceros, comas decimales y opciones manuales. Si requiere migración, actualizar versión del esquema y regenerar los tipos con el procedimiento del repositorio.
- [ ] No convertir un valor inválido en un valor sugerido sin avisar. Preservar índices válidos iguales a cero. Los datos incompletos deben impedir únicamente los resultados que dependan de ellos.
- [ ] Mantener las entradas de cisterna al pasar temporalmente a red. Excluirlas de cálculos, alertas y exportación mientras estén inactivas.
- [ ] Verificar proyecto nuevo, proyecto anterior, cambio de proyecto durante la carga, error de lectura, reintento y usuario de solo lectura. Evitar que un fallo de carga guarde valores iniciales encima de datos existentes.

**Aceptación A** · Abrir y cerrar un proyecto antiguo sin editar conserva los datos. Cambiar una opción, guardar y volver a abrir reproduce la selección. Toda diferencia de interpretación queda registrada.

## 3. B · Unificar el motor, las verificaciones y la memoria

### B1. Flujo único

1. Leer una instantánea del estado del proyecto activo, su país y el perfil asociado.
2. Normalizar una vez en `epAdapter.ts`. Usar internamente L/s, m, m.c.a., mm interiores, W y litros, con conversiones explícitas al operar en el Sistema Internacional.
3. Calcular en `epEngine.ts` y sus funciones puras de tuberías, cisterna y diagnóstico. Mantener precisión interna completa.
4. Entregar un resultado con entradas efectivas, valores derivados, origen de cada selección, supuestos, incidencias y datos ausentes.
5. Formatear al presentar o exportar. La interfaz, los gráficos y la memoria consumen ese resultado. La unidad de visualización puede variar sin alterar la selección.

### B2. Sustituir los cálculos paralelos

- [ ] Reemplazar la física de `epBase` en `utils/equipmentRows.ts` por la misma cadena de cálculo de la pantalla. Conservar las funciones públicas de tablas y alertas mientras se actualizan sus consumidores.
- [ ] Convertir `utils/pressureEquipmentTables.ts` en un formateador de los cuatro tramos adoptados. Revisar los demás usos de `components/ep/calcs.ts` antes de retirar el catálogo duplicado.
- [ ] Alinear `EPInputPage.tsx`, `EPVerificationPage.tsx`, `EPTankPage.tsx`, `EPInputModals.tsx` y el esquema guía. Eliminar el cálculo de demanda divergente en la página de entrada.
- [ ] En `components/workareaContent/reportTables/equipmentTables.ts` y `useReportTables.ts`, generar la vista previa, la descarga y el resumen a partir de datos recientes. Verificar exportación inmediatamente después de editar y sin visitar EPC durante la sesión.
- [ ] Mantener separados los informes de bomba de aguas residuales. Conservar sus contratos y pruebas.
- [ ] Conservar las selecciones de tablas de Informes mediante identificadores estables. Mapear las antiguas tablas combinadas a sus secciones nuevas, sin reactivar las que el usuario había desmarcado.

**Aceptación B** · Para el mismo proyecto coinciden caudal por bomba, HMT, arranque, parada, diámetros, velocidades, potencia comercial, volumen del tanque e incidencias. Comparar números antes del formato y comprobar también unidades y fórmulas impresas. Un proyecto vacío aparece como «Sin calcular».

## 4. C · Demanda, tuberías y presión

### C1. Definir los puntos de referencia

- [ ] Identificar en el esquema la acometida o nivel mínimo de agua, la brida de succión, la bomba, el sensor de descarga y el aparato crítico.
- [ ] Confirmar en la importación si el caudal principal ya incluye la alimentación de calentadores. Si existen escenarios independientes, evaluarlos completos. Evitar sumar demandas duplicadas o utilizar el caudal de una ruta con la pérdida de otra.
- [ ] Distinguir presión estática, residual y carga total. Identificar el lugar de medición de Pred y qué pérdidas hay entre ese punto y la bomba. Considerar la diferencia de carga de velocidad cuando corresponda.
- [ ] Para bombas iguales en paralelo, calcular el caudal unitario con las bombas en servicio. Excluir las reservas. Señalar si falta validar el reparto con curvas o si existen bombas diferentes.

### C2. Diámetros efectivos

Archivos principales · `epPipeSizing.ts`, `epCatalog.ts`, `epEngine.ts`, `epAdapter.ts` y `EPResultsPanel.tsx`.

- [ ] Representar colector de succión, colector de impulsión, ramal de succión por bomba y ramal de impulsión por bomba como cuatro registros independientes.
- [ ] Calcular el diámetro interior mínimo por continuidad con el caudal pertinente. Seleccionar la primera opción comercial cuyo diámetro interior cumpla la velocidad configurada.
- [ ] Mostrar material, diámetro nominal, diámetro interior, velocidad objetivo, velocidad real y origen. Ofrecer «Auto» y opciones válidas del catálogo con Editar activo.
- [ ] Resolver primero el diámetro adoptado. Usarlo en velocidad, pérdidas, sumergencia, presiones, potencia, esquema y memoria. El diámetro nominal no sustituye al interior.
- [ ] Si se cambia de material y falta la selección manual, conservar el dato original para revisión. Si ningún diámetro cumple, mostrar el exceso y evitar un falso «OK».
- [ ] Un diámetro manual disponible que exceda la velocidad se conserva y se marca. Volver a «Auto» restablece el recomendado.

### C3. Pérdidas del cuarto

- [ ] Mantener una modalidad rápida que documente los coeficientes y el incremento estimado de V24. Añadir modalidad detallada por tramos y una modalidad manual compatible con proyectos anteriores.
- [ ] En detalle, registrar tramo, accesorio, cantidad, método, coeficiente o pérdida de fabricante, diámetro y pérdida resultante. Separar singularidades y tubería recta. Evitar aplicar simultáneamente el porcentaje estimado y las longitudes reales.
- [ ] Para coeficientes K usar la velocidad de la sección de referencia. Para pérdidas de fabricante respetar su caudal y condiciones. Documentar el método elegido para la fricción lineal y validar sus parámetros.
- [ ] Sumar las pérdidas comunes más las de un camino activo por bomba. No sumar en serie todas las ramas paralelas. Distinguir accesorios instalados de los que intervienen en el camino de cálculo.
- [ ] En manual, separar aspiración e impulsión. Si solo existe un total histórico, usarlo una vez en la HMT y dejar pendiente la parte de aspiración necesaria para verificar cavitación.

### C4. Presiones y altura manométrica total

- [ ] Reconstruir desde el punto crítico hasta el sensor. Incorporar desnivel, pérdidas de distribución y presión residual objetivo. Separar margen de arranque, diferencial y presión objetivo.
- [ ] Desde el sensor hasta la fuente, sumar exclusivamente las cargas y pérdidas pendientes. En red comprobar el signo de la presión disponible. En cisterna probar nivel por encima y por debajo del eje.
- [ ] Distinguir altura requerida a caudal de diseño y condición de cierre. A caudal cero retirar las pérdidas por circulación. Comparar la condición real de cierre con la curva de la bomba y el control disponible.
- [ ] Revisar presión máxima por nivel y por componente con una referencia común. Separar límite del perfil, presión máxima de aparato y presión admisible del material. Considerar la condición de suministro máxima para sobrepresión.
- [ ] En `epDiagnostics.ts` y `EPParamsPanel.tsx` mostrar exactamente las magnitudes comparadas. Si la alarma evalúa parada frente al máximo admisible, imprimir ambas. Si faltan las cotas inferiores, indicar que la revisión por piso está incompleta.

**Aceptación C** · Con caudal fijo, reducir un diámetro interior aumenta la velocidad del tramo y las pérdidas locales correspondientes. Modificar únicamente la descarga no altera las pérdidas de aspiración a ese caudal. Ningún aviso presenta una desigualdad falsa.

## 5. D · Bomba, motor y cavitación

### D1. Potencia y selección

| Salida por bomba | Operación prevista | Presentación |
|---|---|---|
| Potencia hidráulica | ρ × g × Q por bomba × HMT, con Q en m³/s | W o kW |
| Potencia al eje | Potencia hidráulica dividida por eficiencia de bomba | kW y HP mecánicos |
| Entrada eléctrica del motor | Potencia al eje dividida por eficiencia del motor | kW eléctricos |
| Entrada del conjunto | Incluir eficiencia del variador cuando esté disponible y corresponda | kW con alcance explícito |
| Potencia mecánica de diseño | Aplicar el factor adoptado a la potencia mecánica de referencia | HP y kW |
| Potencia comercial | Primer motor apto del catálogo o selección manual comprobada | Valor de placa y margen |

- [ ] Validar que las eficiencias estén en el intervalo válido y que el factor tenga justificación. Evitar duplicar el margen si ya está incluido en la selección del fabricante.
- [ ] Distinguir potencia por unidad, demanda eléctrica simultánea y potencia total instalada con reservas. Evitar confundir equivalencias comerciales HP/kW con consumo eléctrico.
- [ ] Conservar una potencia manual insuficiente como incidencia visible. Si la demanda supera el catálogo, indicar «Fuera de catálogo». Si la fuente cubre la demanda, revisar la necesidad de bombeo antes de sugerir el motor más pequeño.
- [ ] Permitir registrar modelo, caudal, altura, rendimiento, potencia absorbida al eje y NPSH requerido en el punto seleccionado. Comprobar la envolvente operativa con la ficha disponible. Sin ficha, rotular «Predimensionamiento».

#### D1.1. Plan de mejoras de potencia y cierre de la auditoría

Las fases P1–P7 detallan la entrega D y sus pruebas en H e I. Se conservan las tres fases de remediación de la auditoría. Todas las tareas siguientes están pendientes.

| Fase | Mejora | Prioridad | Esfuerzo | Criterio de aceptación |
|---|---|---|---|---|
| P1 | Unificar el cálculo de potencia y sus verificaciones | Alta | Bajo | Motor, selector, diagnósticos y memoria usan el mismo requisito sin redondear. Una selección manual insuficiente se conserva y bloquea la emisión. |
| P2 | Corregir nomenclatura y presentación de potencias | Alta | Bajo | Cada valor de D1 indica magnitud, unidad y si corresponde a una bomba, al conjunto en servicio o al total instalado. Cambiar la unidad de presentación conserva la selección. |
| P3 | Diferenciar selección comercial NEMA e IEC | Alta | Medio | Elegir y guardar la serie comercial, su fuente y el valor nominal de placa. Probar catálogos en HP y en kW justo por debajo, en el límite y por encima de un escalón. |
| P4 | Documentar el factor de seguridad como criterio configurable | Media | Bajo | Mostrar y guardar el factor, su justificación y la potencia sobre la que se aplica. Comprobar que el margen se aplica una sola vez. El 1,25 del caso I1 es un dato de prueba. |
| P5 | Incorporar potencia máxima de la curva del fabricante | Alta | Medio | Registrar modelo, velocidad, impulsor, fuente, intervalo válido y máxima potencia absorbida al eje. Detectar un motor que cubre el punto de diseño pero queda corto en otro punto permitido. |
| P6 | Verificar operación de bombas en paralelo y con variador | Alta | Alto | Contrastar los puntos de operación con las curvas de las bombas y del sistema para cada combinación permitida de bombas activas y velocidades. Identificar el caso que exige mayor potencia por motor. |
| P7 | Incorporar pruebas de regresión y actualizar memorias | Alta | Medio | Reproducir I1, comparar con V24 y explicar las diferencias. Verificar que guardar, reabrir, previsualizar y descargar conserva los datos, el criterio de selección y los diagnósticos. |

**Orden de trabajo y dependencias**

- [ ] **Fase 0 · EPC-01.** Conectar los errores bloqueantes del motor con pantalla e Informes y recuperar el campo de altura neta positiva de aspiración requerida por el fabricante. Comprobar que las advertencias por sí solas permiten emitir. Fijar los resultados de referencia de A y B antes de P1.
- [ ] **Fase 1 · EPC-02 a EPC-05.** Recuperar los diámetros manuales y automáticos (EPC-02), resolver la selección manual de potencia en P1 (EPC-03), conservar aparatos personalizados (EPC-04) y unificar los límites de presión (EPC-05). Estabilizar caudales, pérdidas y presiones antes de validar curvas.
- [ ] Tras P1 se pueden preparar en paralelo las etiquetas de P2, los catálogos de P3 y los criterios de P4. Integrar los cambios compartidos del motor y del selector en secuencia. Completar P5 con la base de potencia definida en P4. Usar P5 en P6 y volver a comprobar la selección de P3 con el caso más exigente.
- [ ] **Fase 2 · EPC-06 y P7.** Actualizar las referencias a paneles retirados y cerrar la matriz de regresión. Añadir pruebas y filas de memoria con cada mejora. Reservar P7 para verificar el conjunto y registrar los resultados pendientes.

**Decisiones que deben quedar trazables**

- **P3.** Verificar las series comerciales NEMA (National Electrical Manufacturers Association) e IEC (International Electrotechnical Commission) con catálogos identificados. Separar la conversión física de unidades de la búsqueda del tamaño comercial. Conservar el valor original en proyectos sin serie identificada y pedir confirmación antes de sustituirlo.
- **P5 y P6.** Evaluar la potencia al eje dentro del intervalo operativo autorizado para cada configuración. Registrar el caudal, la altura, la velocidad y la cantidad de bombas en servicio del caso determinante. Excluir las reservas inactivas de la demanda simultánea. Si faltan curvas, límites o datos de velocidad, indicar «Predimensionamiento» y detallar qué falta verificar. No extrapolar fuera de la ficha.
- **P7.** Incluir como mínimo un motor manual insuficiente, uno manual igual al sugerido, retorno a automático, ambos catálogos, margen ya incluido, curva incompleta, una bomba, dos en paralelo, reserva y velocidad variable. La memoria debe mostrar potencia de referencia, factor aplicado, requisito final, placa seleccionada, margen y estado de verificación.

### D2. Cavitación en los dos modos

- [ ] Trasladar la verificación del NPSH, o altura neta positiva de aspiración, desde `EPTankPage.tsx` a Hidráulica y potencia. Conservar el enlace desde Cisterna.
- [ ] Calcular el disponible con presiones absolutas, presión de vapor por temperatura, elevación y pérdidas de aspiración efectivas. Si se usa presión manométrica en brida, tratar la carga de velocidad y las pérdidas previas de forma coherente.
- [ ] Mostrar disponible, requerido por fabricante, margen disponible, criterio adoptado, fuente y estado. El umbral orientativo de 3 m se presenta separado de la comprobación con fabricante.
- [ ] Si faltan NPSH requerido, condiciones de operación o margen aplicable, dejar la comprobación pendiente. Una condición físicamente inviable conserva su alerta aunque falten otros datos.

**Aceptación D** · Con la hidráulica fija, cambiar solo la eficiencia del motor altera la potencia eléctrica, sin cambiar la potencia al eje. Aumentar la pérdida en aspiración reduce el NPSH disponible en la misma cantidad. La comprobación funciona en red y cisterna.

## 6. E · Control y almacenamiento

### E1. Presiones y tanque hidroneumático

- [ ] Separar control de velocidad fija, variable y parámetros de fabricante. Registrar el significado de arranque, objetivo, reposo y parada por modo. Verificar que el diferencial sea válido y las presiones alcanzables.
- [ ] Mantener el redondeo de control independiente de la unidad de presentación. Si el controlador tiene una resolución propia, configurarla explícitamente y mostrar el valor adoptado.
- [ ] Calcular la precarga a partir del criterio del equipo o de un valor manual justificado. Mostrar presión de referencia, porcentaje y fuente. Evitar un porcentaje universal para todos los variadores.
- [ ] Calcular la fracción útil por Boyle con presiones absolutas cuando sea aplicable. En modo calculado, mostrarla en solo lectura. Permitir otra fracción únicamente como dato de fabricante identificado y con rango válido.
- [ ] Para ciclos de marcha y parada, comprobar el supuesto del caudal efectivo y el tiempo por ciclo en segundos. Verificar si el método de volumen útil con divisor cuatro aplica al modo de control elegido. En variadores considerar la lógica de reposo, el mínimo caudal estable y los tiempos del controlador.
- [ ] Unificar el máximo de arranques permitidos y la advertencia visual usando el dato del fabricante. Resolver la contradicción actual entre el valor inicial de 20 y el aviso por encima de 10.
- [ ] Mostrar volumen útil, volumen mínimo calculado, volumen comercial y capacidad útil disponible del tanque adoptado. Diferencial nulo o fracción inválida dejan el volumen sin determinar, nunca en 0 L por conversión de infinito.
- [ ] Diferenciar presión de parada, tarado de alivio y presión admisible. Mantener cualquier sugerencia de tarado como preliminar hasta verificar equipo, componentes y normativa aplicable.

### E2. Cisterna

- [ ] Separar consumo diario por uso, autonomía, reserva contra incendio y volumen útil de consumo. Mantener visibles las unidades y el origen de las dotaciones del país.
- [ ] Verificar que el área redondeada no reduzca la capacidad. Comprobar una y dos cámaras, disponibilidad con una aislada y caudal efectivo por toma. Mostrar la diferencia entre volumen teórico y construido.
- [ ] Revisar fondo, sedimentos, reserva, eje de toma, nivel mínimo, nivel máximo y borde libre en una sola referencia de cotas. Evitar que la succión de consumo utilice la reserva protegida.
- [ ] Comprobar sumergencia con diámetro y velocidad de la entrada real. Identificar el tipo de toma y la aplicabilidad de la correlación. Separar la comprobación de vórtices de la de cavitación.
- [ ] Distinguir reposición diaria y tiempo de llenado. Si no hay caudal de acometida, dejar pendiente. Si es cero con demanda positiva, indicar insuficiencia. Si solo existe reserva sin consumo, evitar generar geometría de área cero como solución válida.

**Aceptación E** · La suma de alturas coincide con el corte y el volumen construido. El cambio de una a dos cámaras modifica planta y dimensiones. La selección manual del tanque sobrevive al guardado y conserva la verificación correspondiente.

## 7. F · Distribución de la pestaña EPC

### F1. Navegación y criterios comunes

- [ ] En `components/PressureEquipmentDesign.tsx` mantener `PageNav` y usar identificadores internos estables. Cuando se oculta Cisterna, conservar la página lógica actual. Si el usuario estaba en Cisterna, volver a Datos de entrada y mantener el foco en la fuente.
- [ ] Reutilizar tarjetas, encabezados con iconos, tablas, controles, tooltips y estados de CivilFlow. Elegir un icono existente por función. Retirar números fijos de los títulos, incluida la duplicación del 7.
- [ ] Mantener Editar por grupo y respetar el permiso de escritura del proyecto. Los cálculos derivados son de solo lectura. Marcar dato importado, sugerido o manual sin depender únicamente del color.
- [ ] Aplicar los estilos dentro de EPC en `src/styles/pressureInputs.css`, `src/styles/tankGuide.css` y las hojas importadas por `src/styles/epTables.css`. Evitar cambios globales a las tablas de otras redes.
- [ ] Usar el ancho disponible del panel, descontando navegación y barras. Como punto de partida, probar tres columnas desde 1280 px útiles, dos entre 900 y 1279 px y una por debajo. Ajustar según el contenido medido, especialmente en Diámetros.
- [ ] Usar 8 px entre tarjetas, columnas independientes y altura según contenido. Reservar anchos compactos para unidad, estado y valor. Dar el espacio sobrante a la descripción o el esquema. Alinear valores numéricos a la derecha y estados al centro.
- [ ] Retirar columnas permanentes de fórmulas y conversiones redundantes. Llevar las explicaciones a ayuda accesible por teclado, dejando fórmula y sustitución completas en la memoria.
- [ ] Mantener un único desplazamiento vertical de página para contenido extenso. Evitar barras internas en tarjetas y dibujos. No reducir la fuente, recortar filas ni ocultar información para simular que todo cabe.

### F2. Composición por página

Los porcentajes son proporciones iniciales para escritorio. Cada columna agrupa las tarjetas en el orden indicado.

| Página | Primera columna | Segunda columna | Tercera columna |
|---|---|---|---|
| Datos de entrada | 30 % · Fuente, caudales y pérdidas | 37 % · Presiones, aparato crítico y cotas | 33 % · Bombas, operación y material |
| Cisterna | 30 % · Usos, consumo y reposición | 30 % · Geometría, reserva y niveles | 40 % · Planta o corte y dimensiones |
| Hidráulica y potencia | 32 % · Demanda, ambiente y fabricante | 36 % · Balance de HMT y cavitación | 32 % · Potencias, motor y margen |
| Control y tanque | 32 % · Control y presiones | 33 % · Precarga, ciclos y volúmenes | 35 % · Banda de presión y tanque |
| Diámetros y montaje | 45 % · Diámetros y pérdidas por tramo | 55 % · Montaje y leyenda | Integrada en el esquema |
| Verificaciones | 60 % · Incidencias y comprobaciones | 40 % · Especificación final | Integrada en la ficha |

**Datos de entrada** · Trabajar sobre `EPInputPage.tsx`, `EPInputToolbar.tsx`, las cuatro tarjetas de entrada y `EpProfileImportModal.tsx`.

- [ ] Barra superior con fuente, importar perfil, unidades, ver esquema, simbología y acceso a verificaciones. Evitar repetir el selector de fuente en la tabla.
- [ ] Separar las cotas de la tabla larga de presión. Colocar el aparato crítico junto a su mínimo y su intervalo de referencia. Mantener una explicación si se corrige una entrada fuera de rango.
- [ ] En dos columnas, agrupar caudales, pérdidas y bombas a la izquierda. A la derecha situar presiones, aparato y cotas. Verificar que la última tarjeta de una columna no tenga que esperar a la altura de su vecina.

**Cisterna** · Trabajar sobre `EPTankPage.tsx`, `TankUsageTable.tsx` y `epModals.tsx`.

- [ ] Sustituir la tabla larga por Usos, Capacidad, Geometría, Niveles y Reposición. Mantener las cantidades editables y totales junto a los usos.
- [ ] Retirar la altura fija de 44 vh del esquema donde produzca scroll anidado. Dar al dibujo una proporción estable y conmutar Planta/Corte en el mismo espacio.
- [ ] En dos columnas colocar usos y reposición a la izquierda, geometría y dibujo a la derecha. Si la lista de usos crece, mantener el resumen de capacidad visible al principio.

**Hidráulica y potencia** · Reorganizar `EPVerificationPage.tsx` y `EPParamsPanel.tsx`.

- [ ] Resumen superior de una línea con caudal total, caudal unitario, HMT, motor y configuración trabajo + reserva. En ancho reducido permitir dos líneas.
- [ ] Mostrar el balance con signo por concepto. Distinguir presión aportada por la red, diferencia de cota, pérdidas y presión requerida. El total debe poder reconstruirse desde las filas.
- [ ] Reunir selección manual, sugerencia y margen en una sola tarjeta. En dos columnas, ubicar demanda y balance a la izquierda, motor y cavitación a la derecha.

**Control y tanque** · Extraer la actual tabla 13 de `EPResultsPanel.tsx` a una vista dedicada. Una posible ubicación es `components/ep/EPControlPage.tsx`.

- [ ] Agrupar en una sola fila por presión el nombre, valor y unidad activa. Evitar filas adicionales solo para bar o psi.
- [ ] Colocar los campos de ciclos, caudal mínimo y precarga en la tarjeta que muestra sus efectos. Mantener la barra de presión junto al selector de control.
- [ ] En dos columnas, colocar control y gráfica a la izquierda, cálculo y selección del tanque a la derecha.

**Diámetros y montaje** · Reorganizar `EPResultsPanel.tsx` y el detalle de pérdidas.

- [ ] Una fila por tramo con caudal, diámetro mínimo, adoptado, velocidad real y estado. Mostrar diámetro interior y material en el detalle del selector. Retirar la segunda tabla de diámetros manuales después de verificar la migración.
- [ ] Bajo la tabla, separar succión e impulsión con subtotales. Mostrar el detalle de accesorios bajo demanda sin ocultar las pérdidas totales.
- [ ] Si la tabla requiere más ancho que el 45 %, pasarla a una fila completa sobre pérdidas y esquema. Mantener visibles todos los selectores y unidades.

**Verificaciones** · Crear una vista de diagnóstico separada de los paneles de cálculo. Una posible ubicación es `components/ep/EPChecksPage.tsx`.

- [ ] Encabezado con cantidades de errores, pendientes y advertencias. Mostrar las incidencias accionables primero, con opción de consultar cumplimientos.
- [ ] Ficha derecha con tipo de fuente, bombas activas y de reserva, punto unitario, altura de cierre requerida, motor, control, tanque, diámetros y condiciones de succión. Señalar los datos de fabricante no confirmados.
- [ ] En una columna priorizar las incidencias y colocar la ficha inmediatamente después. Conservar el acceso a la memoria configurada en Informes.

## 8. G · Esquemas y coherencia visual

| Esquema | Implementación | Prueba de aceptación |
|---|---|---|
| Guía de cotas | `EpGuidePanel.tsx` y `epSvgGuide.ts`. Mostrar el origen de cada altura, eje de bomba, sensor, aparato crítico y sentido del flujo | Verificar red, toma inundada y aspiración en elevación. Las cotas negativas conservan signo y los nombres largos caben |
| Montaje dinámico | Adaptar `svgMontaje` de V24 como componente SVG de EPC. Mantener el visor 3D independiente | Con 1+0, 2+1 y 3+1 se dibuja la cantidad exacta de bombas. Diferenciar reserva mediante trazo y texto |
| Planta y corte | `epSvgCis.ts`. Usar las mismas dimensiones, niveles y cámaras del cálculo | Con y sin reserva, una o dos cámaras. El nivel mínimo y la toma coinciden con el cálculo. Identificar vistas esquemáticas sin escala |
| Presión de control | `epSvgSetpoint.ts`. Calcular dominio con todos los valores válidos y margen a ambos lados | Probar límite por debajo del mínimo, por encima del paro, igual al objetivo y ausente. Ninguna etiqueta sale del dibujo |
| Tanque | Representar precarga, agua útil y conexión con los valores seleccionados | Diferenciar volumen nominal y útil. Evitar proporciones ficticias si falta una selección |

- [ ] En montaje representar fuente, colectores, aislamiento, retención, accesorios del camino activo, sensor, tanque y dispositivos de protección aplicables. Distinguir piezas sugeridas, confirmadas y de reserva. Verificar ubicación con el criterio técnico adoptado.
- [ ] Alimentar dibujo y detalle de pérdidas desde el mismo inventario. Si se elimina un accesorio opcional, su pérdida y símbolo desaparecen juntos. Una modificación de diámetro actualiza sus etiquetas.
- [ ] Usar fondo transparente, colores del tema y texto vectorial legible. Apuntar a 12–13 px efectivos para etiquetas a escala de escritorio. Llevar explicaciones largas a texto HTML y asegurar nombres accesibles para los SVG.
- [ ] Probar temas disponibles, impresión y alto contraste. Comprobar que las unidades de las etiquetas coinciden con la selección. Escapar texto de usuario si se conservan generadores de cadenas SVG.
- [ ] Comprobar qué datos consume realmente `components/epc3d/`. Si la escena es ilustrativa, identificarla como tal y evitar presentarla como un modelo calculado del proyecto.

## 9. H · Incidencias e Informes

- [ ] Cada regla devuelve identificador, ámbito, estado, valor medido, límite, unidad, explicación, acción, referencia y destino. Separar norma aplicable, criterio del proyecto, supuesto preliminar y requisito del fabricante.
- [ ] Usar los estados «Sin calcular», «Pendiente», «No cumple», «Advertencia», «Cumple» y «No aplica» con tratamiento consistente. No contar dos veces una incidencia mostrada en varias vistas.
- [ ] Resolver país y perfil antes de citar una norma. Si falta la referencia aplicable, identificarla como pendiente. Evitar presentar la succión directa como autorizada solo porque el balance hidráulico sea favorable.
- [ ] Reutilizar el patrón de incidencias de la red contra incendio. Abrir desde la página o el resumen del proyecto con el mismo detalle. Usar `ModalShell` o `ModalOverlay`, navegación por teclado y botón «Ir al dato» en blanco y negrita.
- [ ] Al navegar, cerrar el modal, activar EPC, abrir la página por identificador, desplegar el grupo, desplazar hasta el campo y marcarlo. Respetar Editar y solo lectura. No modificar datos durante la navegación.
- [ ] Si cambia el modo de suministro, retirar incidencias obsoletas. Al corregir un dato, recalcular la fila, el contador y el estado del resumen sin recargar.

| Incidencia | Destino | Comprobación tras corregir |
|---|---|---|
| Perfil incompleto | Datos de entrada → Importar perfil | Se conserva la procedencia y se actualiza la ruta crítica |
| Velocidad excesiva | Diámetros y montaje → tramo afectado | Cambian velocidad, pérdidas y resultados dependientes |
| Presión excesiva en un nivel | Control y tanque → presión de parada y detalle del piso | Se comparan magnitudes en la misma referencia |
| Falta curva de aspiración | Hidráulica y potencia → NPSH requerido | Deja de aparecer pendiente al completar condiciones y margen |
| Motor insuficiente | Hidráulica y potencia → potencia adoptada | Se conserva el dato manual hasta que el usuario lo cambie |
| Volumen insuficiente | Control y tanque → tanque comercial | Se actualiza la capacidad útil disponible |
| Reposición insuficiente | Cisterna → caudal de acometida | El cambio a red retira esta incidencia |

### H1. Memoria por categorías

- [ ] Organizar las tablas según las seis páginas. Mantener la selección independiente de cada tabla, la contracción por red y el orden elegido en Informes.
- [ ] Incluir entradas, hipótesis, unidades, fórmulas con sustitución, resultados adoptados y verificaciones. Permitir seleccionar los esquemas sin duplicar sus tablas.
- [ ] Excluir Cisterna cuando la fuente sea red. Conservar su selección para cuando vuelva a aplicar. La vista previa y los formatos de descarga existentes usan la misma lista filtrada.
- [ ] Comprobar saltos de página, títulos con su primera fila, encabezados repetidos, legibilidad de SVG y equivalencia numérica entre vista previa y documento generado. Detectar valores vacíos que hayan pasado a cero por formateo.

## 10. I · Pruebas y cierre

### I1. Caso numérico de referencia

Usar el caso del repositorio con red, 12,80 L/s, dos bombas en servicio y una de reserva, pérdida de distribución de 11,90 m, presión de entrada de 10 m, mínimo de 7,13 m, cotas de −2,50 y 31,70 m, margen de 2 m, banda de 5 m y pérdidas automáticas. Mantener el mismo catálogo y condiciones ambientales para comparar.

| Magnitud | Referencia previa | Criterio de comprobación |
|---|---:|---|
| Caudal por bomba | 6,40 L/s | Dividir por dos y verificar que la reserva no interviene |
| Descarga mínima | 53,23 m.c.a. | 34,20 + 11,90 + 7,13 |
| Arranque, objetivo y parada | 56 / 58,5 / 61 m.c.a. | Mantener si sigue activo el mismo control y resolución |
| Pérdidas internas | 1,43 m | Reproducir en modo rápido con accesorios originales |
| HMT | 49,93 m | 58,50 + pérdidas internas − 10 |
| NPSH disponible | 19,82 m | Verificar la referencia de Pred y pérdidas incluidas antes de conservarlo |
| Potencia de selección histórica | 8,11 HP | Identificar el uso de la eficiencia del motor en la selección anterior |
| Potencia mecánica preliminar | 7,30 HP | Con 72 % de eficiencia de bomba y factor 1,25, verificar por cálculo independiente |
| Motor preliminar | 7,5 HP | Primer tamaño del catálogo en ese supuesto. La curva puede exigir otro |
| Volumen útil y total anteriores | 28,80 / 448,75 L | Solo para reproducir el método anterior con sus hipótesis y precarga |

Conservar los valores sin redondear durante el cálculo. Para los ejemplos anteriores comparar el redondeo final a la precisión publicada. En pruebas de límites usar el valor interno y casos inmediatamente por debajo, igual y por encima.

### I2. Matriz mínima de regresión

| Caso | Acción | Resultado exigido |
|---|---|---|
| 01 | Abrir sin datos y exportar | Sin resultados inventados ni falso cumplimiento |
| 02 | Importar perfil y cambiar m.c.a., bar, psi y kPa | Magnitudes internas y selección invariantes |
| 03 | Introducir separador decimal con coma y punto | Mismo valor físico, sin truncamiento |
| 04 | Cambiar reservas dejando fijas las bombas operativas | Cambia inventario, no caudal unitario |
| 05 | Cambiar bombas activas | Se recalculan ramales, potencia y control dependiente |
| 06 | Cambiar DN 150 a DN 80 en succión y volver a Auto | Cambia la velocidad de 0,687 m/s en el caso original y se recupera al volver |
| 07 | Cambiar material sin equivalencia comercial | Selección pendiente y sin sustitución oculta |
| 08 | Usar solo pérdidas manuales totales | Se evita duplicación y se identifica la información faltante en succión |
| 09 | Cambiar altura, temperatura y cota mínima | Variación de NPSH coherente con el balance |
| 10 | Fijar parada 61, máximo 50 y HMT 49,93 | Si ambas presiones comparten referencia, el aviso muestra 61 frente a 50 |
| 11 | Fijar diferencial cero, eficiencia cero o caudal negativo | Explicación accionable, sin infinitos ni resultados ficticios |
| 12 | Ajustar precarga, ciclos y tanque manual | Cambia el volumen pertinente y se verifica el adoptado |
| 13 | Cambiar red → cisterna → red | Se conservan datos y se ocultan páginas, alertas y tablas inactivas |
| 14 | Una y dos cámaras, con y sin reserva | Geometría, caudales, planta y corte coherentes |
| 15 | Guardar, recargar y cambiar de proyecto | Se conservan valores propios, permisos y selección de tablas |
| 16 | Generar memoria tras editar sin esperar guardado remoto | Mismos datos vigentes en pantalla, resumen, vista previa y descarga |
| 17 | Abrir una incidencia desde Informes y corregirla | Destino exacto, foco correcto y contador actualizado |
| 18 | Editar desactivado y proyecto de solo lectura | Navegación y consulta disponibles, ninguna escritura |
| 19 | Simular fallo de carga y recuperación de conexión | No se sobrescribe el proyecto con valores iniciales |
| 20 | Cambiar selección de tablas y exportar | Solo aparecen las tablas elegidas, en el orden de la vista previa |

### I3. Validación visual

- [ ] Probar la aplicación completa a 1280×720, 1366×768, 1440×900 y 1920×1080, con zoom de 100 % y 125 %. Registrar el ancho útil real de la pestaña y distinguirlo del ancho de la ventana.
- [ ] Medir cada página con datos normales y extremos, textos largos, varias filas de usos e incidencias. Comprobar que no hay desplazamiento horizontal de página, elementos solapados, iconos cortados ni filas inaccesibles.
- [ ] Comparar a 1100 y 1450 px útiles con la auditoría preliminar. En la tabla antigua de control y tanque se observaron aproximadamente 697 y 546 px de alto en aislamiento. Registrar la altura del bloque equivalente y del conjunto de la página después del cambio.
- [ ] Revisar en particular los huecos bajo tablas cortas, el tamaño efectivo de textos SVG y la visibilidad de la última fila con las barras de navegación activas. Si el contenido necesita desplazamiento, mantener un solo recorrido vertical accesible.
- [ ] Probar orden de tabulación, foco al abrir y cerrar ayuda, lectura de estados sin depender del color, ampliación de texto y operación por teclado.

### I4. Ejecución y entrega

- [ ] Partir de las 48 pruebas anteriores de `epEngine.test.ts`, `epInputPage.test.tsx` y `equipmentRows.test.ts`. Ejecutarlas con `bun run test epEngine.test epInputPage.test equipmentRows.test`. Documentar toda expectativa histórica que deba cambiar.
- [ ] Añadir pruebas enfocadas del adaptador, persistencia, pérdidas, potencia, navegación por cinco páginas en red y seis en cisterna, generación de SVG, incidencias e informes. Incluir pruebas de consumidores directos después de cada fase.
- [ ] Revisar las diferencias de cada entrega y dejar constancia de datos de entrada, resultado previo, resultado nuevo y justificación. Verificar en especial que cambiar un criterio técnico no altere resultados independientes.
- [ ] Al preparar una publicación autorizada, seguir las comprobaciones de `AGENTS.md`. Mantener separadas la revisión del plan, la implementación y la publicación.

**Cierre** · La implementación queda lista para revisión cuando el proyecto de referencia puede recorrerse de principio a fin sin inconsistencias entre cálculo, esquema y memoria, y los casos sin datos suficientes se identifican explícitamente. La validación del diseño definitivo requiere el país, el proyecto, las condiciones de suministro y las curvas del equipo elegido.

## 11. Referencias para la revisión técnica

- Para potencia de bomba y distinción entre eje y conjunto, contrastar con [KSB, Pump efficiency](https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/pump-efficiency-1116510).
- Para definir el margen por aplicación, consultar [Hydraulic Institute, ANSI/HI 9.6.1](https://www.pumps.org/product/ansi-hi-9-6-1-rotodynamic-pumps-guideline-for-npsh-margin/).
- Para comprobar la geometría de entrada y sumergencia, usar [Hydraulic Institute, Submergence](https://datatool.pumps.org/pump-fundamentals/submergence).
- Para distinguir criterios de precarga según el tipo de control, revisar el [ejemplo de fabricante Grundfos](https://api.grundfos.com/literature/Grundfosliterature-3980901.pdf#page=7) y sustituirlo por la ficha del tanque seleccionado cuando se conozca.
