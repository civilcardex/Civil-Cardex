/** Caminata de CONECTORES trazados a mano: resuelve la letra de contacto de cada extremo de un
 *  trazo sin rociadores y lo exporta como tramo entre nudos, a punto fijo en orden del dibujo.
 *  Ej: vertical A→B entre derivación y ramal suelto → conector { de: derivación, a: 'B' }. */
import type { Punto, TrazoDib, TramoTronco } from './types.ts';
import type { NudoExtraido } from './nodes.ts';
import { puntoEnTronco } from './trunk.ts';
import {
  GAP_NUDO,
  TOL_BAJANTE,
  TOL_PUNTO,
  esDerivFinal,
  masCercanoEnPolilinea,
  tolContactoDe,
} from './puras.ts';

export interface ConectorResuelto {
  t: TrazoDib;
  de: string;
  a: string;
}

export interface ArgsCaminataConectores {
  trazos: readonly TrazoDib[];
  troncoPos: readonly TramoTronco[];
  posMont: Punto;
  totalTronco: number;
  conDe: ReadonlyMap<number, string>;
  conexiones: ReadonlyMap<number, { pos: number; punto: Punto }>;
  /** m/px del doc (tolerancia de paralelos sobre ramales conectados). */
  mPorPx: number;
  letraDeriv: string;
  /** Registro vivo de nudos: los contactos nuevos empujan ahí su nudo (efecto buscado). */
  nudos: NudoExtraido[];
  /** Registro vivo posición→letra: el nudo nuevo se registra ahí (efecto buscado). */
  letrasDePos: Map<string, string>;
  /** Claves ya usadas (mutable: la caminata reserva ahí los contactos que acepta). */
  clavesUsadas: Set<string>;
  /** Registra un contacto aceptado para reutilizar ESA clave en el mismo punto físico: sin
   *  registro, la pasada de sueltos asignaba otra clave y el grafo quedaba desconectado. Ej: la
   *  pasada de sueltos hereda la clave ya registrada en ese punto. */
  registrarContacto?: (nombre: string, clave: string, punto: Punto) => void;
  nextAutoClave: () => string;
  nombreEnPunto: (p: Punto) => string;
  claveSplitEn: (p: Punto) => string | null;
  enTronco: ReadonlySet<number>;
}

/**
 * Resuelve los conectores del piso a punto fijo, en el orden del dibujo.
 * @param args - Trazos, tronco, registros vivos de nudos/claves y resolvedores de nombre.
 * @returns Conectores resueltos (de/a ya con letra) y el conjunto de sus órdenes.
 */
export function caminarConectores(args: ArgsCaminataConectores): {
  conectores: ConectorResuelto[];
  enConector: Set<number>;
} {
  const {
    trazos,
    troncoPos,
    posMont,
    totalTronco,
    conDe,
    conexiones,
    mPorPx,
    letraDeriv,
    nudos,
    letrasDePos,
    clavesUsadas,
    registrarContacto,
    nextAutoClave,
    nombreEnPunto,
    claveSplitEn,
    enTronco,
  } = args;
  const conectores: ConectorResuelto[] = [];
  const enConector = new Set<number>();
  /* Contactos ya aceptados sobre ramales sueltos (H-03): dos conectores homónimos en el
   * MISMO punto comparten clave; en puntos lejanos el segundo recibe clave automática. */
  const contactosPrevios: { nombre: string; clave: string; punto: Punto }[] = [];
  const letraDeContacto = (p: Punto, t: TrazoDib): string | null => {
    const tolC = tolContactoDe(t);
    if (Math.hypot(p.x - posMont.x, p.y - posMont.y) < Math.max(TOL_BAJANTE, tolC))
      return letraDeriv;
    /* Punto definido sobre un anfitrión conectado (tee con nombre propio): esa clave manda
     * sobre el contacto difuso con el ramal anfitrión de abajo. */
    const splitKey = claveSplitEn(p);
    if (splitKey) return splitKey;
    /* Tronco: el trazo con contacto MÁS CERCANO gana (los extremos compartidos del tronco
     * podrían matchear dos piezas). Tolerancia de contacto en metros (0,10 m del trazo):
     * un extremo que termina junto al tronco a pocos px cuenta como contacto. */
    let mejorTronco: { pos: number; d: number } | null = null;
    for (const x of troncoPos) {
      const mc = masCercanoEnPolilinea(p, x.t.el.pts || []);
      if (mc.dist < Math.max(TOL_BAJANTE, tolC) && (!mejorTronco || mc.dist < mejorTronco.d))
        mejorTronco = { pos: x.o + (x.remotoEsA ? mc.frac : 1 - mc.frac) * x.t.L, d: mc.dist };
    }
    if (mejorTronco) {
      const pos = mejorTronco.pos;
      const cerca = nudos.find((n) => Math.abs(n.pos - pos) < GAP_NUDO);
      if (cerca) {
        if (!cerca.nombre) {
          const nu = nombreEnPunto(p);
          if (nu) {
            cerca.nombre = nu;
            cerca.def = true;
          }
        }
        return cerca.letra;
      }
      if (totalTronco - pos < GAP_NUDO) return letraDeriv;
      const nombreU = nombreEnPunto(p);
      const nueva = {
        pos,
        letra: nextAutoClave(),
        ramales: [] as number[],
        def: !!nombreU,
        nombre: nombreU || undefined,
      };
      nudos.push(nueva);
      letrasDePos.set(pos.toFixed(4), nueva.letra);
      return nueva.letra;
    }
    /* Nombre propio en el punto EXACTO (ped. usuario, plano PHARMASAN): si una punta digitada
     * dibuja el nombre ahí, ese nudo manda sobre la proximidad difusa al ramal conectado de
     * turno — sin esto el extremo B de un conector resolvía a la letra del ramal vecino (su
     * `con` heredado por difusa) y el tramo quedaba enganchado al nudo equivocado. Si el nudo
     * ya existe con ese nombre, se reutiliza su clave; si no, se crea y se registra para que la
     * pasada de sueltos lo reutilice en este punto físico. */
    const nombrePunto = nombreEnPunto(p);
    if (nombrePunto) {
      /* Mismo punto físico ya registrado: se reutiliza su clave (homónimos lejanos no). */
      const previoPunto = contactosPrevios.find(
        (c) =>
          c.nombre === nombrePunto &&
          Math.hypot(c.punto.x - p.x, c.punto.y - p.y) < Math.max(TOL_PUNTO, tolC),
      );
      if (previoPunto) return previoPunto.clave;
      const existente = nudos.find((n) => n.def === true && n.nombre === nombrePunto);
      if (existente) {
        const ptEx = existente.pos >= 0 ? puntoEnTronco(troncoPos, existente.pos) : null;
        if (ptEx && Math.hypot(ptEx.x - p.x, ptEx.y - p.y) < Math.max(TOL_PUNTO, tolC))
          return existente.letra;
      }
      const tocaExacto = trazos.some(
        (t2) =>
          t2 !== t && masCercanoEnPolilinea(p, t2.el.pts || []).dist < Math.max(TOL_PUNTO, tolC),
      );
      /* Solo se acuña clave nueva en una concurrencia real (≥2 puntas ajenas EXACTAS en el
       * punto, como PHARMASAN B: RRCI3+RRCI6+RRCI7): una sola punta apoyada (suelto R-04)
       * no la reserva — su nombre lo acuñará quien corresponda (tronco) o quedará automático. */
      const puntasAjenas = trazos.filter((t2) =>
        [t2.a, t2.b].some((e) => Math.hypot(p.x - e.x, p.y - e.y) < Math.max(TOL_PUNTO, tolC)),
      ).length;
      if (tocaExacto && puntasAjenas >= 2) {
        const previo = contactosPrevios.find(
          (c) =>
            c.nombre === nombrePunto &&
            Math.hypot(c.punto.x - p.x, c.punto.y - p.y) < Math.max(TOL_PUNTO, tolC),
        );
        if (previo) return previo.clave;
        const clave = clavesUsadas.has(nombrePunto) ? nextAutoClave() : nombrePunto;
        clavesUsadas.add(clave);
        const puntoContacto = { x: p.x, y: p.y };
        contactosPrevios.push({ nombre: nombrePunto, clave, punto: puntoContacto });
        registrarContacto?.(nombrePunto, clave, puntoContacto);
        /* El nudo definido entra al registro de la red (ped. usuario: la concurrencia C no
         * aparecía como opción propia y su clave se confundía con la raíz automática). */
        if (!nudos.some((n) => n.letra === clave))
          nudos.push({ pos: -1, letra: clave, ramales: [], def: true, nombre: nombrePunto });
        return clave;
      }
    }
    /* Ramal conectado: contacto/proximidad — se elige el MÁS CERCANO de todos (la tolerancia
     * por longitud de un ramal paralelo puede abarcar a su vecino: sin "primero que matchea"
     * el extremo del conector resolvería al ramal equivocado). */
    let mejorRamal: { letra: string; d: number } | null = null;
    for (const t2 of trazos) {
      if (t2.roci === 0 || !conexiones.has(t2.orden)) continue;
      const mc = masCercanoEnPolilinea(p, t2.el.pts || []);
      const d = Math.max(TOL_PUNTO, (t2.L || 0) / mPorPx);
      if (mc.dist < d && (!mejorRamal || mc.dist < mejorRamal.d))
        mejorRamal = { letra: conDe.get(t2.orden) || '', d: mc.dist };
    }
    if (mejorRamal) return mejorRamal.letra || null;
    /* Contacto sobre un ramal aún SIN clave (suelto): si el punto trae nombre propio del
     * usuario, el contacto ES ese nodo y su clave queda reservada+registrada aquí mismo
     * (H-03) para que la pasada de sueltos la reutilice solo en este punto físico. Sin
     * esto la vertical A→B entre la derivación y un ramal suelto no resolvía su contacto
     * B y salía como ramal con=B sin tramo B→A («el nudo B no tiene salida»). */
    const nombreContacto = nombreEnPunto(p);
    if (nombreContacto) {
      const tocaRamal = trazos.some(
        (t2) =>
          t2.roci > 0 &&
          masCercanoEnPolilinea(p, t2.el.pts || []).dist <
            Math.max(TOL_PUNTO, (t2.L || 0) / mPorPx),
      );
      if (tocaRamal) {
        const tolMismo = Math.max(TOL_PUNTO, tolC);
        const mismoPunto = contactosPrevios.find(
          (c) =>
            c.nombre === nombreContacto && Math.hypot(c.punto.x - p.x, c.punto.y - p.y) < tolMismo,
        );
        if (mismoPunto) return mismoPunto.clave;
        /* H-03: la clave elegida se reserva en `clavesUsadas` y se registra con su punto.
         * Si el nombre ya identifica otra clave en OTRO punto, el contacto recibe clave
         * automática (nunca el mismo nombre a dos nudos lejanos). */
        const clave = clavesUsadas.has(nombreContacto) ? nextAutoClave() : nombreContacto;
        clavesUsadas.add(clave);
        const puntoContacto = { x: p.x, y: p.y };
        contactosPrevios.push({ nombre: nombreContacto, clave, punto: puntoContacto });
        registrarContacto?.(nombreContacto, clave, puntoContacto);
        if (!nudos.some((n) => n.letra === clave))
          nudos.push({ pos: -1, letra: clave, ramales: [], def: true, nombre: nombreContacto });
        return clave;
      }
    }
    for (const c of conectores) {
      if (Math.hypot(p.x - c.t.a.x, p.y - c.t.a.y) < tolC) return c.de;
      if (Math.hypot(p.x - c.t.b.x, p.y - c.t.b.y) < tolC) return c.a;
    }
    return null;
  };
  let progreso = true;
  /* Clave de un nudo NUEVO creado por un conector: la siguiente automática libre tras la
   * derivación (nextAutoClave salta las de los nodos definidos del usuario). */
  while (progreso) {
    progreso = false;
    for (const t of trazos) {
      // El ramal final de derivación sale como fila R: nunca como conector (fila T).
      if (t.roci > 0 || enTronco.has(t.orden) || enConector.has(t.orden) || esDerivFinal(t.el))
        continue;
      const de = letraDeContacto(t.a, t);
      if (!de) continue;
      const a = letraDeContacto(t.b, t);
      if (!a || a === de) continue;
      enConector.add(t.orden);
      conectores.push({ t, de, a });
      progreso = true;
    }
  }
  return { conectores, enConector };
}
