# Plan · Volver al EPC de 7/8 tablas, 3 páginas, guía, modales y SVG (como V24)

**Objetivo.** Restaurar la vista del módulo EPC (Equipo de Presión Constante) al estado de **3 páginas / 7 tablas numeradas en red y 8 en cisterna**, con la barra común (modo, Guía, Aparatos, Simbología, unidades), sus modales y sus SVG — **sin tocar la desmonolitización ni las mejoras del motor** hechas después.

**Interpretación de «desmonotilización».** Desmonolitización: la separación del motor EPC en módulos pequeños (`epTypes`, `epHydraulics`, `epControl`, `epTank`, `epCavitation`, `epPower`, `epCatalog`, `epEngine` como fachada) y de los paneles (`EPParamsPanel`, `EPPowerPanel`, `EPDiametersBlock`, `EPControlPanel`, `EPSetpointPanel`, `EPChecksPanel`). Se conserva tal cual está en `HEAD`.

---

## 1. Estado de referencia encontrado

- **Commit/snapshot deseado:** `6148fb10cd7eabf5b0114504085df201c2e88cfd`
- **Ref de T3:** `refs/t3/orchestration-v2/checkpoints/ZWRjMjg5ZThiZjg2MDIzMmQ4YWQ4YjdmNTU3Y2EyOTE/ordinal/374`
- **Fecha:** 2026-12-22 23:45:33 -0500 · **padre:** `51c945afa1`
- **No está en las ramas ni en tags**; solo existe ese checkpoint (rango con el mismo estado: ordinales 356 a 374).
- **Estado actual:** `HEAD` = `e801e19c`; el cambio que lo desplazó se consolidó en `e29e6ce5` («refactor(ep): rebuild pressure equipment module from the EPC plan», 2026-12-23 09:20:03) y `80d479ad` («test(e2e): follow the ep card title»). Working tree limpio.

### 1.1. Qué contiene el estado de referencia (374)

- **3 páginas en ambos modos** (`PressureEquipmentDesign.tsx`):
  1. «Datos y equipo» → `EPInputPage`
  2. «Hidráulica y potencia» → `EPVerificationPage section="params"`
  3. «Control y tanque» → `EPVerificationPage section="control"`
- **Red:** bloques numerados **1 a 7** (3 en página 1, 3 en página 2, 1 en página 3) + bloque sin numerar «Diámetros adoptados por tramo» + dibujo «Banda de presión del variador».
- **Cisterna:** bloques numerados **1 a 8** (1, 2 y 3. Cisterna en página 1; 4. Equipo sugerido, 5. Parámetros, 6. Altura en página 2; 7. Bombas y potencia, 8. Control en página 3) + «Diámetros adoptados por tramo» + dibujo.
- **Barra común a todas las páginas** (`EPInputToolbar`, debajo de `PageNav`): Succión directa (red) / Succión cisterna · Guía · Aparatos · Simbología · unidades m.c.a./bar/psi/kPa.
- **Modales** (`EPInputModals`): esquema guía (`EpGuiaModal` + `epSvgGuide`, con tokens del proyecto y ⓘ que resalta el grupo), presiones en aparatos (`EpAparatosModal`), simbología (`EpSimbologiaModal`), cisterna (`EpCisternaModal`, con usos/geometría/notas + Corte/Planta SVG) e importar Perfil (`EpProfileImportModal`).
- **SVG:** `epSvgGuide`, `epSvgSetpoint` (banda de presión con tokens del proyecto), `epSvgCis` (planta/corte centrados, colores legibles y rebose negro).
- **Sin:** página Cisterna, página Diámetros y montaje, página Verificaciones, `EPChecksPanel.tsx`, `epSvgMontaje.ts`, `tankLimits.test.ts` (estos dos últimos llegaron con el rebuild).

### 1.2. Qué lo desplazó (HEAD)

Añadido por el rebuild:
- Páginas **Cisterna** (solo en modo cisterna), **Diámetros y montaje** y **Verificaciones** → 5 páginas en red / 6 en cisterna.
- `EPChecksPanel.tsx`, `epHydraulics.ts`, `epPower.ts`, `epTank.ts`, `epCavitation.ts`, `epControl.ts`, `epTypes.ts`, `epSvgMontaje.ts`, `__tests__/tankLimits.test.ts`.
- Mejoras de motor y formulario: selección de potencia IEC/NEMA (`seriePot`, `potSelKw`), curva del fabricante (`modBomba`, `potMaxCurva`, `velBomba`), `opMin`, `tanqueSel`, verificación del tanque (`estadoTanque`), `predimensionamiento`, `EPDiametersBlock` exportado, `EPSetpointPanel`.
- `EPVerificationPage` con 5 secciones y `«Ir al dato»` (`irAlDato`, `CAMPO_PAGINA`, `CAMPO_ARIA` en `PressureEquipmentDesign`).

**Los estilos son idénticos** entre 374 y HEAD (`pressureInputs.css`, `tankGuide.css`, `pressureImport.css` no aparecen en `git diff 6148fb10cd HEAD`).

---

## 2. Qué NO se toca (protegido)

No revertir ni fusionar:
- Motor y módulos: `src/modules/civilflow/components/ep/{epEngine,epTypes,epHydraulics,epControl,epTank,epCavitation,epPower,epCatalog,epDiagnostics,epCistern,epPipeSizing,epAdapter,epCalcs,epUnidades,epAparatos}.ts`
- Persistencia y datos: `src/modules/civilflow/services/epService.ts`, `EPShared.tsx` (incluye campos nuevos `seriePot`, `potSelKw`, `fsJust`, `fsIncluido`, `modBomba`, `potMaxCurva`, `velBomba`, `opMin`), `utils/equipmentRows.ts`, `utils/pressureEquipmentTables.ts`.
- SVGs: `epSvgGuide.ts`, `epSvgSetpoint.ts`, `epSvgCis.ts`, `epSvgMontaje.ts` (se conserva el archivo; solo deja de mostrarse el montaje).
- Paneles y exportaciones: `EPParamsPanel` (default), `EPPowerPanel`, `EPDiametersBlock`; `EPControlPanel` + `EPSetpointPanel`; `EPChecksPanel`; `EPInputFlowsCard`, `EPInputPressuresCard`, `EPInputPumpsCard`, `EPInputToolbar`, `EPInputModals`, `EpGuidePanel`, `epModals`, `TankUsageTable`.
- Tests del motor: `epEngine.test.ts`, `tankLimits.test.ts`, `epService.test.ts`, `equipmentRows.test.ts`.
- Todo lo ajeno a EPC (RCI, sanitarias, gas, lluvias, suscripciones, CI, BD). **Sin migraciones.**

---

## 3. Fase 0 · Respaldo y línea base

- [ ] Crear una rama de respaldo desde `6148fb10cd` (para que el checkpoint no se pierda con `git gc`) y registrar el estado actual.
- [ ] Correr la línea base: `bun check`, `bun run test epEngine epInputPage epService equipmentRows tankLimits`.
- [ ] Guardar la lista exacta del diff: `git diff -w 6148fb10cd HEAD --stat -- src/modules/civilflow/components/PressureEquipmentDesign.tsx src/modules/civilflow/components/ep src/modules/civilflow/utils/equipmentRows.ts src/modules/civilflow/services/epService.ts`.

---

## 4. Fase 1 · `PressureEquipmentDesign.tsx`: volver a 3 páginas

Archivo: `src/modules/civilflow/components/PressureEquipmentDesign.tsx`

- [ ] Eliminar `CAMPO_PAGINA` (línea 23) y `CAMPO_ARIA` (línea 58): solo los usaba `irAlDato`.
- [ ] Eliminar `irAlDato` (línea 217) y el prop `onGo` que pasaba a `EPVerificationPage`.
- [ ] Dejar `pages` con exactamente 3 entradas en ambos modos (sin `Cisterna`, `Diámetros y montaje` ni `Verificaciones`):
  1. `Datos y equipo` → `<EPInputPage ep updEP unidad onVerGuia onImportar onCisterna />`
  2. `Hidráulica y potencia` → `<EPVerificationPage section="params" ep updEP unidad />`
  3. `Control y tanque` → `<EPVerificationPage section="control" ep updEP unidad />`
- [ ] Conservar: aviso `errorCarga`, `PageNav`, `EPInputToolbar` debajo de `PageNav`, banner de `alertas` (ya existía en 374), `cf-network-sheet` y `EPInputModals`; autoguardado y `useEpSincronizado` intactos.
- [ ] Quitar imports que queden sin uso (`useCallback` solo si ya no se usa; `isRed` sigue usado por la barra).
- [ ] **Aceptación:** el nav muestra solo los 3 rótulos tanto en red como en cisterna; la barra (modo, Guía, Aparatos, Simbología, unidades) aparece en las 3.

---

## 5. Fase 2 · `EPVerificationPage.tsx`: volver a las 2 secciones

Archivo: `src/modules/civilflow/components/ep/EPVerificationPage.tsx`

- [ ] Cambiar la firma a `section: 'params' | 'control'` (quitar `'diametros' | 'checks' | 'cisterna'`).
- [ ] Quitar imports y ramas de `EPChecksPanel`, `EPDiametersBlock` y `svgMontaje`; quitar `onGo`.
- [ ] `params` (página 2) → `ep-grid-3`:
  - `{!calc.isRed && <EPInputPumpsCard … />}` (en cisterna da el bloque 4; en red no aparece)
  - `<EPParamsPanel calc={calc} unidad={unidad} />` (ya trae 4/5 Parámetros, Altura y «Diámetros adoptados por tramo»)
  - `{calc.isRed && potencia}` (`EPPowerPanel` → bloque 6 en red)
- [ ] `control` (página 3):
  - Red: `ep-grid-2` con `<EPControlPanel calc unidad />` (bloque 7) y `<EPSetpointPanel calc unidad />` (dibujo «Banda de presión del variador»), en secciones separadas.
  - Cisterna: `flex-col-8` → `ep-grid-2` con `potencia` (bloque 7 «Bombas y potencia») y `EPControlPanel` (bloque 8), y debajo `EPSetpointPanel`.
- [ ] Mantener `calc = useMemo(() => calcEpc(ep), [ep])` y los estados locales `editBombas` / `editPComercial`.
- [ ] **Aceptación:** numeración resultante: red → 4,5,6 en `params` y 7 en `control`; cisterna → 4 (`EPInputPumpsCard`),5,6 en `params` y 7,8 en `control`; el dibujo aparece siempre al final de la página 3.

---

## 6. Fase 3 · Conservar los módulos desmonolitizados sin ruta

- [ ] **No borrar** `EPChecksPanel.tsx`, `EPDiametersBlock` (export de `EPParamsPanel.tsx`), `epSvgMontaje.ts`, `EPSetpointPanel` ni sus tests: quedan exportados como módulos independientes (la desmonolitización sigue viva aunque no haya página).
- [ ] Decisión recomendada: `EPChecksPanel`, `epSvgMontaje` y la sección `diametros` quedan **sin ruta en el nav** (no existían en 374). Alternativa si se quieren accesibles: un botón modal en la barra, sin tocar la estructura de 3 páginas (no recomendado por defecto: la barra de 374 es Guía/Aparatos/Simbología).
- [ ] `EPParamsPanel` default: conservar el orden actual (4 Parámetros → 5 Altura → «Diámetros adoptados por tramo»), igual que 374. `EPDiametersBlock` sigue exportado para reutilización.
- [ ] `EPControlPanel`: decidir si se conservan las 4 filas nuevas del rebuild (Volumen adoptado, Volumen útil disponible del adoptado, Volumen útil requerido, Verificación del tanque). **Recomendado: conservarlas** (funcionalidad de `epTank.estadoTanque`, no cambia la numeración de bloques). Si se busca idéntico a 374, quitarlas es un cambio local de 4 filas.
- [ ] `EPInputPumpsCard`: conservar los campos añadidos (`tanqueSel`, `opMin`, `potSelKw` IEC) porque los usa el motor actual; no rompen las tablas 3/4.

---

## 7. Fase 4 · Página 1, barra, modales y SVG (verificar, sin cambios)

- [ ] `EPInputPage.tsx`: ya coincide con 374 — fila de 3 columnas (`ep-grid-3`): **1. Caudal y pérdidas** (`EPInputFlowsCard`), **2. Presiones y cotas** (`EPInputPressuresCard`), y **3. Equipo sugerido** (`EPInputPumpsCard`) en red o **3. Cisterna** (con «Usos y geometría ▸» → modal) en cisterna.
- [ ] `EPInputToolbar.tsx`: modo red/cisterna, Guía, Aparatos, Simbología, unidades (sin botón Cisterna). Igual a 374.
- [ ] `EPInputModals.tsx` + `EpGuidePanel.tsx` + `epModals.tsx`: guía (`epSvgGuide` con tokens `--af`, `--san`, `--txt`, `--txt3`, `--line`, `--err`, `--warn`), aparatos, simbología, cisterna e importar Perfil. Igual a 374.
- [ ] SVG: `epSvgGuide.ts`, `epSvgSetpoint.ts` (colores del proyecto, dominio con todas las marcas, `poffmax` fuera de escala incluido), `epSvgCis.ts` (paleta legible, corte centrado a 350 de ancho, rebose negro, cajas `#8a9496`). No modificar.
- [ ] Estilos: `pressureInputs.css` (tablas Concepto/Valor/Unidad, columna Valor 290 px, fuente 14/13 px, valores mono negrita centrados, 2 decimales con punto, cabecera Concepto 12 px), `tankGuide.css` (columnas Concepto 12 px, valores 14 px, modal cisterna, estados). No modificar salvo lo que pida la fase 5.

---

## 8. Fase 5 · Tests y verificación

Archivo principal: `src/modules/civilflow/components/ep/__tests__/epInputPage.test.tsx`

- [ ] Actualizar el test de navegación: las 3 páginas en ambos modos → `['Datos y equipo', 'Hidráulica y potencia', 'Control y tanque']`.
- [ ] Eliminar o reescritura del test «Ir al dato abre el selector de potencia en %s» (dependía de la página Verificaciones). Opción: mantenerlo en un test aislado de `EPChecksPanel` si se conserva el componente.
- [ ] Mantener los tests de tablas de entrada (red y cisterna) y de `EPInputToolbar`.
- [ ] Ajustar la distribución de bloques a: `['red','params',[4,5,6]]`, `['red','control',[7]]`, `['cisterna','params',[4,5,6]]`, `['cisterna','control',[7,8]]` y la fórmula de `6. Altura · HMT = P objetivo + Hf_otros + (z_bomba − z_cis) + Hf_suc` en cisterna.
- [ ] Añadir/ajustar test de que la barra (`.ep-un-seg`, `[data-modo="red"]`, botones Guía/Aparatos/Simbología) está en las 3 páginas en ambos modos.
- [ ] Verificar que `EPInputPage` en cisterna NO muestra «Equipo sugerido» y sí «3. Cisterna» (ya cubierto).
- [ ] Dejar intactos `epEngine.test.ts`, `tankLimits.test.ts`, `epService.test.ts`, `equipmentRows.test.ts`; si algún texto cambia, actualizar solo ese texto.
- [ ] Ejecutar:
  - `bun check`
  - `bun run test epEngine epInputPage epService equipmentRows tankLimits reportSelection pumpReport`
  - `bun lint --no-script src/modules/civilflow/components/PressureEquipmentDesign.tsx src/modules/civilflow/components/ep/EPVerificationPage.tsx src/modules/civilflow/components/ep/__tests__/epInputPage.test.tsx`
  - Opcional visual: render Chromium a 1920/1366/1280 en red y cisterna comprobando 3 columnas en páginas 1 y 2, 2 columnas en página 3, sin scroll horizontal.

---

## 9. Fase 6 · Cierre

- [ ] `git diff --stat`: solo deben cambiar `PressureEquipmentDesign.tsx`, `EPVerificationPage.tsx` y `epInputPage.test.tsx` (± algún test de página).
- [ ] Confirmar que ningún archivo del motor cambió: `git diff --name-only HEAD -- src/modules/civilflow/components/ep/epEngine.ts src/modules/civilflow/components/ep/epHydraulics.ts src/modules/civilflow/components/ep/epPower.ts src/modules/civilflow/components/ep/epTank.ts src/modules/civilflow/components/ep/epCavitation.ts src/modules/civilflow/components/ep/epControl.ts src/modules/civilflow/components/ep/epTypes.ts` debe salir vacío.
- [ ] `bun check` + suites EPC en verde.
- [ ] **No commit ni push sin orden explícita** (regla del repo).

---

## 10. Riesgos y decisiones abiertas

| Punto | Efecto | Decisión recomendada |
|---|---|---|
| Página Verificaciones (`EPChecksPanel`) sin ruta | El diagnóstico detallado con «Ir al dato» deja de verse en pantalla; las alertas siguen en el banner y el motor/memoria los siguen calculando | Conservar el archivo (desmonolitización) y no mostrar |
| Página Diámetros y montaje (`EPDiametersBlock` + `epSvgMontaje`) | El esquema de montaje deja de mostrarse; los diámetros adoptados siguen en la página 2 (bloque sin numerar) | Conservar ambos archivos; no mostrar el montaje |
| Página Cisterna | El resumen de cisterna como página desaparece; queda la tabla 3 + modal | Ya existía el modal en 374 |
| «Diámetros adoptados por tramo» (sin número) | En 374 estaba en la página 2 | Mantener; si se quiere solo 7/8 numeradas, quitarlo es 1 línea |
| Filas nuevas en Control (volumen adoptado/útil/verificación) | Añadidas por el rebuild | Conservar (no cambian numeración) |
| Potencia IEC/NEMA, curva, opMin, tanqueSel | Añadidas por el rebuild | Conservar (ya en EPData/extra/engine) |
| Tests de página | `epInputPage.test.tsx` espera 5 páginas y «Verificaciones» | Actualizar en la fase 5 |

---

## 11. Criterio de aceptación final

1. `PageNav` con 3 botones en red y en cisterna: **Datos y equipo · Hidráulica y potencia · Control y tanque**.
2. Red: bloques **1–7** + «Diámetros adoptados por tramo» + dibujo **Banda de presión del variador**. Cisterna: bloques **1–8** + «Diámetros adoptados por tramo» + dibujo.
3. Barra superior con modo red/cisterna, Guía, Aparatos, Simbología y unidades en las 3 páginas.
4. Modales de Guía, Aparatos, Simbología, Cisterna (usos/geometría + Corte/Planta) e Importar Perfil operativos.
5. Motor y módulos desmonolitizados intactos (git diff vacío en ellos) y tests del motor en verde.
6. Sin migración de BD ni cambios fuera de EPC.
