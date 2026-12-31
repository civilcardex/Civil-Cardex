// Preparación de la entrada de UN piso RCI (Red Contra Incendio): lee trazos y montantes del
// dibujo en su orden de entrada, suma las proyecciones entrepisos (XFG, fantasma entrepisos),
// elige la derivación y deriva escala (m/px). Ej: planta del ejemplo → derivación C, bajada 2.80.
import { num } from '../../../lib/rci/hydraulics.ts';
import { cmToPlanePx, factorMPorPx } from '../../../lib/PlanoEngine/planoCoords.ts';
import type { BajanteRaw, DrawingData } from '../../drawingSyncTypes.ts';
import {
  TOL_BAJANTE,
  accesoriosDe,
  arranqueTroncoSinDeriv,
  contarRociadores,
  contarRociadoresTotal,
  extremos,
  leerDn,
  leerMaterial,
  tolContactoDe,
} from './puras.ts';
import type { Punto, TrazoDib } from './types.ts';

/** Extremo de contacto con el montante de derivación elegido para el piso. */
export interface DerivacionPiso {
  montDer: BajanteRaw;
  posMont: Punto;
  pDer: Punto;
  trazo: TrazoDib;
  esA: boolean;
}

/** Entrada ya leída de un piso: trazos en orden de dibujo, montantes, derivación y escala. */
export interface EntradaDePiso {
  trazos: TrazoDib[];
  montantesDib: BajanteRaw[];
  /** Órdenes de trazos que terminan en un gabinete (ramal de manguera): nunca son el tronco
   *  de rociadores ni la derivación del piso. */
  ordenesGabinete: Set<number>;
  deriv: DerivacionPiso | null;
  sinDeriv: boolean;
  montDer: BajanteRaw | null;
  arranque: Punto;
  posMont: Punto;
  pDer: Punto;
  mPorPx: number;
}

/** Posición de un gabinete (bajante tipo 'gabinete') para detectar el ramal que lo alimenta.
 *  Con la escala del doc, el área es el glifo real del gabinete (rectángulo 60×33 cm en px de
 *  plano, el mismo que recorta el dibujo): un extremo dentro del glifo es un ramal del gabinete
 *  aunque no caiga en el centro exacto. Sin escala (docs de prueba en metros) se usa TOL_BAJANTE. */
const tocaGabinete = (
  t: TrazoDib,
  gabinetes: ReadonlyArray<{ x?: number; y?: number }>,
  halfW: number | null,
): boolean =>
  gabinetes.some((g) => {
    const gx = g.x || 0;
    const gy = g.y || 0;
    if (halfW == null)
      return (
        Math.hypot(t.a.x - gx, t.a.y - gy) < TOL_BAJANTE ||
        Math.hypot(t.b.x - gx, t.b.y - gy) < TOL_BAJANTE
      );
    const enRect = (p: Punto): boolean =>
      Math.abs(p.x - gx) <= halfW && Math.abs(p.y - gy) <= halfW * 0.55;
    return enRect(t.a) || enRect(t.b);
  });

/** El montante de derivación de la red: el par (montante, trazo) a MENOR distancia global
 *  (por código ini/fin la distancia es 0 — manda el libro del dibujo). Antes mandaba el primer
 *  montante del orden con cualquier trazo dentro de tolerancia, aunque otro estuviera pegado
 *  al extremo (montante mal detectado con dos montantes próximos). Devuelve el montante, su
 *  posición y el EXTREMO del trazo que hace contacto. */
function derivacionDe(
  trazos: readonly TrazoDib[],
  montantesDib: readonly BajanteRaw[],
  ordenesGabinete?: ReadonlySet<number>,
): { montDer: BajanteRaw; posMont: Punto; pDer: Punto; trazo: TrazoDib; esA: boolean } | null {
  const buscar = (
    excluirGabinete: boolean,
  ): {
    montDer: BajanteRaw;
    posMont: Punto;
    pDer: Punto;
    trazo: TrazoDib;
    esA: boolean;
  } | null => {
    let mejorGlobal: {
      m: BajanteRaw;
      mp: Punto;
      t: TrazoDib;
      esA: boolean;
      d: number;
    } | null = null;
    for (const m of montantesDib) {
      const mp = { x: m.x || 0, y: m.y || 0 };
      for (const t of trazos) {
        /* El ramal del gabinete (termina en el gabinete) no es la derivación de la red:
         * primero se busca entre los demás; solo si no hay ninguno cae al conjunto completo. */
        if (excluirGabinete && ordenesGabinete?.has(t.orden)) continue;
        const porCodigoFin = String(t.el.fin || '') === m.code;
        const porCodigoIni = String(t.el.ini || '') === m.code;
        const tolMont = Math.max(TOL_BAJANTE, tolContactoDe(t));
        const dA = porCodigoIni ? 0 : Math.hypot(t.a.x - mp.x, t.a.y - mp.y);
        const dB = porCodigoFin ? 0 : Math.hypot(t.b.x - mp.x, t.b.y - mp.y);
        if (dA < tolMont && (!mejorGlobal || dA < mejorGlobal.d))
          mejorGlobal = { m, mp, t, esA: true, d: dA };
        if (dB < tolMont && (!mejorGlobal || dB < mejorGlobal.d))
          mejorGlobal = { m, mp, t, esA: false, d: dB };
      }
    }
    if (!mejorGlobal) return null;
    return {
      montDer: mejorGlobal.m,
      posMont: mejorGlobal.mp,
      pDer: mejorGlobal.esA ? mejorGlobal.t.a : mejorGlobal.t.b,
      trazo: mejorGlobal.t,
      esA: mejorGlobal.esA,
    };
  };
  return buscar(true) ?? buscar(false);
}

/**
 * Lee el dibujo de un piso y resuelve su derivación, sin tocar la red aguas abajo.
 * @param piso - Identificación del piso (planId para los ids estables de trazo).
 * @param doc - Documento del plano ya cargado (el coordinador descarta el piso sin doc).
 * @returns Entrada completa, o null si el dibujo no tiene ningún trazo RCI válido.
 * Ej: leerEntradaDePiso({ planId: 'p1' }, docP1) → derivación sobre el montante MRCI1.
 */
export function leerEntradaDePiso(
  piso: { planId: string },
  doc: DrawingData,
): EntradaDePiso | null {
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
  if (trazos.length === 0) return null;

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

  /* Trazos que terminan en un gabinete (ramal de manguera): se excluyen del tronco y de la
   * elección de derivación para que no desplacen a la red de rociadores. */
  const gabinetes = [
    ...((doc.bajantes || []) as BajanteRaw[]),
    ...((doc.ramales || []) as BajanteRaw[]),
  ].filter(
    (b) =>
      b.net === 'rci' &&
      b.tipo === 'gabinete' &&
      !(b as { isFantasma?: unknown }).isFantasma &&
      b.x != null &&
      b.y != null,
  );
  const scaleMDoc = num((doc as { scaleM?: unknown }).scaleM) || 0;
  const halfGabW = scaleMDoc > 0 ? cmToPlanePx(scaleMDoc, 60) / 2 : null;
  const ordenesGabinete = new Set<number>(
    trazos.filter((t) => tocaGabinete(t, gabinetes, halfGabW)).map((t) => t.orden),
  );

  const deriv = derivacionDe(trazos, montantesDib, ordenesGabinete);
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
  /* m/px del doc (tolerancia de paralelos copia pura: su separación en px sale de aquí). */
  const mPorPx = factorMPorPx(num((doc as { scaleM?: unknown }).scaleM) || 0.5);

  return {
    trazos,
    montantesDib,
    ordenesGabinete,
    deriv,
    sinDeriv,
    montDer,
    arranque,
    posMont,
    pDer,
    mPorPx,
  };
}
