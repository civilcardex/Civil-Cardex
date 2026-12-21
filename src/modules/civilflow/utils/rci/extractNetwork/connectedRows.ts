// Filas de la red YA conectada de UN piso RCI (Red Contra Incendio): ramales enteros y
// partidos, piezas del tronco y conectores a mano, con sus aristas explícitas capturadas al
// emitir cada fila. Ej: ramal con con='B' → fila R y arista { de: nudoEntrada, a: 'B' }.
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { BajanteRaw, RawElement } from '../../drawingSyncTypes.ts';
import { esEtiquetaRociador, numeroRociador } from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import {
  ALT_DERIV_DEF,
  TOL_PUNTO,
  esDerivFinal,
  leerAltDeriv,
  teesEnVertice,
  tolContactoDe,
} from './puras.ts';
import type { PiezaTronco, Punto, TrazoDib, TramoTronco } from './types.ts';
import { calcularDistanciasADerivacion } from './connectedRowsDerivDist.ts';
import {
  giraEnEntrega,
  posicionesRociadoresEnArco,
  resolverExtremoConexion,
} from './connectedRowsGeometry.ts';
import { aplicarAccesoriosGeometricosConector, filaDeConector } from './connectorRows.ts';
import type { ConectorResuelto } from './connectorWalk.ts';
import type { DerivacionPiso } from './floorDrawingInput.ts';
import { filaDeRamal } from './ramalRow.ts';
import { filasDeSeccionesPartidas } from './ramalSplitRows.ts';
import { asignarNumerosRociador, numerosRociadorEn } from './sprinklerNumbers.ts';
import { crearRegistroAristas } from './connectedRowsEdges.ts';
import { crearNombradorTramos } from './connectedRowsNames.ts';
import { resolverClaveRemota } from './connectedRowsRemoteKey.ts';
import { aplicarTeesDeInterseccion } from './teeIntersections.ts';
import { filaDePiezaTronco } from './trunkRow.ts';

/** Entradas vivas de la fase de filas conectadas: registros y resolutores ya creados por el
 *  coordinador (nudos, asignador de claves, contactos de split y caminata de conectores). */
export interface ArgsFilasConectadas {
  trazos: readonly TrazoDib[];
  enTronco: ReadonlySet<number>;
  enConector: ReadonlySet<number>;
  huerfanoSet: ReadonlySet<number>;
  conexiones: ReadonlyMap<number, { pos: number; punto: Punto }>;
  conDe: ReadonlyMap<number, string>;
  troncoPos: TramoTronco[];
  totalTronco: number;
  puntoTroncoEn: (pos: number) => Punto | null;
  posMont: Punto;
  deriv: DerivacionPiso | null;
  letraDeriv: string;
  techo: number;
  montDer: BajanteRaw | null;
  nudos: ReadonlyArray<{ letra: string; def?: boolean; nombre?: string; pos: number }>;
  splitPuntos: ReadonlyArray<{ punto: Punto; key: string; nombre: string }>;
  textoExtremo: (el: RawElement, esIni: boolean) => string;
  nombrePropioDe: (el: RawElement, esIni: boolean) => string;
  nombreEnPunto: (punto: Punto) => string;
  clavePorNombre: Map<string, { clave: string; punto: Punto }>;
  clavesUsadas: Set<string>;
  nextAutoClave: () => string;
  claveSplitEn: (punto: Punto) => string | null;
  splitPorOrden: ReadonlyMap<number, ReadonlyArray<{ frac: number; key: string; nombre: string }>>;
  splitOrigCon: ReadonlyMap<number, string>;
  piezasUtiles: readonly PiezaTronco[];
  conectores: readonly ConectorResuelto[];
  sinDeriv: boolean;
  flujoDesdeFin: Map<string, boolean>;
  /** Códigos especiales del catálogo del proyecto (H-02); undefined = solo estándar. */
  codigosEsp?: ReadonlySet<string>;
}

/** Filas conectadas ya emitidas, con aristas, numeradores y registros que las fases
 *  siguientes (sueltos y corrección) siguen actualizando sobre los MISMOS objetos. */
export interface ResultadoFilasConectadas {
  ramalesRows: TuberiaRow[];
  tramosRows: TuberiaRow[];
  aristasTramos: Array<{ de: string; a: string }>;
  aristasRamales: Array<{ de: string; a: string }>;
  aristaDeFilaEntera: Map<TuberiaRow, { de: string; a: string }>;
  registrarAristaTramo: (row: TuberiaRow) => void;
  registrarAristaRamal: (row: TuberiaRow) => { de: string; a: string };
  nombreTDe: (rotuloTrazo: string) => string;
  nombreR: () => string;
  asignadosPorTrazo: Map<number, Map<number, number>>;
  nodosRemotosDefinidos: Array<{ clave: string; nombre: string }>;
  altDeriv: number | null;
}

/**
 * Emite las filas R/T de la red conectada y aplica las tees por intersección al final.
 * @param args - Trazos, tronco, contactos, nudos, claves y piezas ya resueltos.
 * @returns Filas, aristas explícitas y numeradores vivos para sueltos y salida.
 * Ej: emitirFilasConectadas(...) con la cadena del ejemplo → ramales R1..R3 y tramos T1, T2.
 */
export function emitirFilasConectadas(args: ArgsFilasConectadas): ResultadoFilasConectadas {
  const {
    trazos,
    enTronco,
    enConector,
    huerfanoSet,
    conexiones,
    conDe,
    troncoPos,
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
  } = args;

  /* altDeriv SOLO existe con montante real: sin derivación no se inventa (bajada 0 y sin
   * codos de llegada — celdas vacías, mismo criterio del estado gris). El DEFAULT (2.5)
   * aplica SOLO a la bajada/nodos; el campo devuelto conserva el valor CRUDO del dibujo
   * (null si el dibujo no lo trae) para que al mezclar sobreviva lo digitado. */
  const altDeriv: number | null = montDer ? (leerAltDeriv(montDer) ?? ALT_DERIV_DEF) : null;
  /** Bajada de la llegada (techo − altDeriv) solo cuando hay montante que la defina. */
  const bajadaDe = (esLlegada: boolean): number =>
    esLlegada && altDeriv !== null ? Math.max(0, techo - altDeriv) : 0;

  /* Correlativo de rociadores sin número del piso: el reparto (#N dibujados primero, luego
   * correlativo a los pendientes en orden de dibujo) vive en sprinklerNumbers.ts (A-PIPE-2);
   * `t.acc` ya es accesoriosDe(t.el) medido al construir el trazo. */
  const asignadosPorTrazo = asignarNumerosRociador(trazos);

  /* Aristas EXPLÍCITAS de conexión (A-PIPE-2): capturadas al emitir cada fila en
     crearRegistroAristas (connectedRowsEdges.ts, etapa 9.1). */
  const {
    aristasTramos,
    aristasRamales,
    aristaDeFilaEntera,
    registrarAristaTramo,
    registrarAristaRamal,
  } = crearRegistroAristas();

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
  /* Ramales finales de derivación sin rociadores que salen como TRAMO (ver el bucle): se
   *  nombran con la etiqueta del dibujo al cerrar el bloque de tramos, como el tronco. */
  const derivTramos: { fila: TuberiaRow; idTrazo: string }[] = [];
  /* Puntos donde la pasada principal YA contó su tee (auto por giro o dibujada en la entrega):
   * la pasada de intersecciones no los vuelve a contar (una tee por intersección). */
  const puntosTeeCubiertos: Punto[] = [];
  const splitTramos: TuberiaRow[] = [];
  let iR = 0;
  const nombreR = (): string => `R${++iR}`;
  for (const t of ordenados) {
    // El ramal final sigue en Ramales, pero también conduce desde el nudo remoto
    // hasta el montante. Sin esta arista los conectores no alcanzan la derivación.
    const llegadaFinal = deriv?.trazo === t && esDerivFinal(t.el);
    const con = llegadaFinal ? letraDeriv : conDe.get(t.orden) || '';
    /* Sin conexión (ramal final de derivación suelto, o red sin montante): manda el extremo
     * pts[0] por defecto y sin letra de nudo — la conexión la avisará computeRed. */
    const conecta = conexiones.get(t.orden);
    const esDeriv = esDerivFinal(t.el);
    const esB = resolverExtremoConexion({
      t,
      llegadaFinal,
      deriv,
      conecta,
      nombrePropioDe,
      posMont,
      troncoPos,
    });
    const pts = t.el.pts || [];
    const idxCon = esB ? pts.length - 1 : 0;
    const esLlegada = con === letraDeriv;
    const bajada = bajadaDe(esLlegada);
    const posDib = posicionesRociadoresEnArco(t, esB);
    /* Tee: las dibujadas cuentan; si el flujo gira en el nudo y no hay tee dibujada ahí, 1 auto. */
    const gira = giraEnEntrega({ pts, esB, esLlegada, conecta, troncoPos });
    // Sin conexión resuelta no hay sentido de flujo que afirmar: el render cae a su fallback
    // por el rociador del extremo. La fila se exporta igual.
    if (conecta || llegadaFinal) flujoDesdeFin.set(t.el.id, esB);
    const delExtremo = (idx: number, texto?: string, accesorio?: string) => {
      const med = t.el.accMed?.[`accMed${idx}`];
      /* Un texto que solo repite una etiqueta de rociador («Rociador #1») no va a la tabla de
       * recorrido: manda el ROC-N del glifo, igual que en el dibujo (ped. 2026-12-03). */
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
          nombreR,
          codigosEsp: args.codigosEsp,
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
     * se conserva la primera coincidencia por nombre, como antes.
     * Resoluci?n en connectedRowsRemoteKey.ts (etapa 9.6). */
    const tolRemoto = Math.max(TOL_PUNTO, tolContactoDe(t));
    const claveRemota = resolverClaveRemota({
      nombreRemoto,
      puntoRemoto,
      tolRemoto,
      clavePorNombre,
      nudos,
      splitPuntos,
      puntoTroncoEn,
    });
    const filaEntera = filaDeRamal(
      { t, con, esB, idxCon, esLlegada, bajada, gira, esDeriv, posDib, nudoEntrada: claveRemota },
      {
        nombreR,
        delExtremo,
        numerosRociador: () => numerosRociadorEn(t.acc, asignadosPorTrazo.get(t.orden)),
        altDeriv,
        codigosEsp: args.codigosEsp,
      },
    );
    /* Ramal definido como DERIVACIÓN y sin rociadores que fluyen: va a la tabla de TRAMOS
     * (ped. usuario 2026-12-17) como conducción claveRemota→con, conservando id, accesorios
     * (VM+DF automáticos ya van en su esp) y desglose. Con rociadores o sin nudo remoto
     * resoluble queda en Ramales: como tramo perdería sus rociadores del cálculo. */
    if (esDeriv && t.roci === 0 && claveRemota && claveRemota !== con && con) {
      const tramoDeriv: TuberiaRow = {
        ...filaEntera,
        de: claveRemota,
        a: con,
        L: filaEntera.Lr,
        desgPlanta: t.L,
        ...(esLlegada ? { desgBajada: bajada } : {}),
      };
      delete tramoDeriv.dib;
      delete tramoDeriv.fluDib;
      delete tramoDeriv.fluyen;
      delete tramoDeriv.con;
      delete tramoDeriv.nudoEntrada;
      delete tramoDeriv.Lr;
      iR--; /* el correlativo R consumido por la fila entera se reutiliza en la siguiente */
      derivTramos.push({ fila: tramoDeriv, idTrazo: String(t.id) });
    } else {
      ramalesRows.push(filaEntera);
      aristaDeFilaEntera.set(filaEntera, registrarAristaRamal(filaEntera));
    }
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
   * la bajada (techo − altDeriv) y sus 2 codos (o 1 si el quiebre de planta ya está dibujado). */
  const tramosRows: TuberiaRow[] = [];
  const { nombreT, nombreTDe } = crearNombradorTramos();
  const rotuloDeTrazo = new Map(trazos.map((t) => [String(t.id), String(t.el.label || '').trim()]));
  /* Claves que las piezas del tronco fijan desde el nombre propio del extremo remoto:
   * la pasada de sueltos las reutiliza para no duplicar ese nudo con otra clave. */
  /* R-04 (revisión 2026-12-11): el nombre del extremo remoto se asocia también a su POSICIÓN.
   * Reutilizar la clave solo con coincidencia geométrica evita que dos «B» físicamente
   * separados compartan el mismo nudo hidráulico (conexiones, cotas y resultados).
   * `clavePorNombre` se declara junto a la caminata de conectores (H-03), que también
   * registra ahí sus contactos aceptados; las piezas del tronco la completan abajo. */
  for (const f of splitTramos) {
    f.nombre = nombreT();
    tramosRows.push(f);
    registrarAristaTramo(f);
  }
  for (const { fila, idTrazo } of derivTramos) {
    fila.nombre = nombreTDe(rotuloDeTrazo.get(idTrazo) || '');
    tramosRows.push(fila);
    registrarAristaTramo(fila);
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
        nombreR,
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
  const distDeriv = calcularDistanciasADerivacion(letraDeriv, tramosRows, ramalesRows, conectores);
  for (const c of conectores) {
    const filaConector = filaDeConector(
      c,
      letraDeriv,
      sinDeriv,
      textoExtremo,
      () => nombreTDe(rotuloDeTrazo.get(String(c.t.id)) || ''),
      args.codigosEsp,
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
  /* Tees por intersección entre ramales (ped. usuario 2026-12-13): toda T o cruce entre dos
   * ramales lleva exactamente 1 tee en Accesorios del brazo, asignada al entrante; las ya
   * contadas arriba (puntosTeeCubiertos) no se duplican. La acumulación de puntos cubiertos
   * (ramales y conectores, arriba) ocurre ANTES de esta llamada, como en el pipeline original. */
  aplicarTeesDeInterseccion({
    trazos,
    filasPorTrazoId,
    cubiertos: puntosTeeCubiertos,
  });

  return {
    ramalesRows,
    tramosRows,
    aristasTramos,
    aristasRamales,
    aristaDeFilaEntera,
    registrarAristaTramo,
    registrarAristaRamal,
    nombreTDe,
    nombreR,
    asignadosPorTrazo,
    nodosRemotosDefinidos,
    altDeriv,
  };
}
