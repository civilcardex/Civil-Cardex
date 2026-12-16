// Preparación de la entrada de UN piso RCI (Red Contra Incendio): lee trazos y montantes del
// dibujo en su orden de entrada, suma las proyecciones entrepisos (XFG, fantasma entrepisos),
// elige la derivación y deriva escala (m/px). Ej: planta del ejemplo → derivación C, bajada 2.80.
import { num } from '../../../lib/rci/hydraulics.ts';
import { factorMPorPx } from '../../../lib/PlanoEngine/planoCoords.ts';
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
  deriv: DerivacionPiso | null;
  sinDeriv: boolean;
  montDer: BajanteRaw | null;
  arranque: Punto;
  posMont: Punto;
  pDer: Punto;
  mPorPx: number;
}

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
  /* m/px del doc (tolerancia de paralelos copia pura: su separación en px sale de aquí). */
  const mPorPx = factorMPorPx(num((doc as { scaleM?: unknown }).scaleM) || 0.5);

  return { trazos, montantesDib, deriv, sinDeriv, montDer, arranque, posMont, pDer, mPorPx };
}
