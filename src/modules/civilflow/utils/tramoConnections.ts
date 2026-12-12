/** Bajante mínimo para buscar conexión por extremo: id, posición,
 *  desplazamientos por nivel y recibeDeIds (ramales que llegan al bajante).
 *  Ej: `{ id: 'BAN1', x: 10, y: 20, recibeDeIds: [] }`. */
export interface BajanteParaConexion {
  id: string;
  x: number;
  y: number;
  desplazamientos?: Record<string, { dx?: number; dy?: number }>;
  recibeDeIds?: string[];
}

/** Todo lo que la búsqueda de bajante por extremo necesita: bajantes del plano,
 *  nivel, ramal (id y rótulo) y sus dos puntos extremos, para resolver la
 *  conexión sin releer el dibujo. Ej: { bajantes:[ban1], lvlLabel:'P1', ramalId:'RAF1', pStart:[0,0], pEnd:[10,0] }. */
export interface ContextoConexionTramo<B extends BajanteParaConexion> {
  bajantes: B[];
  lvlLabel: string;
  ramalId: string;
  ramalLabel?: string;
  pStart: number[];
  pEnd: number[];
}

/** Encuentra el bajante de un extremo de tramo para conservar su conexión en
 *  las tablas: si ya recibe explícito a este ramal, manda el extremo más cercano
 *  a él; si no, vale el primero a menos de 2.0. Ej: BAN1 en (10,0) recibe a RAF1 y el punto (11,0) está más cerca que el otro extremo (30,0) → BAN1. */
export function buscarBajanteConectado<B extends BajanteParaConexion>(
  pt: number[],
  ctx: ContextoConexionTramo<B>,
): B | null {
  for (const b of ctx.bajantes) {
    const disp = b.desplazamientos?.[ctx.lvlLabel] || {};
    const bx = b.x + (disp.dx || 0);
    const by = b.y + (disp.dy || 0);
    const isExplicit =
      b.recibeDeIds &&
      (b.recibeDeIds.includes(ctx.ramalId) ||
        (ctx.ramalLabel && b.recibeDeIds.includes(ctx.ramalLabel)));
    const dist = Math.hypot(pt[0] - bx, pt[1] - by);
    if (isExplicit) {
      const otherPt = pt === ctx.pStart ? ctx.pEnd : ctx.pStart;
      const otherDist = Math.hypot(otherPt[0] - bx, otherPt[1] - by);
      if (dist < otherDist) return b;
    } else if (dist < 2.0) {
      return b;
    }
  }
  return null;
}
