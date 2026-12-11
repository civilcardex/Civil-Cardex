/**
 * Caminata del TRONCO de un piso RCI (Red Contra Incendio) — M-02, revisión 2026-12-11:
 * desde la derivación hacia lo remoto se encadenan los trazos SIN rociadores; si la cadena
 * se ramifica, gana la continuación más larga (simplificación Fase 1). Aquí también se
 * ubica un punto del tronco por su posición de arco (m desde lo remoto).
 * Ej: derivación en A y cadena A→B→C de trazos sin rociadores → tronco [C→B, B→A] remoto→derivación.
 */
import type { Punto, TrazoDib, TramoTronco } from './types.ts';
import { lonSeg, tolContactoDe, totalPxDe } from './puras.ts';

export interface TroncoCalculado {
  /** Trazos del tronco, en orden remoto → derivación. */
  tronco: { t: TrazoDib; bajaEsA: boolean }[];
  /** Órdenes de los trazos que ya son tronco. */
  enTronco: Set<number>;
  /** Sentido de flujo por id de trazo: true = descarga por el FIN del dibujo. */
  flujoDesdeFin: Map<string, boolean>;
  /** Piezas posicionadas para nombrar nudos y repartir accesorios. */
  troncoPos: TramoTronco[];
  totalTronco: number;
}

/**
 * Encadena el tronco desde la derivación hacia lo remoto.
 * @param trazos - Trazos del piso.
 * @param pDer - Punto de derivación del tronco.
 * @param esDerivFinal - Marca de «ramal final de derivación» (nunca entra al tronco).
 * @returns Cadena, posiciones y banderas.
 */
export function caminarTronco(
  trazos: readonly TrazoDib[],
  pDer: Punto,
  esDerivFinal: (el: TrazoDib['el']) => boolean,
): TroncoCalculado {
  const enTronco = new Set<number>();
  const tronco: { t: TrazoDib; bajaEsA: boolean }[] = [];
  let punto: Punto = pDer;
  for (;;) {
    let mejor: TrazoDib | null = null;
    let mejorBajaEsA = false;
    for (const t of trazos) {
      // Un ramal final de derivación SIEMPRE sale como fila R: ni con rociTot 0 (sin
      // rociadores) el tronco se lo come — el flag manda sobre la regla de la cadena.
      if (t.rociTot > 0 || enTronco.has(t.orden) || esDerivFinal(t.el)) continue;
      const tolCadena = tolContactoDe(t);
      const tocaA = Math.hypot(t.a.x - punto.x, t.a.y - punto.y) < tolCadena;
      const tocaB = Math.hypot(t.b.x - punto.x, t.b.y - punto.y) < tolCadena;
      if (!tocaA && !tocaB) continue;
      if (!mejor || t.L > mejor.L) {
        mejor = t;
        mejorBajaEsA = tocaA;
      }
    }
    if (!mejor) break;
    enTronco.add(mejor.orden);
    /* `punto` era el extremo de DERIVACIÓN del trazo; el remoto es el opuesto. */
    tronco.push({ t: mejor, bajaEsA: mejorBajaEsA });
    punto = mejorBajaEsA ? mejor.b : mejor.a;
  }
  tronco.reverse(); // orden remoto → derivación
  const flujoDesdeFin = new Map(tronco.map((x) => [x.t.el.id, !x.bajaEsA]));
  const totalTronco = tronco.reduce((s, x) => s + x.t.L, 0);
  let acum = 0;
  const troncoPos: TramoTronco[] = tronco.map((x) => {
    const pos = { t: x.t, o: acum, fin: acum + x.t.L, remotoEsA: !x.bajaEsA };
    acum += x.t.L;
    return pos;
  });
  return { tronco, enTronco, flujoDesdeFin, troncoPos, totalTronco };
}

/**
 * Punto del tronco en una posición de arco (m desde lo remoto). Sirve para nombrar
 * clústeres desde el tronco mismo (la punta de un ramal en difusa puede traer su nombre
 * propio en el ANFITRIÓN, no en el clúster del tronco).
 * @param troncoPos - Piezas posicionadas del tronco.
 * @param pos - Posición de arco a resolver.
 * @returns Coordenadas del punto o null si la posición no cae en el tronco.
 */
export function puntoEnTronco(troncoPos: readonly TramoTronco[], pos: number): Punto | null {
  for (const x of troncoPos) {
    if (pos < x.o - 1e-9 || pos > x.fin + 1e-9) continue;
    const pts = x.t.el.pts || [];
    if (pts.length < 2) return { x: pts[0]?.[0] ?? 0, y: pts[0]?.[1] ?? 0 };
    const fracT = x.t.L > 0 ? (pos - x.o) / x.t.L : 0;
    const f = x.remotoEsA ? fracT : 1 - fracT;
    let target = f * totalPxDe(pts);
    for (let i = 0; i < pts.length - 1; i++) {
      const seg = lonSeg(pts, i);
      if (target <= seg || i === pts.length - 2) {
        const t = seg > 0 ? Math.max(0, Math.min(1, target / seg)) : 0;
        return {
          x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
          y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
        };
      }
      target -= seg;
    }
  }
  return null;
}
