// El pipeline de extracción de UNA red RCI por piso: elige el montante de derivación, camina
// el tronco remoto→derivación, conecta ramales por proximidad (pasadas a punto fijo), reparte
// nudos con letras, conectores a mano y piezas de tronco, y arma las filas R/T del estado.
// Ej: extraerRedDePiso(piso, 5.3, avisos) con la planta del ejemplo → raiz 'C', bajada 2.80.
// Coordinador (plan 8.7): preparación en floorDrawingInput.ts, filas conectadas y accesorios
// en connectedRows.ts, secciones sueltas en looseSections.ts y corrección/salida en
// floorNetworkResult.ts; aquí quedan los retornos tempranos, el orden entre fases y el
// único asignador de claves automáticas del piso (crearNextAutoClave, una vez por piso).
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { numeroRociador } from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import { GAP_NUDO, TOL_PUNTO, esDerivFinal, mejorConexion, tolContactoDe } from './puras.ts';
import type { AvisoRci, Punto, RedDePiso, TrazoDib } from './types.ts';
import { emitirFilasConectadas } from './connectedRows.ts';
import { caminarConectores } from './connectorWalk.ts';
import { leerEntradaDePiso } from './floorDrawingInput.ts';
import { armarResultadoDePiso } from './floorNetworkResult.ts';
import { procesarSeccionesSueltas } from './looseSections.ts';
import { crearNextAutoClave, crearNombresPropios, nudosDeConexiones } from './nodes.ts';
import { recopilarContactosSplit, type SplitHit } from './splitContacts.ts';
import { calcularPiezasTronco } from './trunkPieces.ts';
import { caminarTronco, puntoEnTronco } from './trunk.ts';

/** Arma la red RCI de un piso desde sus trazos: camina el tronco desde el montante, reparte
 *  nudos (letras), ramales (R1…) y tramos (T1…) en el orden del dibujo (remoto primero). */
export function extraerRedDePiso(
  piso: { planId: string; label: string; doc: DrawingData | null },
  techo: number,
  avisos: AvisoRci[],
  codigosEsp?: ReadonlySet<string>,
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

  /* Paso 1 · Preparación (floorDrawingInput.ts): trazos en orden de entrada, montantes
   * (reales + proyección XFG), derivación, escala y arranque sin derivación. */
  const entrada = leerEntradaDePiso(piso, doc);
  if (!entrada) return vacio;
  const { montantesDib, deriv, sinDeriv, montDer, posMont, pDer, mPorPx } = entrada;
  /* El ramal del gabinete SIN rociadores es el ramal de manguera y no es parte de la red de
   * rociadores: fuera de tronco, conectores, filas y secciones sueltas (su demanda de manguera va
   * por gabRows). Si se dejaba, al ser más largo que el último tramo secuestraba el tronco y
   * desconectaba la red (ped. usuario 2026-12-30). Un ramal con rociadores SÍ es red: sus
   * rociadores deben contar. */
  const trazos = entrada.trazos.filter(
    (t) => !(t.rociTot === 0 && entrada.ordenesGabinete?.has(t.orden)),
  );

  /* Paso 2 · Contactos (coordinación aquí): tronco, conexiones a punto fijo, nudos,
   * asignador único de claves, contactos de split y caminata de conectores. */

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
  /* Asignador de claves automáticas del piso: se crea UNA sola vez aquí y el mismo
   * `nextAutoClave`/`clavesUsadas` viaja por referencia a conectores, filas, sueltos y
   * salida — dos nudos homónimos en coordenadas distintas nunca nacen de dos asignadores. */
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

  /* Pasos 3-4 · Filas y aristas + accesorios (connectedRows.ts): emite ramales enteros/
   * partidos, piezas y conectores capturando cada arista al emitir su fila (misma
   * referencia fila↔arista) y acumula los puntos de tee cubiertos ANTES de
   * aplicarTeesDeInterseccion, que corre al final de esa fase. */
  const conectadas = emitirFilasConectadas({
    trazos,
    enTronco,
    enConector,
    huerfanoSet,
    conexiones,
    conDe,
    troncoPos,
    totalTronco,
    puntoTroncoEn,
    posMont,
    deriv,
    letraDeriv,
    techo,
    montDer,
    nudos,
    splitPuntos,
    textoExtremo,
    nombrePropioDe,
    nombreEnPunto,
    clavePorNombre,
    clavesUsadas,
    nextAutoClave,
    claveSplitEn,
    splitPorOrden,
    splitOrigCon,
    piezasUtiles,
    conectores,
    sinDeriv,
    flujoDesdeFin,
    codigosEsp,
  });

  /* Paso 5 · Secciones sueltas (looseSections.ts): claves y agrupación de piezas
   * desconectadas sobre las MISMAS filas/aristas, antes de promover. */
  const nudosSueltos = procesarSeccionesSueltas({
    trazos,
    enTronco,
    enConector,
    conexiones,
    nombrePropioDe,
    nudos,
    puntoTroncoEn,
    clavePorNombre,
    registrosContacto,
    clavesUsadas,
    nextAutoClave,
    letraDeriv,
    totalTronco,
    letrasDePos,
    conDe,
    tramosRows: conectadas.tramosRows,
    ramalesRows: conectadas.ramalesRows,
    aristaDeFilaEntera: conectadas.aristaDeFilaEntera,
    registrarAristaTramo: conectadas.registrarAristaTramo,
    registrarAristaRamal: conectadas.registrarAristaRamal,
    textoExtremo,
    asignadosPorTrazo: conectadas.asignadosPorTrazo,
    nombreTDe: conectadas.nombreTDe,
    nombreR: conectadas.nombreR,
    codigosEsp,
  });

  /* Paso 6 · Corrección XOR y salida (floorNetworkResult.ts): corrección de un único
   * extremo definido ANTES de promover, fila+arista juntas; luego raíz, nudos y avisos. */
  return armarResultadoDePiso({
    etiquetaPiso: piso.label,
    techo,
    avisos,
    ramalesRows: conectadas.ramalesRows,
    tramosRows: conectadas.tramosRows,
    aristasTramos: conectadas.aristasTramos,
    aristasRamales: conectadas.aristasRamales,
    aristaDeFilaEntera: conectadas.aristaDeFilaEntera,
    trazos,
    nombrePropioDe,
    clavePorNombre,
    splitPuntos,
    nudos,
    puntoTroncoEn,
    letraDeriv,
    nombreDerivU,
    altDeriv: conectadas.altDeriv,
    sinDeriv,
    nudosSueltos,
    nodosRemotosDefinidos: conectadas.nodosRemotosDefinidos,
    conexiones,
    montDer,
    flujoDesdeFin,
  });
}
