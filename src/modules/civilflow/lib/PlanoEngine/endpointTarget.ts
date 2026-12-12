import type { PlanoRamal, PlanoBajante } from './PlanoState.ts';

/** Tamaño de celda del índice local de vértices/bajantes: con tolerancia 0.5
 *  basta el vecindario 3×3, para no escanear todo el plano.
 *  Ej: el punto (2.3, 4.7) cae en la celda (2, 4) si la celda mide 1. */
export const CELDA_INDICE = 1;

export const claveCelda = (cx: number, cy: number): string => `${cx},${cy}`;

/** Vértice concreto del índice local: ramal dueño (`r`) e índice (`i`) de uno
 *  de sus puntos, para ubicar candidatos sin copiar coordenadas.
 *  Ej: `{ r: raf1, i: 2 }` es el tercer punto de raf1. */
export interface RefVerticeRamal {
  r: PlanoRamal;
  i: number;
}

/** Junta las listas de las celdas 3×3 que rodean (x, y), porque todo lo que
 *  puede estar a ≤0.5 queda en ese vecindario del índice local.
 *  Ej: para (2.3, 4.7) reúne las celdas (1..3, 3..5). */
export function vecinosDeCelda<T>(mapa: Map<string, T[]>, x: number, y: number): T[] {
  const cx = Math.floor(x / CELDA_INDICE);
  const cy = Math.floor(y / CELDA_INDICE);
  const out: T[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const lista = mapa.get(claveCelda(cx + dx, cy + dy));
      if (!lista) continue;
      for (const item of lista) out.push(item);
    }
  }
  return out;
}

/** Resultado de buscar destino para un extremo: código a escribir (`code`),
 *  si es accesorio (`isAcc`) y elemento apuntado (`ref`), para escribirlo en
 *  ini/fin. Ej: `{ code: 'BAN1', isAcc: false, ref: ban1 }`. */
export interface DestinoExtremo {
  code: string;
  isAcc: boolean;
  esDefinido?: boolean;
  ref: PlanoBajante | PlanoRamal | null;
}

/** Índices y posiciones que el selector de destino consulta, construidos por
 *  la detección en cada llamada, para no reconstruirlos por extremo.
 *  Ej: autoDetectRamalConnections pasa celdas, posiciones y nombres definidos. */
export interface ContextoDestinoExtremo {
  celdasBajantes: Map<string, PlanoBajante[]>;
  posicionBajante: (b: PlanoBajante) => { x: number; y: number };
  ordenBajante: Map<PlanoBajante, number>;
  nombresDefinidos: Array<{ x: number; y: number; nombre: string; ref: PlanoRamal }>;
  celdasVertices: Map<string, RefVerticeRamal[]>;
  ordenRamal: Map<PlanoRamal, number>;
}

/** A qué se conecta el extremo `pt` del ramal `r`, por cercanía a ≤0.5 y en este orden: bajante de la misma red → nombre ya definido en ese punto por otro ramal → vértice de otro ramal de la misma red (un ramal nunca se conecta a un tributario ajeno). Empate de distancia: gana el primero de la lista original. Ej: punta a 0.3 de un bajante san (Sanitaria) → `isAcc:false` con su código, sin buscar más. */
export function buscarDestinoExtremo(
  r: PlanoRamal,
  pt: number[],
  ctx: ContextoDestinoExtremo,
): DestinoExtremo | null {
  // Bajante más cercano de la MISMA red entre los vecinos de celda. El desempate por orden
  // reproduce el barrido completo (se quedaba con el primero de la lista).
  let bestBaj: PlanoBajante | null = null;
  let bestBajDist = Infinity;
  for (const b of vecinosDeCelda(ctx.celdasBajantes, pt[0], pt[1])) {
    if (b.net !== r.net) continue;
    const pos = ctx.posicionBajante(b);
    const d = Math.hypot(pt[0] - pos.x, pt[1] - pos.y);
    if (
      d < bestBajDist ||
      (d === bestBajDist &&
        !!bestBaj &&
        (ctx.ordenBajante.get(b) ?? 0) < (ctx.ordenBajante.get(bestBaj) ?? 0))
    ) {
      bestBajDist = d;
      bestBaj = b;
    }
  }
  if (bestBaj && bestBajDist <= 0.5) {
    const code = bestBaj.code || bestBaj.id;
    return { code, isAcc: false, ref: bestBaj };
  }

  /* Nodo ya definido en este punto por otro ramal: se adopta su nombre propio. */
  for (const def of ctx.nombresDefinidos) {
    if (def.ref === r || def.ref.net !== r.net) continue;
    if (Math.hypot(pt[0] - def.x, pt[1] - def.y) <= 0.5) {
      return { code: def.nombre, isAcc: false, esDefinido: true, ref: def.ref };
    }
  }

  let bestRam: PlanoRamal | null = null;
  let bestRamDist = Infinity;
  for (const ref of vecinosDeCelda(ctx.celdasVertices, pt[0], pt[1])) {
    const rr = ref.r;
    if (rr === r) continue;
    if (rr.net !== r.net) continue;
    // Los ramales no se conectan a tributarios: el código solo bloquea ramal→tributario
    // (r.tipo==='ramal' && rr.tipo==='tributario'); tributario→ramal sí pasa.
    if (r.tipo === 'ramal' && rr.tipo === 'tributario') continue;
    const pt2 = rr.pts?.[ref.i];
    if (!pt2) continue;
    const d = Math.hypot(pt[0] - pt2[0], pt[1] - pt2[1]);
    if (
      d < bestRamDist ||
      (d === bestRamDist &&
        !!bestRam &&
        (ctx.ordenRamal.get(rr) ?? 0) < (ctx.ordenRamal.get(bestRam) ?? 0))
    ) {
      bestRamDist = d;
      bestRam = rr;
    }
  }
  if (bestRam && bestRamDist <= 0.5) {
    const code = bestRam.label || bestRam.id;
    return { code, isAcc: false, ref: bestRam };
  }

  return null;
}
