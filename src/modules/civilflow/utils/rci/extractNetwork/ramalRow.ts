/** Formación de la fila R de un RAMAL sin secciones de split: arma la fila de Ramales (textos,
 *  codos/tees, desglose y posiciones de rociador) con la conectividad ya resuelta. Ej: ramal
 *  con 2 rociadores y giro en el nudo → fila R con dib 2, tee +1 y posDib reales. */
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { TrazoDib } from './types.ts';
import {
  RE_CODO45,
  RE_CODO90,
  RE_ROCIADOR,
  RE_TEE,
  codoEnVertice,
  contarAcc,
  espConDerivacion,
  espDesdeAccMed,
  teesEnVertice,
} from './puras.ts';

export interface DepsFilaRamal {
  /** Etiqueta R de la fila (R1, R2…). */
  nombreR: () => string;
  /** Texto del extremo (definido por el usuario o ROC-N). */
  delExtremo: (idx: number, texto?: string, accesorio?: string) => string;
  /** Rango de rociadores dibujados del trazo (mín–máx), si lo hay. */
  numerosRociador: () => { min: number; max: number } | null;
  /** altDeriv del montante: null = sin llegada real (no hay codos de bajada). */
  altDeriv: number | null;
  /** Códigos especiales del catálogo del proyecto (H-02); sin él solo cuentan los estándar. */
  codigosEsp?: ReadonlySet<string>;
}

export interface ArgsFilaRamal {
  t: TrazoDib;
  /** Nudo de conexión ya resuelto ('' si el ramal no toca la red). */
  con: string;
  /** ¿La conexión es el extremo FIN del dibujo? */
  esB: boolean;
  idxCon: number;
  esLlegada: boolean;
  bajada: number;
  /** ¿El flujo gira en el nudo respecto del tronco? (tee automática). */
  gira: boolean;
  esDeriv: boolean;
  posDib: number[] | undefined;
  /** Clave del nudo definido donde apoya el extremo REMOTO del trazo (el opuesto a la
   *  entrega): el ramal eslabona ese nudo con `con` en el grafo (cadena por ramales). */
  nudoEntrada?: string;
}

/**
 * Arma la fila R de un ramal.
 * @param a - Conectividad y datos del trazo.
 * @param d - Número de fila, textos y rociadores.
 * @returns Fila lista para la tabla de Ramales.
 */
export function filaDeRamal(a: ArgsFilaRamal, d: DepsFilaRamal): TuberiaRow {
  const { t, con, esB: _esB, idxCon, esLlegada, bajada, gira, esDeriv, posDib } = a;
  const pts = t.el.pts || [];
  /* Ramal final de derivación: SIEMPRE lleva 2 codos 90°, 1 tee, 1 VM y 1 DF (ped. usuario
   *  2026-12-17; max, no suma — si el dibujo ya los contó no se duplican). Los 2 codos de
   *  llegada existen solo con bajada real (altDeriv del montante). */
  const c90Base =
    contarAcc(t.acc, RE_CODO90) +
    (esLlegada && d.altDeriv !== null ? (codoEnVertice(t.acc, idxCon) ? 1 : 2) : 0);
  /* Doctrina del brazo: las tees de SALIDA a cada rociador (vértice con accMed rociador)
   * son de PASO y NO se cuentan en la columna tee; sí cuentan la tee donde ENTREGA (nudo
   * con, idxCon) y las tees en vértices sin rociador. La auto por giro queda igual. */
  const verticeConRociador = (idx: number): boolean =>
    t.acc.some((x) => x.idx === idx && RE_ROCIADOR.test(x.tipo));
  const teesContables = t.acc.filter(
    (x) => RE_TEE.test(x.tipo) && (x.idx === idxCon || !verticeConRociador(x.idx)),
  ).length;
  const teeBase = teesContables + (gira && teesEnVertice(t.acc, idxCon) === 0 ? 1 : 0);
  const fila: TuberiaRow = {
    nombre: d.nombreR(),
    iniDibujo: d.delExtremo(0, t.el.ini, t.el.accesorioInicio),
    finDibujo: d.delExtremo(pts.length - 1, t.el.fin, t.el.accesorioFin),
    dib: t.rociTot,
    fluDib: t.roci,
    fluyen: '',
    mat: t.mat,
    dn: t.dn || 'auto',
    S: '',
    Lr: t.L + bajada,
    c45: contarAcc(t.acc, RE_CODO45),
    c90: esDeriv ? Math.max(c90Base, 2) : c90Base,
    tee: esDeriv ? Math.max(teeBase, 1) : teeBase,
    mar: '',
    comp: '',
    ret: '',
    esp: esDeriv
      ? espConDerivacion(espDesdeAccMed(t.acc, d.codigosEsp))
      : espDesdeAccMed(t.acc, d.codigosEsp),
    leqOtros: '',
    zr: '',
    con,
    ...(a.nudoEntrada && a.nudoEntrada !== con ? { nudoEntrada: a.nudoEntrada } : {}),
    id: t.id,
  };
  if (esDeriv) fila.derivFinal = true;
  const numsDib = d.numerosRociador();
  if (numsDib) {
    fila.rocDibIni = numsDib.min;
    fila.rocDibFin = numsDib.max;
  }
  if (esLlegada) {
    fila.desgPlanta = t.L;
    fila.desgBajada = bajada;
  }
  if (posDib) {
    fila.posDib = posDib;
    // El arco incluye la bajada: la conexión del ramal de llegada está al pie de la
    // derivación (Lr = t.L + bajada), y el último tramo del walk transporta el caudal total.
    fila.posConDib = t.L + bajada;
  }
  return fila;
}
