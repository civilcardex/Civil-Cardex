/**
 * Promoción de secciones sueltas a tramos calculables (extraída de pipeline.ts, H-08):
 * una sección marcada `sinConexion` que descarga en un nudo del árbol (derivación,
 * clúster del tronco, nudo partido o nodo con ramales conectados) deja de ser suelta y
 * se orienta hacia la raíz, en cadena desde la derivación hacia atrás.
 *
 * CONTRATO de acoplamiento con las filas: esta función solo LEE de las filas los campos
 * de conexión `de`, `a` (tramos), `nudoEntrada` y `con` (ramales), y solo ESCRIBE en las
 * sueltas `de`, `a`, `iniDibujo`, `finDibujo` y `sinConexion`. Claves, orden, accesorios
 * y el resto de columnas quedan intactos. Sin esto la cadena dibujada completa
 * (A→B→D→C) quedaba fuera del cálculo aunque todo se tocara en el plano.
 * Ej: tramo real A→B y sección suelta dibujada B→C: se promueve y se voltea a C→B.
 */
import type { TuberiaRow } from '../../../lib/rci/types.ts';

/** Promueve en sitio las filas `sinConexion` de `tramosRows` que alcanzan la red.
 *  `sinDeriv` = piso sin montante: no hay raíz desde la que alcanzar.
 *  `aristasExplicitas` (A-08): conexiones ya resueltas por la extracción (`de`→`a`). Si se
 *  pasan, la promoción NO lee columnas de presentación de las filas; si faltan, las deriva
 *  de `de`/`a` y `nudoEntrada`/`con` por compatibilidad. */
export function promoverSeccionesSueltas(
  tramosRows: TuberiaRow[],
  ramalesRows: TuberiaRow[],
  letraDeriv: string,
  sinDeriv: boolean,
  aristasExplicitas?: ReadonlyArray<{ de: string; a: string }>,
): void {
  const aristas = aristasExplicitas?.map((x) => ({ de: x.de, a: x.a })) ?? [
    ...tramosRows
      .filter((row) => !row.sinConexion)
      .map((row) => ({ de: String(row.de || ''), a: String(row.a || '') })),
    ...ramalesRows.map((row) => ({ de: row.nudoEntrada || '', a: String(row.con || '') })),
  ];
  /* Las secciones sinConexion salen en el orden DIBUJADO del trazo (de→a según ini/fin
   * del trazo), que puede ir al revés del flujo, y una arista explícita de presentación
   * puede venir igualmente invertida (conector trazado al revés que la extracción ya
   * resolvió). Para ALCANZAR todo se trata como arista NO dirigida: la componente de
   * la raíz es la misma antes y después de orientar, y la orientación (abajo) pone el
   * sentido. Ej: arista A→B y suelta B→C dibujada: B y C alcanzan la raíz y la suelta
   * queda C→B promovida, no colgada en sinConexion. */
  const sueltas = tramosRows
    .filter((row) => row.sinConexion)
    .map((row) => ({ row, de: String(row.de || ''), a: String(row.a || '') }));
  const alcanzables = new Set<string>();
  if (!sinDeriv) {
    const ady = new Map<string, string[]>();
    const enlazar = (x: string, y: string): void => {
      if (!x || !y) return;
      (ady.get(x) || ady.set(x, []).get(x)!).push(y);
      (ady.get(y) || ady.set(y, []).get(y)!).push(x);
    };
    for (const { de, a } of aristas) enlazar(de, a);
    for (const { de, a } of sueltas) enlazar(de, a);
    alcanzables.add(letraDeriv);
    const cola = [letraDeriv];
    while (cola.length) {
      const cur = cola.shift()!;
      for (const nb of ady.get(cur) || []) {
        if (alcanzables.has(nb)) continue;
        alcanzables.add(nb);
        cola.push(nb);
      }
    }
  }
  /* Orientación por DISTANCIA a la derivación (BFS no dirigido) de TODOS los tramos:
   * el orden dibujado (de = dónde nace el trazo) no dice el sentido del flujo. Un tramo
   * dibujado B→C con la raíz del lado de B salía C→B: C acumulaba dos salidas y B/D
   * quedaban «sin salida» con la red dibujada completa. Se voltea el tramo que descarga
   * del nodo MÁS LEJANO al más cercano. Con aristas explícitas el grafo sale de ellas
   * (A-08: sin leer columnas de presentación de las filas no-sueltas). */
  orientarTramosHaciaRaiz(tramosRows, ramalesRows, letraDeriv, sinDeriv, aristasExplicitas);
  for (const { row, de, a } of sueltas) {
    if (!alcanzables.has(a) && !alcanzables.has(de)) continue;
    delete row.sinConexion;
  }
}

/** Voltea cada tramo de `tramosRows` que quede al revés del flujo hacia la derivación (de
 *  más lejano → a más cercano en el BFS del grafo de conexiones). No toca extremos vacíos,
 *  tramos fuera del árbol ni su marca `sinConexion`. Ej: C→B dibujado con B del lado de la
 *  bomba pasa a B→C. Con `aristasExplicitas` el grafo se construye desde ellas más las
 *  propias sueltas (sin leer las columnas `de`/`a`/`nudoEntrada`/`con` de las filas
 *  no-sueltas ni de los ramales: A-08); sin ellas se deriva de las filas por
 *  compatibilidad. */
export function orientarTramosHaciaRaiz(
  tramosRows: TuberiaRow[],
  ramalesRows: TuberiaRow[],
  letraDeriv: string,
  sinDeriv: boolean,
  aristasExplicitas?: ReadonlyArray<{ de: string; a: string }>,
): void {
  if (sinDeriv) return;
  const ady = new Map<string, string[]>();
  const enlazar = (x: string, y: string): void => {
    if (!x || !y) return;
    (ady.get(x) || ady.set(x, []).get(x)!).push(y);
    (ady.get(y) || ady.set(y, []).get(y)!).push(x);
  };
  if (aristasExplicitas) {
    for (const { de, a } of aristasExplicitas) enlazar(de, a);
    for (const row of tramosRows)
      if (row.sinConexion) enlazar(String(row.de || ''), String(row.a || ''));
  } else {
    for (const row of tramosRows) enlazar(String(row.de || ''), String(row.a || ''));
    for (const row of ramalesRows) enlazar(String(row.nudoEntrada || ''), String(row.con || ''));
  }
  const dist = new Map<string, number>([[letraDeriv, 0]]);
  const cola = [letraDeriv];
  while (cola.length) {
    const cur = cola.shift()!;
    for (const nb of ady.get(cur) || []) {
      if (dist.has(nb)) continue;
      dist.set(nb, dist.get(cur)! + 1);
      cola.push(nb);
    }
  }
  for (const row of tramosRows) {
    const de = String(row.de || '');
    const a = String(row.a || '');
    const dd = dist.get(de);
    const da = dist.get(a);
    if (dd === undefined || da === undefined || da <= dd) continue;
    row.de = a;
    row.a = de;
    const iniTmp = row.iniDibujo;
    row.iniDibujo = row.finDibujo;
    row.finDibujo = iniTmp;
  }
}
