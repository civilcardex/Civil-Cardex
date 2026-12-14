/** Tees por INTERSECCIÓN entre ramales (ped. usuario 2026-12-13): donde un ramal toca o cruza
 *  el cuerpo de otro hay físicamente una tee, aunque el flujo no «gire» contra el tronco ni el
 *  dibujo traiga la tee puesta. Esta pasada garantiza EXACTAMENTE una tee por intersección,
 *  asignada al ramal entrante (en un cruce, al de menor orden), sin duplicar las que la pasada
 *  principal ya contó (giro en el nudo o tee dibujada en la entrega: llegan en `cubiertos`).
 *  Ej: ramal horizontal que apoya su punta en mitad de un montante vertical → su fila suma 1 tee
 *  en Accesorios del brazo, una sola vez aunque la intersección se vea desde los dos trazos.
 *
 *  Revisión 2026-12-13 (ped. usuario: «siguen sin contarse»): la pasada corre sobre TODOS los
 *  trazos del piso (tronco, conectores y sueltos incluidos), no solo los ramales conectados —
 *  las intersecciones reales suelen ser ramal contra pieza de tronco/conector sin rociadores.
 *  Si el entrante no tiene fila de ramal, la tee se anota en la fila del ANFITRIÓN. */
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import { num } from '../../../lib/rci/hydraulics.ts';
import { TOL_PUNTO, masCercanoEnPolilinea, tolContactoDe } from './puras.ts';
import type { Punto, TrazoDib } from './types.ts';

/** Banda de igualdad de un punto físico: dos detecciones a menos de esto son la MISMA intersección. */
const tolClusterDe = (a: TrazoDib, b: TrazoDib): number =>
  Math.max(2 * TOL_PUNTO, Math.min(tolContactoDe(a), tolContactoDe(b)));

/** Suma 1 tee a la fila de entrega del trazo (en un anfitrión partido, su última sección es la
 *  que entrega en la intersección; en un ramal entero hay una sola fila). */
function sumarTee(filasPorTrazoId: Map<string, TuberiaRow[]>, t: TrazoDib): boolean {
  const filas = filasPorTrazoId.get(t.id);
  if (!filas || filas.length === 0) return false;
  const fila = filas[filas.length - 1];
  fila.tee = (num(fila.tee) ?? 0) + 1;
  return true;
}

/**
 * Cuenta las intersecciones entre ramales que aún no tienen tee.
 * @param a - Trazos de ramal conectados (con fila), filas por id de trazo y puntos ya cubiertos.
 * Ej: T horizontal→vertical sin tee dibujada ni giro: la fila del horizontal queda con tee=1.
 */
export function aplicarTeesDeInterseccion(a: {
  trazos: readonly TrazoDib[];
  filasPorTrazoId: Map<string, TuberiaRow[]>;
  cubiertos: readonly Punto[];
}): void {
  const cubiertos: Punto[] = [...a.cubiertos];
  const cercaDeCubierto = (p: Punto, tol: number): boolean =>
    cubiertos.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= tol);
  /* Salientes en un punto: cada extremo de trazo que llega suma 1; cada vértice interior que
   * coincide suma 2 (el trazo pasa de largo). Con ≥3 salientes hay una derivación (tee);
   * con 2 es una esquina unida de dos ramales, no una tee. */
  const salientesEn = (p: Punto, tol: number): number => {
    let n = 0;
    for (const t of a.trazos) {
      const pts = t.el.pts || [];
      for (const e of [t.a, t.b]) if (Math.hypot(p.x - e.x, p.y - e.y) <= tol) n++;
      for (let v = 1; v < pts.length - 1; v++)
        if (Math.hypot(p.x - pts[v][0], p.y - pts[v][1]) <= tol) n += 2;
    }
    return n;
  };

  for (let i = 0; i < a.trazos.length; i++) {
    for (let j = i + 1; j < a.trazos.length; j++) {
      const tA = a.trazos[i];
      const tB = a.trazos[j];
      const ptsA = tA.el.pts || [];
      const ptsB = tB.el.pts || [];
      if (ptsA.length < 2 || ptsB.length < 2) continue;
      const tol = tolClusterDe(tA, tB);
      /* Punta sobre el cuerpo (T): el extremo de un ramal apoyado/cruzado sobre un segmento
       * INTERIOR del otro. En punta↔punta (frac 0/1 del anfitrión) es una esquina unida, no
       * una tee: ahí mandan el codo dibujado y la auto por giro de la pasada principal. */
      for (const [entrante, host] of [
        [tA, tB],
        [tB, tA],
      ] as const) {
        const ptsHost = host.el.pts || [];
        for (const p of [entrante.a, entrante.b]) {
          if (cercaDeCubierto(p, tol)) continue;
          const mc = masCercanoEnPolilinea(p, ptsHost);
          if (mc.dist > tolContactoDe(entrante)) continue;
          /* En el extremo del anfitrión solo cuenta si en el punto concurren ≥3 salientes
           * (unión de tres puntas); con 2 es esquina unida, ya cubierta por codo/giro. */
          const enExtremoHost = mc.frac <= 0.001 || mc.frac >= 0.999;
          if (enExtremoHost && salientesEn(p, tol) < 3) continue;
          /* Sin fila en el entrante (es pieza de tronco/conector), la tee va al anfitrión. */
          if (sumarTee(a.filasPorTrazoId, entrante) || sumarTee(a.filasPorTrazoId, host))
            cubiertos.push(p);
        }
      }
      /* Cruces interiores SIN punta apoyada NO cuentan (ped. usuario 2026-12-13, «el conteo
       * debe ser según el dibujo»): un trazo que solo cruza el cuerpo de otro en planta no es
       * una unión — la unión dibujada es la T con punta apoyada (arriba) o el glifo puesto. */
    }
  }
}
