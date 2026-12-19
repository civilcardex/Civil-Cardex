/** Secciones de un anfitrión PARTIDO por tee(s) definida(s): la remota/intermedias con rociadores
 *  salen como R en orden de flujo; sin rociadores, como T encadenando hasta la conexión. Ej:
 *  «RRCI7 llega a B» sobre RRCI8 → sección remota R con con=B y tramo B→origCon. */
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
  lonSeg,
  totalPxDe,
} from './puras.ts';

export interface SplitDeRamall {
  /** Fracción de arco (0..1 desde pts[0]) donde la punta apoya sobre el anfitrión. */
  frac: number;
  /** Clave del nudo definido que crea la punta. */
  key: string;
  /** Nombre propio digitado en la punta que llega. */
  nombre: string;
}

export interface ArgsFilasSplit {
  t: TrazoDib;
  /** Splits del anfitrión (frac + clave), en el orden en que se detectaron. */
  splits: readonly SplitDeRamall[];
  /** Clave de conexión ORIGINAL del anfitrión (la conserva el tramo inferior). */
  origCon: string;
  /** ¿La conexión del anfitrión es el extremo FIN del dibujo? */
  esB: boolean;
  idxCon: number;
  esDeriv: boolean;
}

export interface DepsFilasSplit {
  letraDeriv: string;
  /** altDeriv del montante: null = sin llegada real (no hay codos de bajada). */
  altDeriv: number | null;
  /** Bajada (techo − altDeriv) solo en la llegada a la derivación. */
  bajadaDe: (esLlegada: boolean) => number;
  /** Texto del extremo (definido por el usuario o ROC-N). */
  delExtremo: (idx: number, texto?: string, accesorio?: string) => string;
  /** Rango de rociadores dibujados de unos accesorios (mín–máx), si lo hay. */
  numerosRociador: (accs: readonly { tipo: string; idx: number }[]) => {
    min: number;
    max: number;
  } | null;
  /** Etiqueta R de la fila (R1, R2…). */
  nombreR: () => string;
  /** Códigos especiales del catálogo del proyecto (H-02). */
  codigosEsp?: ReadonlySet<string>;
}

/**
 * Arma las filas R/T de las secciones de un anfitrión partido por tee(s) definida(s).
 * @param a - Trazo anfitrión, sus splits y su conexión original.
 * @param d - Textos, numeración, bajada y rango de rociadores.
 * @returns Filas R de las secciones con rociadores (y la remota) y filas T del resto.
 */
export function filasDeSeccionesPartidas(
  a: ArgsFilasSplit,
  d: DepsFilasSplit,
): { ramales: TuberiaRow[]; tramos: TuberiaRow[] } {
  const { t, splits, origCon, esB, idxCon, esDeriv } = a;
  const { letraDeriv, altDeriv, bajadaDe, delExtremo } = d;
  const pts = t.el.pts || [];
  const ramales: TuberiaRow[] = [];
  const tramos: TuberiaRow[] = [];
  const bounds = [...splits].sort((x, y) => x.frac - y.frac);
  const totalPxS = totalPxDe(pts);
  const accFracS = (idx: number): number => {
    let acc = 0;
    for (let i = 0; i < idx; i++) acc += lonSeg(pts, i);
    return totalPxS > 0 ? acc / totalPxS : 0;
  };
  const bKeys: (string | null)[] = [null, ...bounds.map((b) => b.key), null];
  const bFracs = [0, ...bounds.map((b) => b.frac), 1];
  type SecSplit = { f1: number; f2: number; pre: string | null; post: string };
  const secsPts: SecSplit[] = [];
  for (let i = 0; i < bFracs.length - 1; i++) {
    secsPts.push(
      esB
        ? { f1: bFracs[i], f2: bFracs[i + 1], pre: bKeys[i], post: bKeys[i + 1] ?? origCon }
        : { f1: bFracs[i], f2: bFracs[i + 1], pre: bKeys[i + 1], post: bKeys[i] ?? origCon },
    );
  }
  const secs = esB ? secsPts : [...secsPts].reverse();
  for (let j = 0; j < secs.length; j++) {
    const sec = secs[j];
    const Lsec = (sec.f2 - sec.f1) * (t.L || 0);
    if (Lsec <= 1e-9) continue;
    const ptsIdx = esB ? j : secs.length - 1 - j;
    const esUltimaPts = ptsIdx === secsPts.length - 1;
    const enSeccion = t.acc.filter((a2) => {
      const fa = accFracS(a2.idx);
      return fa >= sec.f1 - 1e-9 && (esUltimaPts ? fa <= sec.f2 + 1e-9 : fa < sec.f2 - 1e-9);
    });
    const fluAcc: typeof enSeccion = [];
    const dibAcc: typeof enSeccion = [];
    {
      const vistosFlu = new Set<number>();
      const vistosDib = new Set<number>();
      for (const a2 of enSeccion) {
        if (!RE_ROCIADOR.test(a2.tipo)) continue;
        if (!vistosDib.has(a2.idx)) {
          vistosDib.add(a2.idx);
          dibAcc.push(a2);
        }
        if (!/NF/.test(a2.tipo) && !vistosFlu.has(a2.idx)) {
          vistosFlu.add(a2.idx);
          fluAcc.push(a2);
        }
      }
    }
    const esTermDown = j === secs.length - 1;
    const bajadaSec = sec.post === letraDeriv ? bajadaDe(true) : 0;
    const c90Extra =
      esTermDown && sec.post === letraDeriv && altDeriv !== null
        ? codoEnVertice(t.acc, idxCon)
          ? 1
          : 2
        : 0;
    if (fluAcc.length > 0 || j === 0) {
      const filaS: TuberiaRow = {
        nombre: d.nombreR(),
        iniDibujo:
          j === 0
            ? delExtremo(
                esB ? 0 : pts.length - 1,
                esB ? t.el.ini : t.el.fin,
                esB ? t.el.accesorioInicio : t.el.accesorioFin,
              )
            : '',
        finDibujo: esTermDown
          ? delExtremo(
              idxCon,
              esB ? t.el.fin : t.el.ini,
              esB ? t.el.accesorioFin : t.el.accesorioInicio,
            )
          : '',
        dib: dibAcc.length,
        fluDib: fluAcc.length,
        fluyen: '',
        mat: t.mat,
        dn: t.dn || 'auto',
        S: '',
        Lr: Lsec + bajadaSec,
        c45: contarAcc(enSeccion, RE_CODO45),
        c90: contarAcc(enSeccion, RE_CODO90) + c90Extra,
        tee: contarAcc(enSeccion, RE_TEE),
        mar: '',
        comp: '',
        ret: '',
        esp: espDesdeAccMed(enSeccion, d.codigosEsp),
        leqOtros: '',
        zr: '',
        con: sec.post,
        ...(sec.pre ? { nudoEntrada: sec.pre } : {}),
        id: `${t.id}#s${j}r`,
      };
      if (esDeriv && esTermDown) {
        filaS.derivFinal = true;
        filaS.c90 = Math.max(filaS.c90 as number, 2);
        filaS.tee = Math.max(filaS.tee as number, 1);
      }
      const numsSec = d.numerosRociador(enSeccion);
      if (numsSec) {
        filaS.rocDibIni = numsSec.min;
        filaS.rocDibFin = numsSec.max;
      }
      if (sec.post === letraDeriv) {
        filaS.desgPlanta = Lsec;
        filaS.desgBajada = bajadaSec;
      }
      if (fluAcc.length > 0 && t.L > 0) {
        filaS.posDib = fluAcc
          .map((a2) => {
            const fa = accFracS(a2.idx);
            return esB ? (fa - sec.f1) * t.L : (sec.f2 - fa) * t.L;
          })
          .sort((x, y) => x - y);
        filaS.posConDib = Lsec + bajadaSec;
      }
      /* Sección terminal de derivación SIN rociadores que fluyen: sale como TRAMO (misma
       * regla que la fila entera en connectedRows.ts) si tiene nudo de entrada resoluble. */
      if (esDeriv && esTermDown && fluAcc.length === 0 && sec.pre) {
        filaS.esp = espConDerivacion(filaS.esp || '');
        tramos.push({
          ...filaS,
          de: sec.pre,
          a: sec.post,
          L: filaS.Lr,
          id: `${t.id}#s${j}t`,
        } as TuberiaRow);
        const filaT = tramos[tramos.length - 1];
        delete filaT.dib;
        delete filaT.fluDib;
        delete filaT.fluyen;
        delete filaT.con;
        delete filaT.nudoEntrada;
        delete filaT.Lr;
        delete filaT.rocDibIni;
        delete filaT.rocDibFin;
        delete filaT.posDib;
        delete filaT.posConDib;
      } else {
        if (esDeriv && esTermDown) filaS.esp = espConDerivacion(filaS.esp || '');
        ramales.push(filaS);
      }
    } else {
      tramos.push({
        nombre: '',
        de: sec.pre || '',
        a: sec.post,
        iniDibujo: '',
        finDibujo: '',
        mat: t.mat,
        dn: t.dn || 'auto',
        L: Lsec + bajadaSec,
        c45: contarAcc(enSeccion, RE_CODO45),
        c90: contarAcc(enSeccion, RE_CODO90) + c90Extra,
        tee: contarAcc(enSeccion, RE_TEE),
        mar: '',
        comp: '',
        ret: '',
        esp: espDesdeAccMed(enSeccion, d.codigosEsp),
        leqOtros: '',
        id: `${t.id}#s${j}t`,
        desgPlanta: Lsec,
        ...(sec.post === letraDeriv ? { desgBajada: bajadaSec } : {}),
      });
    }
  }
  /* Tee en el extremo REMOTO del anfitrión (extremo↔extremo en B): la sección degenerada
   * no emite nada, pero el flujo que llega a B necesita el tramo B→su conexión original.
   * H-18: SOLO si ninguna fila ya salió cubriendo key→origCon (R con nudoEntrada=key y
   * con=origCon, o T de sección key→origCon) — emitirlo además duplica la arista
   * B→origCon y network.ts (R-02) rechaza la red («bifurca hacia caminos que vuelven
   * a reunirse»). */
  const remoteSplit = bounds.find((b) => (esB ? b.frac < 1e-3 : b.frac > 1 - 1e-3));
  /* La misma arista ya cubierta como R (nudoEntrada→con) o como T de sección (de→a)
   * tampoco se duplica con #sendt. Y si la clave remota ya ALCANZA origCon por la cadena
   * de secciones emitidas (remota→…→intermedias→tramo inferior), emitir el directo
   * key→origCon crea un camino paralelo que vuelve a reunirse (R-02: «bifurca…»): se omite. */
  const alcanzaOrigCon = (desde: string): boolean => {
    const ady = new Map<string, string[]>();
    const enlazar = (x?: string, y?: string): void => {
      if (!x || !y) return;
      (ady.get(x) || ady.set(x, []).get(x)!).push(y);
    };
    for (const r of ramales) enlazar(r.nudoEntrada, r.con ? String(r.con) : undefined);
    for (const t of tramos) enlazar(t.de ? String(t.de) : undefined, t.a ? String(t.a) : undefined);
    const visto = new Set<string>([desde]);
    const cola = [desde];
    while (cola.length) {
      const cur = cola.shift()!;
      if (cur === origCon) return true;
      for (const nb of ady.get(cur) || []) {
        if (visto.has(nb)) continue;
        visto.add(nb);
        cola.push(nb);
      }
    }
    return visto.has(origCon);
  };
  const yaHayEntradaDirecta =
    !!remoteSplit &&
    (ramales.some((r) => r.nudoEntrada === remoteSplit.key && r.con === origCon) ||
      tramos.some((t) => t.de === remoteSplit.key && t.a === origCon) ||
      alcanzaOrigCon(remoteSplit.key));
  if (remoteSplit && !yaHayEntradaDirecta) {
    const bajadaOrig = origCon === letraDeriv ? bajadaDe(true) : 0;
    tramos.push({
      nombre: '',
      de: remoteSplit.key,
      a: origCon,
      iniDibujo: '',
      finDibujo: '',
      mat: t.mat,
      dn: t.dn || 'auto',
      L: t.L + bajadaOrig,
      c45: contarAcc(t.acc, RE_CODO45),
      c90:
        contarAcc(t.acc, RE_CODO90) +
        (origCon === letraDeriv && altDeriv !== null ? (codoEnVertice(t.acc, idxCon) ? 1 : 2) : 0),
      tee: contarAcc(t.acc, RE_TEE),
      mar: '',
      comp: '',
      ret: '',
      esp: espDesdeAccMed(t.acc, d.codigosEsp),
      leqOtros: '',
      id: `${t.id}#sendt`,
      desgPlanta: t.L,
      ...(origCon === letraDeriv ? { desgBajada: bajadaOrig } : {}),
    });
  }
  return { ramales, tramos };
}
