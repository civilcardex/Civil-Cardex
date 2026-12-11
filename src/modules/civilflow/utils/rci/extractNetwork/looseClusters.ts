/**
 * Nudos de las secciones SUELTAS (M-02, revisión 2026-12-11): agrupa las intersecciones
 * detectadas en clústeres por punto y decide la clave de cada nudo con nombre propio:
 * hereda la del tronco si es el MISMO punto físico; reutiliza la del extremo remoto solo
 * con coincidencia geométrica (R-04); si el nombre ya identifica otra clave en OTRO punto,
 * usa una clave automática. Sin nombre propio, la intersección no llega a nudo.
 * Ej: dos «B» separados → el suelto recibe clave automática, no la B del tronco.
 */
import type { Punto } from './types.ts';

export interface HitCluster {
  punto: Punto;
  nombre: string;
  clave?: string;
}

/**
 * Agrupa los hits de intersección en clústeres por punto físico.
 * @param hits - Intersecciones (punto + nombre propio en la punta que apoya, si lo hay).
 * @param tol - Tolerancia de agrupación (misma tolerancia de contacto del grupo).
 * @returns Clústeres con el primer nombre propio encontrado.
 */
export function clusterizarHits(
  hits: ReadonlyArray<{ punto: Punto; nombre: string }>,
  tol: number,
): HitCluster[] {
  const clusters: HitCluster[] = [];
  for (const h of hits) {
    let c = clusters.find((cl) => Math.hypot(cl.punto.x - h.punto.x, cl.punto.y - h.punto.y) < tol);
    if (!c) {
      c = { punto: h.punto, nombre: '' };
      clusters.push(c);
    }
    if (!c.nombre && h.nombre) c.nombre = h.nombre;
  }
  return clusters;
}

/**
 * Decide la clave de cada clúster con nombre propio y registra los nudos nuevos.
 * @param args - Clústeres, puntos del tronco, claves ya usadas y generador automático.
 * @returns Pares `[clave, nombre]` para el registro de nudos sueltos.
 */
export function asignarClavesSueltas(args: {
  clusters: HitCluster[];
  puntosTronco: ReadonlyArray<{ punto: Punto; clave: string }>;
  clavePorNombre: ReadonlyMap<string, { clave: string; punto: Punto }>;
  nudos: ReadonlyArray<{ letra: string; nombre?: string; pos: number }>;
  puntoTroncoEn: (pos: number) => Punto | null;
  clavesDeRed: ReadonlySet<string>;
  clavesUsadas: Set<string>;
  tolCluster: number;
  nextAutoClave: () => string;
  /**
   * Contactos YA aceptados por la caminata de conectores sobre ramales sueltos (H-03):
   * un clúster en el mismo punto físico reutiliza ESA clave (la del conector), aunque el
   * nombre también figure en `clavesDeRed`; solo con coincidencia geométrica (< tolCluster).
   */
  registrosContacto?: ReadonlyArray<{ nombre: string; clave: string; punto: Punto }>;
}): Array<[string, string]> {
  const {
    clusters,
    puntosTronco,
    clavePorNombre,
    nudos,
    puntoTroncoEn,
    clavesDeRed,
    clavesUsadas,
    tolCluster,
    nextAutoClave,
    registrosContacto,
  } = args;
  const registrados: Array<[string, string]> = [];
  for (const c of clusters) {
    if (!c.nombre) continue;
    /* Un clúster que cae en el MISMO punto del tronco es el mismo nodo (hereda su clave). */
    const enTronco = puntosTronco.find(
      (pt) => Math.hypot(pt.punto.x - c.punto.x, pt.punto.y - c.punto.y) < tolCluster,
    );
    if (enTronco) {
      c.clave = enTronco.clave;
      continue;
    }
    /* Un contacto de conector ya aceptado en este MISMO punto manda: el clúster es ese
     * nodo y hereda su clave (H-03), sin pasar por la regla de colisión de abajo. */
    const porContacto = registrosContacto?.find(
      (r) =>
        r.nombre === c.nombre &&
        Math.hypot(r.punto.x - c.punto.x, r.punto.y - c.punto.y) < tolCluster,
    );
    if (porContacto) {
      c.clave = porContacto.clave;
      clavesUsadas.add(porContacto.clave);
      registrados.push([porContacto.clave, c.nombre]);
      continue;
    }
    /* La clave del tronco se reutiliza SOLO con coincidencia geométrica (R-04). */
    const previa = clavePorNombre.get(c.nombre);
    if (previa && Math.hypot(previa.punto.x - c.punto.x, previa.punto.y - c.punto.y) < tolCluster) {
      c.clave = previa.clave;
      clavesUsadas.add(previa.clave);
      registrados.push([previa.clave, c.nombre]);
      continue;
    }
    /* Un nombre que ya identifica un nudo en OTRO punto no puede repetirse como clave. */
    const nombreOcupadoLejos = nudos.some((n) => {
      if (n.nombre !== c.nombre) return false;
      const pt = puntoTroncoEn(n.pos);
      return !!pt && Math.hypot(pt.x - c.punto.x, pt.y - c.punto.y) >= tolCluster;
    });
    const remotoLejano = (() => {
      const reg = clavePorNombre.get(c.nombre);
      return !!reg && Math.hypot(reg.punto.x - c.punto.x, reg.punto.y - c.punto.y) >= tolCluster;
    })();
    c.clave =
      clavesUsadas.has(c.nombre) || nombreOcupadoLejos || clavesDeRed.has(c.nombre) || remotoLejano
        ? nextAutoClave()
        : c.nombre;
    clavesUsadas.add(c.clave);
    registrados.push([c.clave, c.nombre]);
  }
  return registrados;
}

/** Clave del clúster cuyo punto coincide con `punto` (null si no hay). */
export function letraDeCluster(
  clusters: ReadonlyArray<HitCluster>,
  tol: number,
): (punto: Punto) => string | null {
  return (punto: Punto): string | null => {
    const c = clusters.find((cl) => Math.hypot(cl.punto.x - punto.x, cl.punto.y - punto.y) < tol);
    return c?.clave ?? null;
  };
}
