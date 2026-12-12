/** Contactos de split de la extracción RCI (Red Contra Incendio): recopila, en orden del dibujo,
 *  las puntas con nombre propio que apoyan sobre un trazo ya conectado (solo observa: no genera
 *  claves ni muta). Ej: la punta «B» sobre otro trazo → contacto con frac 0,5 en el anfitrión. */
import { TOL_PUNTO, masCercanoEnPolilinea, tolContactoDe } from './puras.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';
import type { Punto, TrazoDib } from './types.ts';

/** Una punta con nombre propio apoyada sobre el cuerpo de un trazo ya conectado. */
export interface SplitHit {
  /** Trazo de la punta que llega (trae el nombre propio). */
  tip: TrazoDib;
  /** true si la punta que apoya es el inicio (pts[0]); false si es el fin. */
  esIni: boolean;
  /** Punto de la punta en px de plano (copia del extremo del trazo). */
  punto: Punto;
  /** Trazo anfitrión ya conectado sobre el que apoya la punta. */
  host: TrazoDib;
  /** Fracción de arco (0..1 desde pts[0]) del anfitrión donde apoya la punta. */
  frac: number;
  /** Nombre propio digitado en la punta que llega (ya en mayúsculas). */
  nombre: string;
}

/**
 * Recopila los contactos de split en el mismo orden en que se recorren: trazos en
 * orden de dibujo, primero la punta de inicio y luego la de fin, anfitriones en el
 * mismo orden de dibujo.
 * @param trazos - Trazos RCI del piso, en orden de dibujo.
 * @param conexiones - Conexiones ya resueltas por orden de trazo (solo se consultan:
 *   un anfitrión válido debe estar conectado y su punto de conexión descarta el apoyo
 *   justo en ese extremo, que ya es su nudo).
 * @param nombrePropioDe - Nombre digitado por el usuario en un extremo ('' si no hay).
 * @returns Contactos punta→anfitrión, en orden de recorrido, sin claves asignadas.
 */
export function recopilarContactosSplit(args: {
  trazos: readonly TrazoDib[];
  conexiones: ReadonlyMap<number, { punto: Punto }>;
  nombrePropioDe: (el: RawElement, esIni: boolean) => string;
}): SplitHit[] {
  const { trazos, conexiones, nombrePropioDe } = args;
  const splitCrudos: SplitHit[] = [];
  for (const tip of trazos) {
    for (const [puntoTip, esIni] of [
      [tip.a, true],
      [tip.b, false],
    ] as const) {
      const nombre = nombrePropioDe(tip.el, esIni);
      if (!nombre) continue;
      for (const host of trazos) {
        if (host === tip || host.roci === 0 || !conexiones.has(host.orden)) continue;
        const mc = masCercanoEnPolilinea(puntoTip, host.el.pts || []);
        const tolHit = Math.max(TOL_PUNTO, tolContactoDe(tip), tolContactoDe(host));
        if (mc.dist >= tolHit) continue;
        /* El extremo de CONEXIÓN del anfitrión ya es su nudo (clúster del tronco): ahí no
         * hay nada que partir. El otro extremo (remoto) SÍ: la unión extremo↔extremo con
         * nombre propio (el editor parte el anfitrión en la tee y quedan dos trazos en B)
         * también define nudo. */
        const connHost = conexiones.get(host.orden)!;
        const hostConnEsB =
          Math.hypot(connHost.punto.x - host.b.x, connHost.punto.y - host.b.y) <=
          Math.hypot(connHost.punto.x - host.a.x, connHost.punto.y - host.a.y);
        if (mc.frac < 1e-3 && !hostConnEsB) continue;
        if (mc.frac > 1 - 1e-3 && hostConnEsB) continue;
        splitCrudos.push({
          tip,
          esIni,
          punto: { x: puntoTip.x, y: puntoTip.y },
          host,
          frac: mc.frac,
          nombre,
        });
      }
    }
  }
  return splitCrudos;
}
