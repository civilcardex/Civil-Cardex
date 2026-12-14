// El pipeline de extracción de UNA red RCI por piso: elige el montante de derivación, camina
// el tronco remoto→derivación, conecta ramales por proximidad (pasadas a punto fijo), reparte
// nudos con letras, conectores a mano y piezas de tronco, y arma las filas R/T del estado.
// Ej: extraerRedDePiso(piso, 5.3, avisos) con la planta del ejemplo → raiz 'C', bajada 2.80.
import { num } from '../../../lib/rci/hydraulics.ts';
import { factorMPorPx } from '../../../lib/PlanoEngine/planoCoords.ts';
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { BajanteRaw, DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { esEtiquetaRociador, numeroRociador } from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import {
  TOL_PUNTO,
  TOL_BAJANTE,
  UMBRAL_GIRO,
  GAP_NUDO,
  contarRociadores,
  contarRociadoresTotal,
  teesEnVertice,
  leerAltDeriv,
  leerMaterial,
  leerDn,
  extremos,
  masCercanoEnPolilinea,
  totalPxDe,
  lonSeg,
  anguloEntre,
  accesoriosDe,
  dirSalidaTronco,
  mejorConexion,
  tolContactoDe,
  esDerivFinal,
  arranqueTroncoSinDeriv,
  ALT_DERIV_DEF,
} from './puras.ts';
import type { AvisoRci, Punto, TrazoDib, RedDePiso } from './types.ts';
import { promoverSeccionesSueltas } from './promoteSections.ts';
import { aplicarAccesoriosGeometricosConector, filaDeConector } from './connectorRows.ts';
import { filaDePiezaTronco } from './trunkRow.ts';
import { caminarTronco, puntoEnTronco } from './trunk.ts';
import { filaDeRamal } from './ramalRow.ts';
import { filasDeSeccionesPartidas } from './ramalSplitRows.ts';
import { recopilarContactosSplit, type SplitHit } from './splitContacts.ts';
import { asignarNumerosRociador, numerosRociadorEn } from './sprinklerNumbers.ts';
import { caminarConectores } from './connectorWalk.ts';
import { calcularPiezasTronco } from './trunkPieces.ts';
import { crearNextAutoClave, crearNombresPropios, nudosDeConexiones } from './nodes.ts';
import { asignarClavesSueltas, clusterizarHits, letraDeCluster } from './looseClusters.ts';
import { filasDeSeccionesSueltas } from './looseRows.ts';
import { aplicarTeesDeInterseccion } from './teeIntersections.ts';

/** El montante de derivación de la red: el que recibe al trazo MÁS CERCANO (por código ini/fin
 *  la distancia es 0 — manda el libro del dibujo). Devuelve el montante, su posición y el
 *  EXTREMO del trazo que hace contacto. */
function derivacionDe(
  trazos: readonly TrazoDib[],
  montantesDib: readonly BajanteRaw[],
): { montDer: BajanteRaw; posMont: Punto; pDer: Punto; trazo: TrazoDib; esA: boolean } | null {
  for (const m of montantesDib) {
    const mp = { x: m.x || 0, y: m.y || 0 };
    let mejor: { t: TrazoDib; esA: boolean; d: number } | null = null;
    for (const t of trazos) {
      const porCodigoFin = String(t.el.fin || '') === m.code;
      const porCodigoIni = String(t.el.ini || '') === m.code;
      const tolMont = Math.max(TOL_BAJANTE, tolContactoDe(t));
      const dA = porCodigoIni ? 0 : Math.hypot(t.a.x - mp.x, t.a.y - mp.y);
      const dB = porCodigoFin ? 0 : Math.hypot(t.b.x - mp.x, t.b.y - mp.y);
      if (dA < tolMont && (!mejor || dA < mejor.d)) mejor = { t, esA: true, d: dA };
      if (dB < tolMont && (!mejor || dB < mejor.d)) mejor = { t, esA: false, d: dB };
    }
    if (mejor)
      return {
        montDer: m,
        posMont: mp,
        pDer: mejor.esA ? mejor.t.a : mejor.t.b,
        trazo: mejor.t,
        esA: mejor.esA,
      };
  }
  return null;
}

/** Arma la red RCI de un piso desde sus trazos: camina el tronco desde el montante, reparte
 *  nudos (letras), ramales (R1…) y tramos (T1…) en el orden del dibujo (remoto primero). */
export function extraerRedDePiso(
  piso: { planId: string; label: string; doc: DrawingData | null },
  techo: number,
  avisos: AvisoRci[],
): RedDePiso {
  const vacio: RedDePiso = {
    red: null,
    idMont: '',
    nombreMont: '',
    matMont: '',
    dnMont: '',
    altDeriv: null,
  };
  const doc = piso.doc;
  if (!doc) return vacio;

  /* Los gabinetes dibujados NO alimentan el estado (ped. usuario 2026-12-10): ninguna
   * info de gabinetes sale del dibujo — la salida de cada piso se define en Pisos del
   * edificio y el visor solo AVISA en su franja S/L si falta dibujar el GAB. */

  const trazos: TrazoDib[] = [];
  let orden = 0;
  for (const el of doc.ramales || []) {
    if (el.net !== 'rci' || el.tipo === 'tributario') continue;
    const ext = extremos(el);
    if (!ext) continue;
    trazos.push({
      el,
      id: `${piso.planId}|${el.id}`,
      a: ext[0],
      b: ext[1],
      L: num(el.totalL) ?? 0,
      roci: contarRociadores(el),
      rociTot: contarRociadoresTotal(el),
      acc: accesoriosDe(el),
      mat: leerMaterial(el),
      dn: leerDn(el),
      orden: orden++,
    });
  }
  if (trazos.length === 0) return vacio;

  const montantesDib: BajanteRaw[] = [];
  for (const b of (doc.bajantes || []) as BajanteRaw[]) {
    if (b.net !== 'rci' || b.tipo !== 'montante' || (b as { isFantasma?: unknown }).isFantasma)
      continue;
    montantesDib.push(b);
  }
  /* PROYECCIÓN (XFG): en pisos superiores el montante NO se redibuja — llega la proyección del
   * piso inferior (crossFloorGhosts de la red rci). Cuenta como punto de derivación igual que
   * un montante real (mismo code/x/y); sin esto P2 decía «ningún montante conectado» con la
   * red bien dibujada. Ej: BRCI1 proyectado en P2 arranca la red de ese piso. */
  for (const g of (doc.crossFloorGhosts || []) as Array<{
    net?: string;
    code?: string;
    x?: number;
    y?: number;
  }>) {
    if (g.net !== 'rci' || !g.code || g.x == null || g.y == null) continue;
    montantesDib.push({
      code: g.code,
      x: g.x,
      y: g.y,
    } as BajanteRaw);
  }

  /* Etiquetas de trazos para los avisos (ped. usuario 2026-11-18: «qué tramo o montante»):
   * lista la etiqueta del dibujo (RRCI5) — cap 6 + «y N más» para no llenar la pantalla. */
  const etiquetasDe = (ts: TrazoDib[]): string => {
    const lbls = ts.map((t) => t.el.id);
    const visibles = lbls.slice(0, 6).join(', ');
    return lbls.length > 6 ? `${visibles} y ${lbls.length - 6} más` : visibles;
  };

  const deriv = derivacionDe(trazos, montantesDib);
  /* Sin montante conectado el piso TAMBIÉN se exporta (filas R de todos los ramales con
   * rociadores + tramos/conectores detectados): el tronco se orienta desde una punta libre de
   * la cadena sin rociadores (elección determinista, arranqueTroncoSinDeriv) y la raíz queda
   * vacía — computeRed avisa «falta el nudo de conexión». Aquí NO se inventa montante,
   * alimentación ni demanda: sin derivación, altDeriv es null y no hay bajada ni codos de
   * bajada en las filas. */
  const sinDeriv = !deriv;
  const montDer: BajanteRaw | null = deriv ? deriv.montDer : null;
  const arranque: Punto = sinDeriv ? arranqueTroncoSinDeriv(trazos) : { x: 0, y: 0 };
  const posMont: Punto = deriv ? deriv.posMont : arranque;
  const pDer: Punto = deriv ? deriv.pDer : arranque;

  /* Tronco: cadena de trazos SIN rociadores desde la derivación hacia lo remoto.
   * La caminata vive en trunk.ts (M-02). */
  const { enTronco, flujoDesdeFin, troncoPos, totalTronco } = caminarTronco(
    trazos,
    pDer,
    esDerivFinal,
  );

  /* Punto del TRONCO en una posición de arco: nombra clústeres desde el tronco (trunk.ts). */
  const puntoTroncoEn = (pos: number): Punto | null => puntoEnTronco(troncoPos, pos);

  /* Apeaduras de ramales: cada ramal se conecta donde su punta más cercana toca el tronco o el
     montante; si toca otro ramal ya conectado (cadena), hereda su nudo. Pasadas hasta punto
     fijo: los eslabones lejanos entran cuando su vecino ya está conectado. */
  const conexiones = new Map<number, { pos: number; punto: Punto }>();
  /* m/px del doc (tolerancia de paralelos copia pura: su separación en px sale de aquí). */
  const mPorPx = factorMPorPx(num((doc as { scaleM?: unknown }).scaleM) || 0.5);
  let quedan = true;
  while (quedan) {
    quedan = false;
    for (const t of trazos) {
      if (t.roci === 0 || conexiones.has(t.orden)) continue;
      const mejor = mejorConexion(t, troncoPos, posMont, totalTronco, trazos, conexiones, mPorPx);
      if (mejor) {
        conexiones.set(t.orden, mejor);
        quedan = true;
      }
    }
  }
  /* Nudos: clústeres de conexiones por posición (m a lo largo del tronco). Los que caen sobre
     la derivación (± GAP_NUDO) SON la derivación: su letra es la última. */
  /* Nombres propios, nudos por posición y claves automáticas viven en nodes.ts (M-02).
   * El nombre digitado por el usuario manda sobre los códigos automáticos del motor. */
  const { nombrePropioDe, nombreEnPunto, nombresUsuario } = crearNombresPropios(
    trazos,
    montantesDib,
  );
  const porPos = [...conexiones.entries()]
    .map(([orden, c]) => ({ orden, pos: c.pos, punto: c.punto }))
    .sort((x, y) => x.pos - y.pos || x.orden - y.orden);
  const { nudos, letraDeriv, nombreDerivU, conDe, letrasDePos } = nudosDeConexiones({
    porPos,
    totalTronco,
    gapNudo: GAP_NUDO,
    puntoTroncoEn,
    nombreEnPunto,
    deriv: !!deriv,
    posMont,
  });
  const { nextAutoClave, clavesUsadas } = crearNextAutoClave(nudos, letraDeriv, nombresUsuario);

  /* TEES DEFINIDAS sobre trazos YA CONECTADOS (orig. usuario: «RRCI7 llega a B»): cuando la
   * punta de un trazo trae nombre propio (ini/fin real) y apoya sobre el CUERPO de un ramal
   * conectado a la red, ese punto es un nudo definido AUNQUE el anfitrión no sea suelto: el
   * anfitrión se parte ahí (abajo, en sus filas) y la punta pasa a conectar en esa clave.
   * Sin esto B no existía como nudo alimentable y el solver avisaba «ningún ramal llega». */
  /* La recopilación de contactos (puntas con nombre sobre anfitriones conectados, en el
   * mismo orden del dibujo) vive en splitContacts.ts; aquí quedan los clústeres, las claves
   * automáticas y la reasignación de la conexión de cada punta. */
  const splitCrudos: SplitHit[] = recopilarContactosSplit({ trazos, conexiones, nombrePropioDe });
  const tolClusterSvg = Math.max(TOL_PUNTO, ...trazos.map((t) => tolContactoDe(t)));
  const splitPorOrden = new Map<number, { frac: number; key: string; nombre: string }[]>();
  const splitPuntos: { punto: Punto; key: string; nombre: string; host: TrazoDib }[] = [];
  const splitOrigCon = new Map<number, string>();
  {
    const clusters: { punto: Punto; nombre: string; key: string; hits: SplitHit[] }[] = [];
    for (const h of splitCrudos) {
      let c = clusters.find(
        (cl) => Math.hypot(cl.punto.x - h.punto.x, cl.punto.y - h.punto.y) < tolClusterSvg,
      );
      if (!c) {
        c = { punto: h.punto, nombre: h.nombre, key: nextAutoClave(), hits: [] };
        clusters.push(c);
      }
      c.hits.push(h);
    }
    for (const c of clusters) {
      splitPuntos.push({ punto: c.punto, key: c.key, nombre: c.nombre, host: c.hits[0].host });
      for (const h of c.hits) {
        const arr = splitPorOrden.get(h.host.orden) || [];
        if (!arr.some((s) => s.key === c.key))
          arr.push({ frac: h.frac, key: c.key, nombre: c.nombre });
        splitPorOrden.set(h.host.orden, arr);
        if (!splitOrigCon.has(h.host.orden))
          splitOrigCon.set(h.host.orden, conDe.get(h.host.orden) || '');
      }
    }
    /* La punta con nombre pasa a conectar en la clave creada: es la conexión que el
     * usuario definió ahí, y manda sobre la herencia difusa de mejorConexion (que
     * puede haber ganado por la otra punta). El anfitrión conserva su clave original
     * para el tramo inferior. */
    for (const c of clusters) {
      for (const h of c.hits) {
        if (h.tip.roci === 0) continue;
        conexiones.set(h.tip.orden, {
          pos: conexiones.get(h.host.orden)?.pos ?? conexiones.get(h.tip.orden)?.pos ?? 0,
          punto: h.punto,
        });
        conDe.set(h.tip.orden, c.key);
      }
    }
  }
  const claveSplitEn = (punto: Punto): string | null => {
    for (const sp of splitPuntos) {
      const tol = Math.max(TOL_PUNTO, tolContactoDe(sp.host));
      if (Math.hypot(sp.punto.x - punto.x, sp.punto.y - punto.y) < tol) return sp.key;
    }
    return null;
  };

  /* TRAMOS ENTRE NUDOS trazados a mano: la caminata a punto fijo (letraDeContacto +
   * bucle de progreso) vive en connectorWalk.ts (M-02b); recibe por referencia los
   * registros vivos de nudos y claves, y muta ahí los nudos nuevos que crea.
   * H-03: los contactos que la caminata acepta sobre ramales sueltos quedan registrados
   * (nombre → clave + punto) para que la pasada de sueltos reutilice la MISMA clave del
   * conector en ese punto físico, en vez de asignar otra y desconectar el grafo. */
  const clavePorNombre = new Map<string, { clave: string; punto: Punto }>();
  // Las secciones sueltas también pueden tocar una tee ya registrada al partir un ramal.
  const registrosContacto = splitPuntos.map(({ nombre, key, punto }) => ({
    nombre,
    clave: key,
    punto,
  }));
  const { conectores, enConector } = caminarConectores({
    trazos,
    troncoPos,
    posMont,
    totalTronco,
    conDe,
    conexiones,
    mPorPx,
    letraDeriv,
    nudos,
    letrasDePos,
    clavesUsadas,
    registrarContacto: (nombre, clave, punto) => {
      registrosContacto.push({ nombre, clave, punto });
      clavePorNombre.set(nombre, { clave, punto });
    },
    nextAutoClave,
    nombreEnPunto,
    claveSplitEn,
    enTronco,
  });

  /* Trazos sin rociadores fuera del tronco y sin dos contactos de red: se exportan igual como
     filas T (secciones, sin cálculo hidráulico — los muestra la tabla de Tramos con su L del
     dibujo, no la de Ramales). SIN aviso (ped. usuario 2026-12-09: no importa que no toquen
     dos elementos de la red). */
  const huerfanosT = trazos.filter(
    (t) =>
      t.roci === 0 && !enTronco.has(t.orden) && !enConector.has(t.orden) && !esDerivFinal(t.el),
  );
  const huerfanoSet = new Set(huerfanosT.map((t) => t.orden));

  /* Piezas de tronco entre posiciones de nudo consecutivas; los accesorios se reparten por su
     posición. La primera pieza (extremo remoto sin nudo) se fusiona con la siguiente: T1 nace
     en el primer nudo y su L absorbe el tramo superior. */
  /* Juntas de la cadena del tronco con nombre propio en el punto (la punta que llega trae
   * el texto, ej: fin='B' en el ramal que apoya la junta): ese punto ES un nudo definido —
   * se registra para que la pieza se corte ahí y salga como tramo entre definidos, no como
   * pieza fusionada fila R (la vertical completa salía como un solo ramal y el nudo de la
   * junta ni existía). */
  for (const x of troncoPos) {
    const pos = x.fin;
    if (pos <= 1e-9 || totalTronco - pos < GAP_NUDO) continue;
    if (letrasDePos.has(pos.toFixed(4))) continue;
    const pt = puntoTroncoEn(pos);
    const nombre = pt ? nombreEnPunto(pt) : '';
    if (!nombre) continue;
    const clave = clavesUsadas.has(nombre) ? nextAutoClave() : nombre;
    clavesUsadas.add(clave);
    letrasDePos.set(pos.toFixed(4), clave);
    nudos.push({ pos, letra: clave, ramales: [], def: true, nombre });
  }

  /* El cálculo de piezas (cortes, accesorios por posición, ids estables y fusión de la
   * primera) vive en trunkPieces.ts (M-02b); el registro de juntas nombradas de arriba
   * se queda aquí porque muta los registros vivos de nudos y claves. */
  const { piezasUtiles } = calcularPiezasTronco({
    troncoPos,
    nudos,
    letrasDePos,
    letraDeriv,
    totalTronco,
  });

  /* altDeriv SOLO existe con montante real: sin derivación no se inventa (bajada 0 y sin
     codos de llegada — celdas vacías, mismo criterio del estado gris). El DEFAULT (2.5)
     aplica SOLO a la bajada/nodos; el campo devuelto conserva el valor CRUDO del dibujo
     (null si el dibujo no lo trae) para que al mezclar sobreviva lo digitado. */
  const altDeriv: number | null = montDer ? (leerAltDeriv(montDer) ?? ALT_DERIV_DEF) : null;
  /** Bajada de la llegada (techo − altDeriv) solo cuando hay montante que la defina. */
  const bajadaDe = (esLlegada: boolean): number =>
    esLlegada && altDeriv !== null ? Math.max(0, techo - altDeriv) : 0;

  /* numerosRociadorEn (rango ROC-N de un conjunto de accesorios) vive en sprinklerNumbers.ts
   * (A-PIPE-2); se consume importado con el mismo nombre. */

  /** Texto de extremo DEFINIDO POR EL USUARIO en el dibujo (su ini/fin digitado; si no, el
   *  ROC-N del accesorio de ese extremo). Es lo que muestran las columnas Inicio/Fin de
   *  Tramos: sin definición, cadena vacía y la tabla pinta '—'. Misma regla que delExtremo
   *  de las filas R. Ej: el.ini='A' → 'A'; sin ini ni accesorio → ''. */
  const textoExtremo = (el: RawElement, esIni: boolean): string => {
    const pts = el.pts || [];
    const idx = esIni ? 0 : Math.max(0, pts.length - 1);
    const med = el.accMed?.[`accMed${idx}`];
    return (
      nombrePropioDe(el, esIni) ||
      numeroRociador(esIni ? el.accesorioInicio : el.accesorioFin) ||
      numeroRociador(med) ||
      ''
    );
  };

  /* Correlativo de rociadores sin número del piso: el reparto (#N dibujados primero, luego
   * correlativo a los pendientes en orden de dibujo) vive en sprinklerNumbers.ts (A-PIPE-2);
   * `t.acc` ya es accesoriosDe(t.el) medido al construir el trazo. */
  const asignadosPorTrazo = asignarNumerosRociador(trazos);

  /* Aristas EXPLÍCITAS de conexión (A-PIPE-2): se capturan al emitir cada fila con la
   * conectividad que su productor acaba de resolver (de/a en tramos; nudoEntrada/con en
   * ramales; '' cuando la conexión quedó incompleta), en dos listas —tramos primero, ramales
   * después— con el MISMO orden que la reconstrucción desde filas que había al final. La
   * adopción por proximidad de la pasada de sueltos actualiza la arista de la fila entera en
   * el punto donde fija su `con`. Ej: sección partida con nudoEntrada='B' y con='A' → {de:'B', a:'A'}. */
  const aristasTramos: { de: string; a: string }[] = [];
  const aristasRamales: { de: string; a: string }[] = [];
  const aristaDeFilaEntera = new Map<TuberiaRow, { de: string; a: string }>();
  const registrarAristaTramo = (row: TuberiaRow): void => {
    if (row.sinConexion) return;
    aristasTramos.push({ de: String(row.de || ''), a: String(row.a || '') });
  };
  const registrarAristaRamal = (row: TuberiaRow): { de: string; a: string } => {
    const arista = { de: row.nudoEntrada || '', a: String(row.con || '') };
    aristasRamales.push(arista);
    return arista;
  };

  /* Filas de ramales: orden remoto primero (posición del apeadero ASC, desempate orden de dibujo).
     Entra TODO trazo que no sea pieza de tronco ni conector (esos ya salen como T): también los
     sin rociadores o sin conexión resuelta, que antes se descartaban en silencio. El marcado como
     RAMAL FINAL DE DERIVACIÓN entra SIEMPRE (fluya o no; conectado o suelto). */
  const ordenados = trazos
    .filter((t) => !enTronco.has(t.orden) && !enConector.has(t.orden) && !huerfanoSet.has(t.orden))
    .sort(
      (x, y) =>
        (conexiones.get(x.orden)?.pos ?? 0) - (conexiones.get(y.orden)?.pos ?? 0) ||
        x.orden - y.orden,
    );
  const ramalesRows: TuberiaRow[] = [];
  /* Puntos donde la pasada principal YA contó su tee (auto por giro o dibujada en la entrega):
   * la pasada de intersecciones no los vuelve a contar (una tee por intersección). */
  const puntosTeeCubiertos: Punto[] = [];
  const splitTramos: TuberiaRow[] = [];
  let iR = 0;
  for (const t of ordenados) {
    // El ramal final sigue en Ramales, pero también conduce desde el nudo remoto
    // hasta el montante. Sin esta arista los conectores no alcanzan la derivación.
    const llegadaFinal = deriv?.trazo === t && esDerivFinal(t.el);
    const con = llegadaFinal ? letraDeriv : conDe.get(t.orden) || '';
    /* Sin conexión (ramal final de derivación suelto, o red sin montante): manda el extremo
     * pts[0] por defecto y sin letra de nudo — la conexión la avisará computeRed. */
    const conecta = conexiones.get(t.orden);
    const esDeriv = esDerivFinal(t.el);
    let esB = false;
    if (llegadaFinal) {
      esB = !deriv.esA;
    } else if (conecta) {
      const dA = Math.hypot(t.a.x - conecta.punto.x, t.a.y - conecta.punto.y);
      const dB = Math.hypot(t.b.x - conecta.punto.x, t.b.y - conecta.punto.y);
      esB = dB <= dA;
    } else {
      /* Sin conexión previa (el ramal entra por la pasada de SUELTOS, que corre después de
       * este bucle): el extremo de conexión se infiere — si solo UNA punta trae nombre
       * propio (ini/fin real), esa es la intersección (p. ej. fin='B' en RRCI3: sin esto
       * posDib se medía desde el extremo libre y el brazo salía al revés, 18,00 en vez de
       * 0,95 hasta la tee); si ninguna o ambas, la punta más cercana a la red (tronco o
       * montante). */
      const nombreIni = nombrePropioDe(t.el, true);
      const nombreFin = nombrePropioDe(t.el, false);
      if (!!nombreFin !== !!nombreIni) {
        esB = !!nombreFin;
      } else {
        const distRed = (p: Punto): number =>
          Math.min(
            Math.hypot(p.x - posMont.x, p.y - posMont.y),
            ...troncoPos.map((x) => masCercanoEnPolilinea(p, x.t.el.pts || []).dist),
          );
        esB = distRed(t.b) < distRed(t.a);
      }
    }
    const pts = t.el.pts || [];
    const idxCon = esB ? pts.length - 1 : 0;
    const esLlegada = con === letraDeriv;
    const bajada = bajadaDe(esLlegada);
    /* Geometría REAL del dibujo (ped. usuario 2026-11-20): posición de arco (m) de cada
     *  rociador que fluye medida desde la PUNTA (el extremo opuesto a la conexión). El walk
     *  del motor usa estos tramos reales entre rociadores en vez de asumir S parejo. */
    let posDib: number[] | undefined;
    if (t.L > 0) {
      const mPorPx = t.L / totalPxDe(pts);
      const arcoDe0 = (idx: number): number => {
        let acc = 0;
        for (let i = 0; i < idx; i++) acc += lonSeg(pts, i);
        return acc * mPorPx;
      };
      const fluPorIdx = new Map<number, number>();
      for (const a of accesoriosDe(t.el)) {
        if (/rociador/i.test(a.tipo) && !/NF/.test(a.tipo) && !fluPorIdx.has(a.idx))
          fluPorIdx.set(a.idx, a.idx);
      }
      posDib = [...fluPorIdx.values()]
        .map((idx) => (esB ? arcoDe0(idx) : t.L - arcoDe0(idx)))
        .sort((x, y) => x - y);
      if (t.roci < 1 || posDib.length !== t.roci) posDib = undefined;
    }
    /* Tee: las dibujadas cuentan; si el flujo gira en el nudo y no hay tee dibujada ahí, 1 auto. */
    const dirEnt = esB
      ? {
          x: pts[pts.length - 1][0] - pts[pts.length - 2][0],
          y: pts[pts.length - 1][1] - pts[pts.length - 2][1],
        }
      : { x: pts[0][0] - pts[1][0], y: pts[0][1] - pts[1][1] };
    const dirSal = conecta ? dirSalidaTronco(troncoPos, conecta.pos) : null;
    const gira =
      !esLlegada && !!dirSal && anguloEntre(dirEnt.x, dirEnt.y, dirSal.x, dirSal.y) > UMBRAL_GIRO;
    // Sin conexión resuelta no hay sentido de flujo que afirmar: el render cae a su fallback
    // por el rociador del extremo. La fila se exporta igual.
    if (conecta || llegadaFinal) flujoDesdeFin.set(t.el.id, esB);
    const delExtremo = (idx: number, texto?: string, accesorio?: string) => {
      const med = t.el.accMed?.[`accMed${idx}`];
      /* Un texto que solo repite una etiqueta de rociador («Rociador #1») no va a la tabla de
         recorrido: manda el ROC-N del glifo, igual que en el dibujo (ped. 2026-12-03). */
      const digitado = texto?.trim();
      return (
        (digitado && !esEtiquetaRociador(digitado) ? digitado.toUpperCase() : '') ||
        numeroRociador(accesorio) ||
        numeroRociador(med) ||
        ''
      );
    };
    /* Anfitrión PARTIDO por tee(s) definida(s): el armado de sus secciones R/T vive en
     * ramalSplitRows.ts (M-02b); aquí solo se resuelve la conectividad y la numeración. */
    const splits = splitPorOrden.get(t.orden);
    if (splits?.length) {
      const origCon = splitOrigCon.get(t.orden) || con;
      const filasSplit = filasDeSeccionesPartidas(
        { t, splits, origCon, esB, idxCon, esDeriv },
        {
          letraDeriv,
          altDeriv,
          bajadaDe,
          delExtremo,
          numerosRociador: (accs) => numerosRociadorEn(accs, asignadosPorTrazo.get(t.orden)),
          nombreR: () => `R${++iR}`,
        },
      );
      for (const f of filasSplit.ramales) {
        ramalesRows.push(f);
        registrarAristaRamal(f);
      }
      if (conecta && teesEnVertice(t.acc, idxCon) > 0) {
        puntosTeeCubiertos.push(conecta.punto, esB ? t.b : t.a);
      }
      splitTramos.push(...filasSplit.tramos);
      continue;
    }
    /* El armado de la fila R vive en ramalRow.ts (M-02): aquí solo se resuelve la
     * conectividad y la numeración. */
    /* Extremo REMOTO sobre un nudo definido (ped. usuario: «conectados pero por otros
     * ramales»): la fila lleva nudoEntrada=esa clave para que el grafo la use como eslabón
     * entre ese nudo y `con`, aunque el ramal sea entero y sin rociadores propios. */
    const puntoRemoto = esB ? t.a : t.b;
    const nombreRemoto = nombrePropioDe(t.el, esB) || nombreEnPunto(puntoRemoto);
    /* Mismo nombre en dos posiciones: manda el candidato cercano al extremo remoto
     * (tolerancia de contacto del trazo, la de claveSplitEn); si ninguno queda cerca,
     * se conserva la primera coincidencia por nombre, como antes. */
    const tolRemoto = Math.max(TOL_PUNTO, tolContactoDe(t));
    const cercaDelRemoto = (q: Punto): boolean =>
      Math.hypot(q.x - puntoRemoto.x, q.y - puntoRemoto.y) <= tolRemoto;
    const regRemoto = nombreRemoto ? clavePorNombre.get(nombreRemoto) : undefined;
    const nodosRemoto = nombreRemoto ? nudos.filter((n) => n.def && n.nombre === nombreRemoto) : [];
    const splitsRemoto = nombreRemoto ? splitPuntos.filter((s) => s.nombre === nombreRemoto) : [];
    const claveRemota =
      (regRemoto && cercaDelRemoto(regRemoto.punto) ? regRemoto.clave : undefined) ??
      nodosRemoto.find((n) => {
        const pt = puntoTroncoEn(n.pos);
        return !!pt && cercaDelRemoto(pt);
      })?.letra ??
      splitsRemoto.find((s) => cercaDelRemoto(s.punto))?.key ??
      regRemoto?.clave ??
      nodosRemoto[0]?.letra ??
      splitsRemoto[0]?.key;
    const filaEntera = filaDeRamal(
      { t, con, esB, idxCon, esLlegada, bajada, gira, esDeriv, posDib, nudoEntrada: claveRemota },
      {
        nombreR: () => `R${++iR}`,
        delExtremo,
        numerosRociador: () => numerosRociadorEn(t.acc, asignadosPorTrazo.get(t.orden)),
        altDeriv,
      },
    );
    ramalesRows.push(filaEntera);
    aristaDeFilaEntera.set(filaEntera, registrarAristaRamal(filaEntera));
    /* La tee de esta entrega ya contó (auto por giro o dibujada en idxCon): queda cubierta
     * para que la pasada de intersecciones no la duplique. */
    if (conecta && (gira || teesEnVertice(t.acc, idxCon) > 0))
      puntosTeeCubiertos.push(conecta.punto, esB ? t.b : t.a);
  }

  /* Tees por intersección entre ramales (ped. usuario 2026-12-13): toda T o cruce entre dos
   * ramales lleva exactamente 1 tee en Accesorios del brazo, asignada al entrante; las ya
   * contadas arriba (puntosTeeCubiertos) no se duplican. */
  const filasPorTrazoId = new Map<string, TuberiaRow[]>();
  for (const f of ramalesRows) {
    const arr = filasPorTrazoId.get(String(f.id ?? ''));
    if (arr) arr.push(f);
    else filasPorTrazoId.set(String(f.id ?? ''), [f]);
  }

  /* Filas de tramos: piezas en orden remoto → derivación; la que llega a la derivación carga
     la bajada (techo − altDeriv) y sus 2 codos (o 1 si el quiebre de planta ya está dibujado). */
  const tramosRows: TuberiaRow[] = [];
  let iT = 0;
  /* Nombre visible de una fila T: la ETIQUETA del trazo del dibujo (ped. usuario: «no
   * entiendo por qué aparece T1 y no el nombre del ramal»), con #2, #3… si el mismo trazo
   * emite varias. Sin etiqueta se conserva la numeración T clásica. */
  const nPorRotulo = new Map<string, number>();
  const nombreTDe = (rotuloTrazo: string): string => {
    const rot = String(rotuloTrazo || '').trim();
    if (!rot) return `T${++iT}`;
    const n = (nPorRotulo.get(rot) || 0) + 1;
    nPorRotulo.set(rot, n);
    return n === 1 ? rot : `${rot}#${n}`;
  };
  const rotuloDeTrazo = new Map(trazos.map((t) => [String(t.id), String(t.el.label || '').trim()]));
  /* Claves que las piezas del tronco fijan desde el nombre propio del extremo remoto:
   * la pasada de sueltos las reutiliza para no duplicar ese nudo con otra clave. */
  /* R-04 (revisión 2026-12-11): el nombre del extremo remoto se asocia también a su POSICIÓN.
   * Reutilizar la clave solo con coincidencia geométrica evita que dos «B» físicamente
   * separados compartan el mismo nudo hidráulico (conexiones, cotas y resultados).
   * `clavePorNombre` se declara junto a la caminata de conectores (H-03), que también
   * registra ahí sus contactos aceptados; las piezas del tronco la completan abajo. */
  for (const f of splitTramos) {
    f.nombre = `T${++iT}`;
    tramosRows.push(f);
    registrarAristaTramo(f);
  }
  /* H-19a: nodos definidos del extremo remoto cuando su nombre colisiona con una clave
   * ya usada (trunkRow pide clave automática): entran al registro final de nodos abajo,
   * igual que los nudos de split. */
  const nodosRemotosDefinidos: { clave: string; nombre: string }[] = [];
  for (const p of piezasUtiles) {
    const esLlegada = p.a === letraDeriv;
    const bajada = bajadaDe(esLlegada);
    /* El armado de la fila vive en trunkRow.ts (M-02): aquí solo se resuelve la
     * conectividad y la numeración. */
    const { fila, entreDefinidos } = filaDePiezaTronco(
      p,
      {
        letraDeriv,
        altDeriv,
        troncoPos,
        textoExtremo,
        nombrePropioDe,
        nombreEnPunto,
        puntoTroncoEn,
        claveSplitEn,
        clavesUsadas,
        nextAutoClave,
        registrarClavePorNombre: (nombre, clave, punto) =>
          clavePorNombre.set(nombre, { clave, punto }),
        registrarNodoDefinido: (clave, nombre) => nodosRemotosDefinidos.push({ clave, nombre }),
        nombreT: (rotulo) => nombreTDe(rotulo),
        nombreR: () => `R${++iR}`,
        rotuloDeId: (id) => rotuloDeTrazo.get(id) || '',
      },
      bajada,
    );
    if (entreDefinidos) {
      tramosRows.push(fila);
      registrarAristaTramo(fila);
    } else {
      ramalesRows.push(fila);
      registrarAristaRamal(fila);
    }
  }
  /* Filas T de los CONECTORES trazados a mano (doctrina: son tramos). Después de las piezas
   * del tronco; iT continúa la numeración. desgPlanta = L completa (no llegan a la derivación).
   * El armado de la fila vive en connectorRows.ts (M-02): aquí solo se resuelve la conectividad. */
  /* Continuaciones para la detección geométrica de conectores: trazos del tronco y de otros
   * conectores (su extremo compartido sí es continuación de flujo; un ramal que entrega no). */
  const idsContinuacion = new Set(
    trazos
      .filter((t) => enTronco.has(t.orden) || enConector.has(t.orden) || deriv?.trazo === t)
      .map((t) => String(t.el.id)),
  );
  /* Distancia (saltos) de cada clave a la derivación en el grafo ya resuelto: marca el
   * extremo de aguas abajo de cada conector para su detección geométrica de fitting. */
  const adyDeriv = new Map<string, string[]>();
  const enlazarDeriv = (x: string, y: string): void => {
    if (!x || !y || x === y) return;
    (adyDeriv.get(x) || adyDeriv.set(x, []).get(x)!).push(y);
    (adyDeriv.get(y) || adyDeriv.set(y, []).get(y)!).push(x);
  };
  for (const r of tramosRows) enlazarDeriv(String(r.de || ''), String(r.a || ''));
  for (const r of ramalesRows) enlazarDeriv(String(r.nudoEntrada || ''), String(r.con || ''));
  for (const x of conectores) enlazarDeriv(x.de, x.a);
  const distDeriv = new Map<string, number>([[letraDeriv, 0]]);
  const colaDeriv = [letraDeriv];
  while (colaDeriv.length) {
    const cur = colaDeriv.shift()!;
    for (const nb of adyDeriv.get(cur) || [])
      if (!distDeriv.has(nb)) {
        distDeriv.set(nb, distDeriv.get(cur)! + 1);
        colaDeriv.push(nb);
      }
  }
  for (const c of conectores) {
    const filaConector = filaDeConector(c, letraDeriv, sinDeriv, textoExtremo, () =>
      nombreTDe(rotuloDeTrazo.get(String(c.t.id)) || ''),
    );
    const teeEn = aplicarAccesoriosGeometricosConector(
      filaConector,
      c,
      trazos,
      idsContinuacion,
      distDeriv,
      tolContactoDe(c.t),
      letraDeriv,
      sinDeriv,
    );
    if (teeEn) puntosTeeCubiertos.push(teeEn);
    tramosRows.push(filaConector);
    registrarAristaTramo(filaConector);
  }
  aplicarTeesDeInterseccion({
    trazos,
    filasPorTrazoId,
    cubiertos: puntosTeeCubiertos,
  });

  /* ── SUELTOS: secciones entre intersecciones DEFINIDAS ───────────────────────────────
   * Un tramo es la sección entre dos intersecciones de ramales y un nudo es cada
   * intersección DEFINIDA POR EL USUARIO con nombre propio (ini/fin digitado en la punta
   * que apoya): sin nombre propio NO hay nudo, ni letra en Nudos, ni corte en el trazo
   * anfitrión — primero se define el nudo, si no, no se muestra nada (ped. usuario
   * 2026-12-09; el extractor ya no inventa la serie D, E, F… para los sueltos). Las
   * intersecciones son solo TEES: el extremo de un trazo apoyado sobre el cuerpo de otro
   * (un cruce en X interior-interior NO crea nudo). Los trazos fuera de la red principal
   * se cortan solo en sus tees DEFINIDAS: cada sección sale como fila T (sinConexion:
   * computeRed la exporta sin calcularla). La red ya conectada no se toca. Ej: vertical
   * que apoya su punta (fin='TEE-2') sobre un ramal horizontal suelto → el horizontal se
   * corta en 2 secciones en el nudo TEE-2; el mismo apoyo sin fin digitado no corta nada. */
  const nudosSueltos = new Map<string, string>();
  const grupoSuelto = trazos.filter(
    (t) =>
      !enTronco.has(t.orden) &&
      !enConector.has(t.orden) &&
      !conexiones.has(t.orden) &&
      !esDerivFinal(t.el),
  );
  if (grupoSuelto.length) {
    /* nombre = nombre PROPIO digitado en la punta que apoya (ini/fin); '' si el usuario
     * no definió nombre ahí — esa intersección no llega a nudo (abajo). */
    type Hit = { t: TrazoDib; frac: number; punto: Punto; nombre: string };
    const hits: Hit[] = [];
    const registrar = (t: TrazoDib, frac: number, punto: Punto, nombre = ''): void => {
      hits.push({ t, frac: Math.max(0, Math.min(1, frac)), punto, nombre });
    };
    for (let i = 0; i < grupoSuelto.length; i++) {
      const A = grupoSuelto[i];
      const ptsA = A.el.pts || [];
      for (let j = i + 1; j < grupoSuelto.length; j++) {
        const B = grupoSuelto[j];
        const ptsB = B.el.pts || [];
        /* Extremo sobre el cuerpo del otro (tee dibujada): el punto del extremo manda.
         * Tolerancia de contacto en metros del trazo (0,10 m): a escala de plano real la
         * punta puede quedar a pocos px del cuerpo y aun así estar apoyada. */
        const tolHit = Math.max(TOL_PUNTO, tolContactoDe(A), tolContactoDe(B));
        for (const [punto, fracA] of [
          [A.a, 0],
          [A.b, 1],
        ] as const) {
          const mc = masCercanoEnPolilinea(punto, ptsB);
          if (mc.dist < tolHit) {
            const nombre = nombrePropioDe(A.el, fracA === 0);
            registrar(A, fracA, { x: punto.x, y: punto.y }, nombre);
            registrar(B, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
        for (const [punto, fracB] of [
          [B.a, 0],
          [B.b, 1],
        ] as const) {
          const mc = masCercanoEnPolilinea(punto, ptsA);
          if (mc.dist < tolHit) {
            const nombre = nombrePropioDe(B.el, fracB === 0);
            registrar(B, fracB, { x: punto.x, y: punto.y }, nombre);
            registrar(A, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
      }
    }
    /* Puntas de trazos YA en la red (tronco, conectores, conectados) apoyadas sobre un
     * suelto: también cortan al anfitrión si traen nombre propio. Sin esto la vertical
     * del tronco que llega a B sobre el ramal suelto largo no dejaba frontera en B: no
     * había sección B→C y toda la cadena siguiente (C→D…) quedaba sinConexion («el nudo
     * D no tiene salida») aunque en el dibujo todo se toca en las tees. */
    {
      const enSuelto = new Set(grupoSuelto.map((t) => t.orden));
      for (const tip of trazos) {
        if (enSuelto.has(tip.orden)) continue;
        for (const [punto, esIni] of [
          [tip.a, true],
          [tip.b, false],
        ] as const) {
          const nombre = nombrePropioDe(tip.el, esIni);
          if (!nombre) continue;
          for (const host of grupoSuelto) {
            const mc = masCercanoEnPolilinea(punto, host.el.pts || []);
            const tolHit = Math.max(TOL_PUNTO, tolContactoDe(tip), tolContactoDe(host));
            if (mc.dist < tolHit) registrar(host, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
      }
      /* Y al revés: la punta de un suelto con nombre propio apoyada sobre un trazo YA en
       * la red forma el clúster de ese punto (el nombre vive en la punta que llega; sin
       * clúster la sección del suelto no ve su letra en ese extremo). */
      for (const tip of grupoSuelto) {
        for (const [punto, esIni] of [
          [tip.a, true],
          [tip.b, false],
        ] as const) {
          const nombre = nombrePropioDe(tip.el, esIni);
          if (!nombre) continue;
          for (const host of trazos) {
            if (enSuelto.has(host.orden)) continue;
            const mc = masCercanoEnPolilinea(punto, host.el.pts || []);
            const tolHit = Math.max(TOL_PUNTO, tolContactoDe(tip), tolContactoDe(host));
            if (mc.dist < tolHit) registrar(tip, esIni ? 0 : 1, { x: punto.x, y: punto.y }, nombre);
          }
        }
      }
    }
    /* CLÚSTERES de puntos coincidentes (la misma intersección vista desde los dos trazos).
     * Solo los clústeres con nombre PROPIO digitado en alguna punta llegan a nudo, y su
     * letra ES ese nombre; los demás no cortan ningún trazo ni entran al registro: el
     * extractor ya no continúa la serie automática (D, E, F…) para los sueltos. El
     * clúster usa la tolerancia de contacto mayor del grupo (0,10 m), no 0,5 px: el mismo
     * punto visto desde dos trazos puede diferir en pocos px de plano. */
    const tolCluster = Math.max(TOL_PUNTO, ...grupoSuelto.map((t) => tolContactoDe(t)));
    /* Clústeres y claves de las intersecciones sueltas viven en looseClusters.ts (M-02). */
    const clusters = clusterizarHits(hits, tolCluster);
    /* Puntos del tronco (nudos + derivación): un clúster suelto en el MISMO punto físico
     * es el mismo nodo — hereda la clave del tronco en vez de crear otra paralela. */
    const puntosTronco: { punto: Punto; clave: string }[] = [];
    for (const n of nudos) {
      const pt = puntoTroncoEn(n.pos);
      if (pt) puntosTronco.push({ punto: pt, clave: n.letra });
    }
    const ptDeriv = puntoTroncoEn(totalTronco);
    if (ptDeriv) puntosTronco.push({ punto: ptDeriv, clave: letraDeriv });
    /* R-04: si el nombre ya identifica una CLAVE de la red (nudo del tronco, conector o
     * letra de posición) en OTRO punto, no puede volver a usarse como clave. */
    const clavesDeRed = new Set<string>([
      ...nudos.map((n) => n.letra),
      ...conDe.values(),
      ...letrasDePos.values(),
      letraDeriv,
      ...tramosRows.flatMap((r) => [String(r.de || ''), String(r.a || '')]),
      ...ramalesRows.map((r) => String(r.con || '')),
    ]);
    for (const [clave, nombre] of asignarClavesSueltas({
      clusters,
      puntosTronco,
      clavePorNombre,
      nudos,
      puntoTroncoEn,
      clavesDeRed,
      clavesUsadas,
      tolCluster,
      nextAutoClave,
      registrosContacto,
    }))
      nudosSueltos.set(clave, nombre);
    const letraDe = letraDeCluster(clusters, tolCluster);
    /* Secciones de cada trazo suelto entre sus fronteras (extremos + intersecciones). */
    for (const t of grupoSuelto) {
      const pts = t.el.pts || [];
      const totalPx = totalPxDe(pts);
      type Bnd = { frac: number; letra: string };
      const bs: Bnd[] = [
        { frac: 0, letra: '' },
        { frac: 1, letra: '' },
      ];
      const porLetra = new Map<string, number>();
      for (const h of hits) {
        if (h.t !== t) continue;
        /* Intersección SIN nombre propio del usuario: no es frontera — el trazo no se
         * corta ahí y no aparece nudo alguno (primero definirlo, si no, nada). */
        const letra = letraDe(h.punto);
        if (!letra) continue;
        if (!porLetra.has(letra)) porLetra.set(letra, h.frac);
      }
      for (const [letra, frac] of porLetra) {
        if (frac <= 1e-9) bs[0].letra = letra;
        else if (frac >= 1 - 1e-9) bs[1].letra = letra;
        else bs.push({ frac, letra });
      }
      bs.sort((x, y) => x.frac - y.frac);
      /* Ramal suelto CON rociadores y extremo DEFINIDO (con nombre propio en la punta):
       * ese extremo ES su conexión — se le asigna el nombre del nudo ahí. Sin nombre
       * propio no hay conexión inventada (con='' y nada en Nudos). La cola (frac 0)
       * manda si ambos extremos apoyan, como en mejorConexion.
       * Adopción por proximidad (orig. usuario): el nombre del nodo puede vivir en UNA
       * sola punta del punto compartido (p. ej. fin='A' de RRCI7) y los demás ramales del
       * mismo punto toman ese nombre — si este ramal quedó a ≤1,00 m del punto nombrado
       * sin registrar hit en su propio extremo, conecta ahí igual. */
      if (t.roci > 0) {
        const filaR = ramalesRows.find((r) => r.id === t.id);
        let letraCon = bs[0]?.letra || bs[bs.length - 1]?.letra || '';
        if (!letraCon) {
          const pxPorM = t.L > 0 ? totalPx / t.L : 0;
          const tolCerca = Math.max(0.5, 1.0 * pxPorM);
          let mejorD = Infinity;
          for (const c of clusters) {
            if (!c.clave) continue;
            const d = Math.min(
              Math.hypot(t.a.x - c.punto.x, t.a.y - c.punto.y),
              Math.hypot(t.b.x - c.punto.x, t.b.y - c.punto.y),
            );
            if (d < tolCerca && d < mejorD) {
              mejorD = d;
              letraCon = c.clave;
            }
          }
          /* La intersección nombrada puede estar sobre el CUERPO de este ramal cerca de
           * su extremo (la punta ajena apoya a mitad de su último segmento, a <1,00 m de
           * arco del extremo): ese boundary también es su conexión. */
          if (!letraCon) {
            for (const b of bs) {
              if (!b.letra) continue;
              const dArco = Math.min(b.frac, 1 - b.frac) * (t.L || 0);
              if (dArco < 1.0 && dArco < mejorD) {
                mejorD = dArco;
                letraCon = b.letra;
              }
            }
          }
        }
        if (filaR && !String(filaR.con || '').trim() && letraCon) {
          filaR.con = letraCon;
          /* La arista explícita de su fila entera se actualiza en el mismo punto donde se
           * fija la conexión adoptada (A-PIPE-2). */
          const aristaEntera = aristaDeFilaEntera.get(filaR);
          if (aristaEntera) aristaEntera.a = letraCon;
        }
      }
      /* El armado de las filas de secciones vive en looseRows.ts (M-02). */
      const rotulo = String(t.el.label || '').trim();
      const filasSec = filasDeSeccionesSueltas({
        t,
        bs,
        rotulo,
        iniDibujo: textoExtremo(t.el, true),
        finDibujo: textoExtremo(t.el, false),
        numerosRociador: (accs) => numerosRociadorEn(accs, asignadosPorTrazo.get(t.orden)),
        /* H-20: mismo nombreTDe del tronco/conectores: dos trazos con la misma etiqueta
         * ya no repiten el nombre T pelado en todo el piso. */
        nombreT: (rot) => nombreTDe(rot),
        nombreR: () => `R${++iR}`,
      });
      for (const f of filasSec.tramos) {
        tramosRows.push(f);
        registrarAristaTramo(f);
      }
      for (const f of filasSec.ramales) {
        ramalesRows.push(f);
        registrarAristaRamal(f);
      }
    }
  }

  /* Con de ramales ENTEROS por su punta digitada (ped. usuario, plano PHARMASAN): la herencia
   * difusa de mejorConexion pudo dejar el ramal conectado en el nudo equivocado (RRCI1/2/3 en la
   * clave D visible por proximidad al tronco) aunque su extremo trae el nombre del nudo real
   * (fin='A', fin='B'). Si UN solo extremo resuelve a un nudo definido, esa es su conexión;
   * con AMBOS definidos (iguales o no) no se toca nada: nudoEntrada/con ya traen la
   * dirección resuelta y pisar con perdería un extremo del eslabón.
   * Va antes de la promoción para que el grafo de aristas nazca ya con la conexión corregida.
   * La resolución es por nombre Y punto (R-04/H-03): dos «B» lejanos son nudos distintos. */
  {
    const claveEnPunto = (nombre: string, punto: Punto, t: TrazoDib): string | undefined => {
      if (!nombre) return undefined;
      const tol = Math.max(TOL_PUNTO, tolContactoDe(t));
      const cerca = (q: Punto): boolean => Math.hypot(q.x - punto.x, q.y - punto.y) <= tol;
      const reg = clavePorNombre.get(nombre);
      if (reg && cerca(reg.punto)) return reg.clave;
      const sp = splitPuntos.find((s) => s.nombre === nombre && cerca(s.punto));
      if (sp) return sp.key;
      const n = nudos.find((nn) => nn.def && nn.nombre === nombre);
      if (n) {
        const pt = puntoTroncoEn(n.pos);
        if (pt && cerca(pt)) return n.letra;
      }
      return undefined;
    };
    const trazoPorId = new Map(trazos.map((t) => [t.id, t]));
    for (const fila of ramalesRows) {
      if (fila.derivFinal && fila.con === letraDeriv && !sinDeriv) continue;
      const idStr = String(fila.id || '');
      if (/#(?:s\d+[rt]|sendt)$/.test(idStr)) continue;
      const t = trazoPorId.get(idStr);
      if (!t) continue;
      const iniC = claveEnPunto(nombrePropioDe(t.el, true), t.a, t) || undefined;
      const finC = claveEnPunto(nombrePropioDe(t.el, false), t.b, t) || undefined;
      const unica = iniC && !finC ? iniC : finC && !iniC ? finC : undefined;
      if (!unica || unica === fila.con) continue;
      fila.con = unica;
      const arista = aristaDeFilaEntera.get(fila);
      if (arista) arista.a = unica;
    }
  }

  /* A-08/M-02 + A-PIPE-2: la conectividad se entrega EXPLÍCITA (nudos ya resueltos al emitir
   * cada fila, arriba), no se re-lee de columnas de presentación. Las filas siguen siendo la
   * salida de la tabla. Orden: tramos no sueltos primero, ramales después. */
  const aristasRed = [...aristasTramos, ...aristasRamales];
  promoverSeccionesSueltas(tramosRows, ramalesRows, letraDeriv, sinDeriv, aristasRed);

  /* Una misma pieza NUNCA sale en las dos tablas (ped. usuario: RRCI6 aparecía en Tramos y
   * en Ramales): si un trazo emitió su fila entera y además secciones suyas, se conserva lo
   * que lleva rociadores. Sin rociadores en la fila entera, las secciones T son la cadena
   * real del cálculo y la entera solo duplicaría la L en Ramales. Ids de sección: #sNr, #nt. */
  {
    const baseDeId = (id: string): string => id.replace(/#(?:s\d+[rt]|sendt|\d+)$/, '');
    const conRociadores = (f: TuberiaRow): boolean =>
      (num(f.dib) ?? 0) > 0 || (num(f.fluDib) ?? 0) > 0;
    /* Ids exactos: si el mismo id está en ambas tablas, la T y la R son la MISMA pieza
     * física (el tronco partido): se conserva la T para el árbol y la R aporta su
     * conexión si la T no la tiene. */
    const ramalesPorId = new Map(ramalesRows.map((f) => [String(f.id || ''), f]));
    for (const t of tramosRows) {
      const r = ramalesPorId.get(String(t.id || ''));
      if (!r) continue;
      if (!t.de && r.con) t.de = r.con;
      /* H-02: la fila R con rociadores NO se borra por mera colisión de id con la T:
       * perderla en silencio dejaba el trazo sin sus rociadores y disparaba después el
       * aviso falso de «no tocan la red». La fila entera se conserva; las secciones ya
       * llevan su propio sufijo y no necesitan esta limpieza por colisión. */
      if (conRociadores(r)) continue;
      ramalesPorId.delete(String(t.id));
    }
    /* Secciones con sufijo del mismo trazo: si su fila entera no lleva rociadores, sobra
     * (las secciones T son la cadena real); si la entera lleva el brazo, sobran las
     * secciones T del mismo trazo (evita doblar la L en el cálculo). */
    const basesConRociadores = new Set<string>();
    for (const [id, f] of ramalesPorId)
      if (baseDeId(id) === id && conRociadores(f)) basesConRociadores.add(id);
    const basesConSecciones = new Set<string>();
    for (const t of tramosRows) {
      const id = String(t.id || '');
      if (baseDeId(id) !== id) basesConSecciones.add(baseDeId(id));
    }
    for (const [id, f] of [...ramalesPorId]) {
      if (!basesConSecciones.has(baseDeId(id))) continue;
      if (baseDeId(id) !== id && conRociadores(f)) continue;
      if (!basesConRociadores.has(baseDeId(id)) && !conRociadores(f)) ramalesPorId.delete(id);
    }
    ramalesRows.splice(0, ramalesRows.length, ...ramalesPorId.values());
    if (basesConRociadores.size) {
      for (let i = tramosRows.length - 1; i >= 0; i--) {
        const id = String(tramosRows[i].id || '');
        /* H-02: las secciones `#s…` son piezas propias (tramo intermedio entre definidos
         * o sección de split), no la fila entera: no se borran porque la entera lleve
         * rociadores — la entera porta el brazo y la sección porta la cadena. Solo las
         * piezas numéricas del tronco (`#2`, `#3`…) compiten con la fila entera. */
        if (/#\d+$/.test(id) && basesConRociadores.has(baseDeId(id))) tramosRows.splice(i, 1);
      }
    }
  }

  /* Registro de nudos con su marca de DEFINIDO: def=true solo donde el usuario digitó el
   * nombre propio (ini/fin real) en ese punto; nombre = ese texto. Las claves automáticas
   * quedan def=false (internas del cálculo) — la tabla Nudos muestra solo las definidas. */
  const nodos: Record<string, { z: number | string; def?: boolean; nombre?: string }> = {};
  for (const n of nudos)
    nodos[n.letra] = {
      z: '',
      def: !!n.def,
      ...(n.nombre ? { nombre: n.nombre } : {}),
    };
  nodos[letraDeriv] = {
    z: altDeriv !== null ? altDeriv : '',
    def: !!nombreDerivU,
    ...(nombreDerivU ? { nombre: nombreDerivU } : {}),
  };
  /* Nudos de intersecciones entre trazos sueltos DEFINIDAS (nombre propio en la punta). */
  for (const [clave, nombre] of nudosSueltos) nodos[clave] = { z: '', def: true, nombre };
  /* Nudos definidos PARTIENDO un trazo conectado (la punta los trae): clave automática
   * interna, nombre visible = el propio digitado en la punta que llega ahí. */
  for (const sp of splitPuntos) nodos[sp.key] = { z: '', def: true, nombre: sp.nombre };
  /* Nodos definidos del extremo remoto del tronco con clave automática por colisión
   * (H-19a, vía trunkRow): def=true y nombre = el digitado en el extremo. */
  for (const nr of nodosRemotosDefinidos) nodos[nr.clave] = { z: '', def: true, nombre: nr.nombre };

  /* Aviso de ramales que NO tocan la red, con el estado FINAL de conexiones: cuentan como
   * conectados los que entraron por mejorConexion, los que la pasada de tees definidas
   * conectó sobre un anfitrión conectado (split: quedan en `conexiones`) y los que la
   * pasada de sueltos conectó en un nudo definido (su fila R trae `con`). Sin montante
   * conectado NO avisa (sin raíz, el aviso lo pone computeRed); los ramal final de
   * derivación tampoco (su fila sale siempre). Un solo aviso contado, nunca por ramal. */
  if (!sinDeriv) {
    const conDeFila = (t: TrazoDib): string =>
      String(ramalesRows.find((r) => r.id === t.id)?.con || '').trim();
    const sueltos = trazos.filter(
      (t) => t.roci > 0 && !conexiones.has(t.orden) && !esDerivFinal(t.el) && !conDeFila(t),
    );
    if (sueltos.length > 0) {
      avisos.push({
        piso: piso.label,
        msg: `${sueltos.length} ramal(es) con rociadores no tocan la red y NO entran al cálculo: ${etiquetasDe(sueltos)}. Sus extremos deben tocar el montante, el tronco u otro ramal ya conectado. Los paralelos de «Dibujar ramales paralelos» nacen conectados; si lo dibujó a mano, arrastre su extremo hasta la red.`,
      });
    }
  }

  /* El piso se exporta SIEMPRE que tenga trazos: sin montante la raíz queda vacía (red sin
   * raíz usable — los avisos de conexión los pone computeRed) y los datos del montante van
   * vacíos (nada inventado). */
  return {
    flujoDesdeFin,
    red: {
      raiz: sinDeriv ? '' : letraDeriv,
      mat: '',
      zRam: techo,
      nodos,
      ramales: ramalesRows,
      tramos: tramosRows,
    },
    idMont: montDer ? String(montDer.id) : '',
    nombreMont: montDer ? montDer.code || 'Montante RCI' : '',
    matMont: montDer ? leerMaterial(montDer) : '',
    dnMont: montDer ? leerDn(montDer) : '',
    altDeriv: montDer ? leerAltDeriv(montDer) : null,
  };
}
