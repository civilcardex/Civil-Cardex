/** Emisión de las secciones de un trazo SUELTO: una fila por sección (tramo T entre dos nudos,
 *  ramal R con extremo libre) con accesorios y rociadores; fronteras ya resueltas. Ej:
 *  horizontal con nudo N1–N2 en el centro y puntas libres → T central + 2 R de extremos. */
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { TrazoDib } from './types.ts';
import {
  RE_CODO45,
  RE_CODO90,
  RE_ROCIADOR,
  RE_TEE,
  contarAcc,
  espDesdeAccMed,
  lonSeg,
  totalPxDe,
} from './puras.ts';

export interface SeccionSuelta {
  tramos: TuberiaRow[];
  ramales: TuberiaRow[];
}

/**
 * Arma las filas de las secciones de un trazo suelto.
 * @param a - Trazo, fronteras, rótulo y numeradores/nombres.
 * @returns Filas T (entre nudos) y R (con extremo libre).
 */
export function filasDeSeccionesSueltas(a: {
  t: TrazoDib;
  /** Fronteras ordenadas por fracción de arco (0 y 1 incluidas) con su letra ('' = libre). */
  bs: ReadonlyArray<{ frac: number; letra: string }>;
  rotulo: string;
  iniDibujo: string;
  finDibujo: string;
  numerosRociador: (accs: ReadonlyArray<{ tipo: string; idx: number }>) => {
    min: number;
    max: number;
  } | null;
  /** Nombre visible de la fila T para este rótulo: el pipeline deduplica por etiqueta en
   *  TODO el piso (nombreTDe), no por trazo (H-20). '' → numeración T clásica. */
  nombreT: (rotulo: string) => string;
  nombreR: () => string;
  /** Códigos especiales del catálogo del proyecto (H-02). */
  codigosEsp?: ReadonlySet<string>;
}): SeccionSuelta {
  const { t, bs, rotulo, iniDibujo, finDibujo, numerosRociador, nombreT, nombreR, codigosEsp } = a;
  const pts = t.el.pts || [];
  const totalPx = totalPxDe(pts);
  const accFrac = (idx: number): number => {
    let acc = 0;
    for (let i = 0; i < idx && i < pts.length - 1; i++) acc += lonSeg(pts, i);
    return totalPx > 0 ? acc / totalPx : 0;
  };
  const out: SeccionSuelta = { tramos: [], ramales: [] };
  /* Trazo PARTIDO (más de una sección o con rociadores que fluyen): cada sección lleva sufijo
   * explícito `#s{k}t`/`#s{k}r` (H-02), NUNCA el id pelado de la fila entera del trazo. Con el
   * esquema anterior la 1.ª sección emitida heredaba `t.id`: si era un tramo T entre definidos
   * colisionaba con la fila R entera (el dedup la borraba perdiendo sus rociadores), y si era
   * una R de extremo con rociadores NF (dib>0) entraba en `basesConRociadores` y el dedup
   * borraba los tramos T del mismo trazo. `baseDeId` del pipeline reconoce estos sufijos. */
  const partido = bs.length > 2 || t.roci > 0;
  let emitidas = 0;
  for (let k = 0; k < bs.length - 1; k++) {
    const f1 = bs[k].frac,
      f2 = bs[k + 1].frac;
    const L = (f2 - f1) * (t.L || 0);
    if (L <= 1e-9) continue;
    const esUltima = k === bs.length - 2;
    const enSeccion = t.acc.filter((acc) => {
      const fa = accFrac(acc.idx);
      return fa >= f1 - 1e-9 && (esUltima ? fa <= f2 + 1e-9 : fa < f2 - 1e-9);
    });
    const entreDefinidos = !!(bs[k].letra && bs[k + 1].letra);
    if (!entreDefinidos && t.roci > 0) continue;
    /* Dibujados de la SECCIÓN (incl. NF, deduplicado por vértice): un ramal con todos sus
     * rociadores en NF tiene roci=0 y cae aquí como suelto — su dibujados NO es 0. */
    const dibVistos = new Set<number>();
    const fluVistos = new Set<number>();
    for (const acc of enSeccion) {
      if (!RE_ROCIADOR.test(acc.tipo)) continue;
      dibVistos.add(acc.idx);
      if (!/NF/.test(acc.tipo)) fluVistos.add(acc.idx);
    }
    const base: TuberiaRow = {
      de: bs[k].letra,
      a: bs[k + 1].letra,
      iniDibujo: k === 0 ? iniDibujo : '',
      finDibujo: esUltima ? finDibujo : '',
      mat: t.mat,
      dn: t.dn || 'auto',
      L,
      c45: contarAcc(enSeccion, RE_CODO45),
      c90: contarAcc(enSeccion, RE_CODO90),
      tee: contarAcc(enSeccion, RE_TEE),
      mar: '',
      comp: '',
      ret: '',
      esp: espDesdeAccMed(enSeccion, codigosEsp),
      leqOtros: '',
      id: partido ? `${t.id}#s${k}${entreDefinidos ? 't' : 'r'}` : t.id,
      desgPlanta: L,
    };
    if (entreDefinidos) {
      base.nombre = nombreT(rotulo);
      base.sinConexion = true;
      out.tramos.push(base);
    } else {
      base.nombre = nombreR();
      base.Lr = L;
      base.con = bs[k + 1].letra || bs[k].letra;
      base.dib = dibVistos.size;
      base.fluDib = fluVistos.size;
      delete base.de;
      delete base.a;
      out.ramales.push(base);
    }
    const numsSec = numerosRociador(enSeccion);
    if (numsSec) {
      base.rocDibIni = numsSec.min;
      base.rocDibFin = numsSec.max;
    }
    emitidas++;
  }
  /* Sin longitud (totalL ausente): la sección entera sale igual, con L del estado. */
  if (emitidas === 0) {
    const entreDefinidos = !!(bs[0]?.letra && bs[bs.length - 1]?.letra);
    if (entreDefinidos || t.roci === 0) {
      const base: TuberiaRow = {
        de: bs[0]?.letra || '',
        a: bs[bs.length - 1]?.letra || '',
        iniDibujo,
        finDibujo,
        mat: t.mat,
        dn: t.dn || 'auto',
        L: t.L,
        c45: contarAcc(t.acc, RE_CODO45),
        c90: contarAcc(t.acc, RE_CODO90),
        tee: contarAcc(t.acc, RE_TEE),
        mar: '',
        comp: '',
        ret: '',
        esp: espDesdeAccMed(t.acc, codigosEsp),
        leqOtros: '',
        id: partido ? `${t.id}#s0${entreDefinidos ? 't' : 'r'}` : t.id,
        desgPlanta: t.L,
      };
      if (entreDefinidos) {
        base.nombre = nombreT(rotulo);
        base.sinConexion = true;
        out.tramos.push(base);
      } else {
        base.nombre = nombreR();
        base.Lr = t.L;
        base.con = bs[bs.length - 1]?.letra || bs[0]?.letra || '';
        base.dib = t.rociTot;
        base.fluDib = t.roci;
        delete base.de;
        delete base.a;
        out.ramales.push(base);
      }
      const numsTodo = numerosRociador(t.acc);
      if (numsTodo) {
        base.rocDibIni = numsTodo.min;
        base.rocDibFin = numsTodo.max;
      }
    }
  }
  return out;
}
