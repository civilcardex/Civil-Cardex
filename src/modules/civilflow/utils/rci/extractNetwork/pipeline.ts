// El pipeline de extracción de UNA red RCI por piso: elige el montante de derivación, camina
// el tronco remoto→derivación, conecta ramales por proximidad (pasadas a punto fijo), reparte
// nudos con letras, conectores a mano y piezas de tronco, y arma las filas R/T del estado.
// Ej: extraerRedDePiso(piso, 5.3, avisos) con la planta del ejemplo → raiz 'C', bajada 2.80.
import { num } from '../../../lib/rci/hydraulics.ts';
import { ACC_ABBR } from '../../accessoryAbbreviations.ts';
import { factorMPorPx } from '../../../lib/PlanoEngine/planoCoords.ts';
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { BajanteRaw, DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { esEtiquetaRociador, numeroRociador } from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import {
  TOL_PUNTO,
  TOL_BAJANTE,
  UMBRAL_GIRO,
  GAP_NUDO,
  RE_TEE,
  RE_CODO90,
  RE_CODO45,
  RE_ROCIADOR,
  contarRociadores,
  contarRociadoresTotal,
  leerAltDeriv,
  leerMaterial,
  leerDn,
  extremos,
  masCercanoEnPolilinea,
  totalPxDe,
  lonSeg,
  anguloEntre,
  accesoriosDe,
  contarAcc,
  teesEnVertice,
  codoEnVertice,
  letraNudo,
  troncoQueAloja,
  idxDePos,
  dirSalidaTronco,
  mejorConexion,
  tolContactoDe,
  esDerivFinal,
  arranqueTroncoSinDeriv,
  ALT_DERIV_DEF,
} from './puras.ts';
import type { AvisoRci, Punto, TrazoDib, TramoTronco, PiezaTronco, RedDePiso } from './types.ts';

/** El montante de derivación de la red: el que recibe al trazo MÁS CERCANO (por código ini/fin
 *  la distancia es 0 — manda el libro del dibujo). Devuelve el montante, su posición y el
 *  EXTREMO del trazo que hace contacto. */
function derivacionDe(
  trazos: readonly TrazoDib[],
  montantesDib: readonly BajanteRaw[],
): { montDer: BajanteRaw; posMont: Punto; pDer: Punto } | null {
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
    if (mejor) return { montDer: m, posMont: mp, pDer: mejor.esA ? mejor.t.a : mejor.t.b };
  }
  return null;
}

/** Arma la red RCI de un piso desde sus trazos: camina el tronco desde el montante, reparte
 *  nudos (letras), ramales (R1…) y tramos (T1…) en el orden del dibujo (remoto primero). */
export function extraerRedDePiso(
  piso: { planId: string; label: string; doc: DrawingData | null },
  techo: number,
  avisos: AvisoRci[],
): RedDePiso {
  const vacio: RedDePiso = {
    red: null,
    idMont: '',
    nombreMont: '',
    matMont: '',
    dnMont: '',
    altDeriv: null,
  };
  const doc = piso.doc;
  if (!doc) return vacio;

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
  if (trazos.length === 0) return vacio;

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

  /* Etiquetas de trazos para los avisos (ped. usuario 2026-11-18: «qué tramo o montante»):
   * lista la etiqueta del dibujo (RRCI5) — cap 6 + «y N más» para no llenar la pantalla. */
  const etiquetasDe = (ts: TrazoDib[]): string => {
    const lbls = ts.map((t) => t.el.id);
    const visibles = lbls.slice(0, 6).join(', ');
    return lbls.length > 6 ? `${visibles} y ${lbls.length - 6} más` : visibles;
  };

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

  /* Tronco: cadena de trazos SIN rociadores desde la derivación hacia lo remoto. Si se
     ramifica, se toma la continuación más larga y se avisa (simplificación Fase 1). */
  const enTronco = new Set<number>();
  const tronco: { t: TrazoDib; bajaEsA: boolean }[] = []; // orden derivación → remoto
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

  /* Apeaduras de ramales: cada ramal se conecta donde su punta más cercana toca el tronco o el
     montante; si toca otro ramal ya conectado (cadena), hereda su nudo. Pasadas hasta punto
     fijo: los eslabones lejanos entran cuando su vecino ya está conectado. */
  const conexiones = new Map<number, { pos: number; punto: Punto }>();
  /* m/px del doc (tolerancia de paralelos copia pura: su separación en px sale de aquí). */
  const mPorPx = factorMPorPx(num((doc as { scaleM?: unknown }).scaleM) || 0.5);
  let quedan = true;
  while (quedan) {
    quedan = false;
    for (const t of trazos) {
      if (t.roci === 0 || conexiones.has(t.orden)) continue;
      const mejor = mejorConexion(t, troncoPos, posMont, totalTronco, trazos, conexiones, mPorPx);
      if (mejor) {
        conexiones.set(t.orden, mejor);
        quedan = true;
      }
    }
  }
  /* El aviso de ramales que no tocan la red se genera AL FINAL del pipeline (antes de
   * retornar): las pasadas de tees definidas sobre trazos conectados (split) y de
   * intersecciones entre sueltos conectan ramales DESPUÉS de este punto — avisar aquí
   * marcaba como «no toca la red» a un ramal que sí quedó conectado en su nudo definido
   * (p. ej. RRCI7 llega a B sobre RRCI8 ya conectado; orig. usuario). */

  /* Punto del TRONCO en una posición de arco (m desde lo remoto): para nombrar clústeres
   * desde el tronco mismo — la punta de un ramal en difusa puede traer su nombre propio
   * en el ANFITRIÓN (p. ej. fin='B' a mitad de RRCI8) y eso nombra la intersección con el
   * anfitrión, no el clúster del tronco (duplicaba la fila B en la tabla). */
  const puntoTroncoEn = (pos: number): Punto | null => {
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
  };

  /* Nudos: clústeres de conexiones por posición (m a lo largo del tronco). Los que caen sobre
     la derivación (± GAP_NUDO) SON la derivación: su letra es la última. */
  /* Nombre PROPIO de un extremo, definido por el usuario en el dibujo: su ini/fin digitado
   * (en mayúsculas). Vacío si no digitó nada — y también si el texto es un código AUTOMÁTICO
   * del motor, no un nombre puesto por él: la abreviatura de un accesorio (C90C…), el nombre
   * o id de otro ramal (RRCI9…) o el código de un montante (MRCI1…), que la detección de
   * conexiones estampa en ini/fin sola (mismo criterio que pintaTextosExtremosRci). El ROC-N
   * del rociador tampoco cuenta: es consecutivo automático. Ej: fin='TEE-2' → 'TEE-2';
   * fin='C90C' → ''; sin fin → ''. */
  const abrevsAcc = new Set(Object.values(ACC_ABBR).map((a) => a.toUpperCase()));
  const idsTrazos = new Set(trazos.map((t) => String(t.el.label || t.el.id || '').toUpperCase()));
  const codigosMont = new Set(montantesDib.map((m) => String(m.code || '').toUpperCase()));
  const nombrePropioDe = (el: RawElement, esIni: boolean): string => {
    const digitado = String((esIni ? el.ini : el.fin) || '').trim();
    if (!digitado || esEtiquetaRociador(digitado)) return '';
    const upper = digitado.toUpperCase();
    return abrevsAcc.has(upper) || idsTrazos.has(upper) || codigosMont.has(upper) ? '' : upper;
  };
  /** Nombre propio definido en un PUNTO del dibujo: el ini/fin real de cualquier extremo de
   *  trazo que cae ahí (tol. de contacto del propio trazo). Es lo que marca un nudo como
   *  DEFINIDO por el usuario (def) frente a las claves automáticas internas. */
  const nombreEnPunto = (punto: Punto): string => {
    for (const t of trazos) {
      const tol = Math.max(TOL_PUNTO, tolContactoDe(t));
      if (Math.hypot(t.a.x - punto.x, t.a.y - punto.y) < tol) {
        const n = nombrePropioDe(t.el, true);
        if (n) return n;
      }
      if (Math.hypot(t.b.x - punto.x, t.b.y - punto.y) < tol) {
        const n = nombrePropioDe(t.el, false);
        if (n) return n;
      }
    }
    return '';
  };

  const porPos = [...conexiones.entries()]
    .map(([orden, c]) => ({ orden, pos: c.pos, punto: c.punto }))
    .sort((x, y) => x.pos - y.pos || x.orden - y.orden);
  const nudos: {
    pos: number;
    letra: string;
    ramales: number[];
    def?: boolean;
    nombre?: string;
  }[] = [];
  const ramalesDeriv: number[] = [];
  for (const c of porPos) {
    if (totalTronco - c.pos < GAP_NUDO) {
      ramalesDeriv.push(c.orden);
      continue;
    }
    const ultimo = nudos[nudos.length - 1];
    if (ultimo && c.pos - ultimo.pos < GAP_NUDO) {
      ultimo.ramales.push(c.orden);
      if (!ultimo.nombre) {
        const ptT = puntoTroncoEn(ultimo.pos);
        const nu = ptT ? nombreEnPunto(ptT) : '';
        if (nu) {
          ultimo.nombre = nu;
          ultimo.def = true;
        }
      }
    } else {
      const ptT = puntoTroncoEn(c.pos);
      const nombreU = ptT ? nombreEnPunto(ptT) : '';
      nudos.push({
        pos: c.pos,
        letra: letraNudo(nudos.length),
        ramales: [c.orden],
        def: !!nombreU,
        nombre: nombreU || undefined,
      });
    }
  }
  const letraDeriv = letraNudo(nudos.length);
  const nombreDerivU = deriv ? nombreEnPunto(posMont) : '';
  const conDe = new Map<number, string>();
  for (const n of nudos) for (const r of n.ramales) conDe.set(r, n.letra);
  for (const r of ramalesDeriv) conDe.set(r, letraDeriv);
  const letrasDePos = new Map<string, string>();
  for (const n of nudos) letrasDePos.set(n.pos.toFixed(4), n.letra);
  letrasDePos.set(totalTronco.toFixed(4), letraDeriv);

  /* Claves automáticas nuevas (nudos de conector y nudos definidos sobre trazos ya
   * conectados): nunca chocan con las existentes ni con un NOMBRE del usuario (un nudo
   * definido 'B' no puede compartir clave con la derivación automática 'B'). */
  const clavesUsadas = new Set<string>([...nudos.map((n) => n.letra), letraDeriv]);
  const nombresUsuario = new Set<string>();
  for (const t of trazos) {
    const na = nombrePropioDe(t.el, true);
    if (na) nombresUsuario.add(na);
    const nb = nombrePropioDe(t.el, false);
    if (nb) nombresUsuario.add(nb);
  }
  let sigAuto = nudos.length + 1;
  const nextAutoClave = (): string => {
    let k = letraNudo(sigAuto);
    while (clavesUsadas.has(k) || nombresUsuario.has(k)) {
      sigAuto++;
      k = letraNudo(sigAuto);
    }
    sigAuto++;
    clavesUsadas.add(k);
    return k;
  };

  /* TEES DEFINIDAS sobre trazos YA CONECTADOS (orig. usuario: «RRCI7 llega a B»): cuando la
   * punta de un trazo trae nombre propio (ini/fin real) y apoya sobre el CUERPO de un ramal
   * conectado a la red, ese punto es un nudo definido AUNQUE el anfitrión no sea suelto: el
   * anfitrión se parte ahí (abajo, en sus filas) y la punta pasa a conectar en esa clave.
   * Sin esto B no existía como nudo alimentable y el solver avisaba «ningún ramal llega». */
  type SplitHit = {
    tip: TrazoDib;
    esIni: boolean;
    punto: Punto;
    host: TrazoDib;
    frac: number;
    nombre: string;
  };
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
  const tolClusterSvg = Math.max(TOL_PUNTO, ...trazos.map((t) => tolContactoDe(t)));
  const splitPorOrden = new Map<number, { frac: number; key: string; nombre: string }[]>();
  const splitPuntos: { punto: Punto; key: string; nombre: string; host: TrazoDib }[] = [];
  const splitOrigCon = new Map<number, string>();
  {
    const clusters: { punto: Punto; nombre: string; key: string; hits: SplitHit[] }[] = [];
    for (const h of splitCrudos) {
      let c = clusters.find(
        (cl) => Math.hypot(cl.punto.x - h.punto.x, cl.punto.y - h.punto.y) < tolClusterSvg,
      );
      if (!c) {
        c = { punto: h.punto, nombre: h.nombre, key: nextAutoClave(), hits: [] };
        clusters.push(c);
      }
      c.hits.push(h);
    }
    for (const c of clusters) {
      splitPuntos.push({ punto: c.punto, key: c.key, nombre: c.nombre, host: c.hits[0].host });
      for (const h of c.hits) {
        const arr = splitPorOrden.get(h.host.orden) || [];
        if (!arr.some((s) => s.key === c.key))
          arr.push({ frac: h.frac, key: c.key, nombre: c.nombre });
        splitPorOrden.set(h.host.orden, arr);
        if (!splitOrigCon.has(h.host.orden))
          splitOrigCon.set(h.host.orden, conDe.get(h.host.orden) || '');
      }
    }
    /* La punta con nombre pasa a conectar en la clave creada: es la conexión que el
     * usuario definió ahí, y manda sobre la herencia difusa de mejorConexion (que
     * puede haber ganado por la otra punta). El anfitrión conserva su clave original
     * para el tramo inferior. */
    for (const c of clusters) {
      for (const h of c.hits) {
        if (h.tip.roci === 0) continue;
        conexiones.set(h.tip.orden, {
          pos: conexiones.get(h.host.orden)?.pos ?? conexiones.get(h.tip.orden)?.pos ?? 0,
          punto: h.punto,
        });
        conDe.set(h.tip.orden, c.key);
      }
    }
  }
  const claveSplitEn = (punto: Punto): string | null => {
    for (const sp of splitPuntos) {
      const tol = Math.max(TOL_PUNTO, tolContactoDe(sp.host));
      if (Math.hypot(sp.punto.x - punto.x, sp.punto.y - punto.y) < tol) return sp.key;
    }
    return null;
  };

  /* TRAMOS ENTRE NUDOS trazados a mano (doctrina del HTML 2511/2628: «trace los tramos de nudo
   * a nudo»; «si un ramal alimenta a otro a mitad, el pedazo que lleva los dos caudales es un
   * tramo»): un trazo SIN rociadores que conecta DOS elementos de la red (montante, tronco,
   * ramal ya conectado u otro conector) se exporta como FILA T con letra de nudo en cada
   * contacto — letra existente si cae en un nudo, NUEVA (y el tronco se corta ahí) si no.
   * El puente entre dos elementos que ya comparten nudo (A→A) es redundante: fuera, sin aviso. */
  const conectores: { t: TrazoDib; de: string; a: string }[] = [];
  const enConector = new Set<number>();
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
    /* Ramal conectado: contacto/proximidad — se elige el MÁS CERCANO de todos (la tolerancia
     * por longitud de un ramal paralelo puede abarcar a su vecino: sin "primero que matchea"
     * el extremo del conector resolvería al ramal equivocado). */
    let mejorRamal: { letra: string; d: number } | null = null;
    for (const t of trazos) {
      if (t.roci === 0 || !conexiones.has(t.orden)) continue;
      const mc = masCercanoEnPolilinea(p, t.el.pts || []);
      const d = Math.max(TOL_PUNTO, (t.L || 0) / mPorPx);
      if (mc.dist < d && (!mejorRamal || mc.dist < mejorRamal.d))
        mejorRamal = { letra: conDe.get(t.orden) || '', d: mc.dist };
    }
    if (mejorRamal) return mejorRamal.letra || null;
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

  /* Trazos sin rociadores fuera del tronco y sin dos contactos de red: se exportan igual como
     filas T (secciones, sin cálculo hidráulico — los muestra la tabla de Tramos con su L del
     dibujo, no la de Ramales). SIN aviso (ped. usuario 2026-12-09: no importa que no toquen
     dos elementos de la red). */
  const huerfanosT = trazos.filter(
    (t) =>
      t.roci === 0 && !enTronco.has(t.orden) && !enConector.has(t.orden) && !esDerivFinal(t.el),
  );
  const huerfanoSet = new Set(huerfanosT.map((t) => t.orden));

  /* Piezas de tronco entre posiciones de nudo consecutivas; los accesorios se reparten por su
     posición. La primera pieza (extremo remoto sin nudo) se fusiona con la siguiente: T1 nace
     en el primer nudo y su L absorbe el tramo superior. */
  const cortes: number[] = [0];
  for (const n of nudos) cortes.push(n.pos);
  cortes.push(totalTronco);
  cortes.sort((x, y) => x - y); // los nudos del conector pueden caer a mitad del tronco
  const posiciones: number[] = [];
  for (const c of cortes)
    if (!posiciones.length || c - posiciones[posiciones.length - 1] > 1e-9) posiciones.push(c);

  /* Posición (m en el tronco) de cada accesorio de los trazos del tronco, para repartirlos. */
  const accTronco: { pos: number; tipo: string }[] = [];
  for (const x of troncoPos) {
    const pts = x.t.el.pts || [];
    const totalPx = totalPxDe(pts);
    let lon = 0;
    let iV = 0;
    const ordenados = x.t.acc.toSorted((p, q) => p.idx - q.idx);
    for (const a of ordenados) {
      while (iV < a.idx && iV < pts.length - 1) {
        lon += lonSeg(pts, iV);
        iV++;
      }
      const fracA = lon / totalPx;
      accTronco.push({ pos: x.o + (x.remotoEsA ? fracA : 1 - fracA) * x.t.L, tipo: a.tipo });
    }
  }
  accTronco.sort((p, q) => p.pos - q.pos);
  /* Una MISMA unión física puede venir DOS veces (el motor estampa el codo de esquina en los
   * extremos de AMBOS trazos del quiebre): dedupe por posición — un accesorio por punto, sin
   * contar dos veces la misma unión al repartir entre piezas. */
  const accUnicos: { pos: number; tipo: string }[] = [];
  for (const a of accTronco) {
    if (!accUnicos.some((b) => Math.abs(b.pos - a.pos) < 1e-6)) accUnicos.push(a);
  }

  /* Ids de piezas ESTABLES al recalcular: derivados del trazo ancla + la POSICIÓN del corte
   * (ordinal del corte dentro del trazo, sobre la lista ordenada de cortes — cada corte se
   * registra en el ancla de la pieza que TERMINA en él, la misma regla del bucle de abajo),
   * nunca de un contador de enumeración. Mismo dibujo → mismos ids (extraer 2 veces = mismas
   * filas). Ej: tronco t1+t2 con nudo B en la unión → T1='…t1' y T2='…t2'. */
  const cortesDeTrazo = new Map<string, number[]>();
  for (let i = 0; i < posiciones.length - 1; i++) {
    const posFin = posiciones[i + 1];
    const alojFin = troncoQueAloja(troncoPos, posFin, true);
    const alojIni = troncoQueAloja(troncoPos, posiciones[i], false);
    const ancla = (alojIni || alojFin)?.t;
    if (!ancla) continue;
    const lista = cortesDeTrazo.get(ancla.id) || [];
    lista.push(posFin);
    cortesDeTrazo.set(ancla.id, lista);
  }

  const piezas: PiezaTronco[] = [];
  let ptr = 0;
  for (let i = 0; i < posiciones.length - 1; i++) {
    const posIni = posiciones[i],
      posFin = posiciones[i + 1];
    const accs: { tipo: string }[] = [];
    while (ptr < accUnicos.length && accUnicos[ptr].pos < posIni - 1e-9) ptr++;
    for (let k = ptr; k < accUnicos.length && accUnicos[k].pos < posFin - 1e-9; k++)
      accs.push(accUnicos[k]);
    const alojFin = troncoQueAloja(troncoPos, posFin, true);
    const alojIni = troncoQueAloja(troncoPos, posIni, false);
    const trazoAncla = (alojIni || alojFin || { t: null }).t;
    if (!trazoAncla) continue;
    const cortesAncla = cortesDeTrazo.get(trazoAncla.id) || [];
    const kCorte = cortesAncla.findIndex((c) => Math.abs(c - posFin) < 1e-9);
    piezas.push({
      id: kCorte <= 0 ? trazoAncla.id : `${trazoAncla.id}#${kCorte + 1}`,
      posIni,
      posFin,
      de: letrasDePos.get(posIni.toFixed(4)) || null,
      a: letrasDePos.get(posFin.toFixed(4)) || letraDeriv,
      c45: contarAcc(accs, RE_CODO45),
      c90: contarAcc(accs, RE_CODO90),
      teeDib: contarAcc(accs, RE_TEE),
      trazoFin: alojFin ? alojFin.t : null,
      idxFin: alojFin ? idxDePos(alojFin, posFin) : 0,
    });
  }
  const piezasUtiles = piezas.filter((p) => p.de !== null);
  /* Sin NINGÚN nudo (ningún ramal toca la red): la pieza del tronco tampoco se pierde —
   * sale como fila T con de vacío y la exporta el aviso de computeRed, no un descarte. */
  if (!piezasUtiles.length && piezas.length) piezasUtiles.push(...piezas);
  if (piezasUtiles.length && piezas.length && piezasUtiles[0] !== piezas[0]) {
    piezasUtiles[0].posIni = piezas[0].posIni;
    piezasUtiles[0].c45 += piezas[0].c45;
    piezasUtiles[0].c90 += piezas[0].c90;
    piezasUtiles[0].teeDib += piezas[0].teeDib;
  }

  /* altDeriv SOLO existe con montante real: sin derivación no se inventa (bajada 0 y sin
     codos de llegada — celdas vacías, mismo criterio del estado gris). El DEFAULT (2.5)
     aplica SOLO a la bajada/nodos; el campo devuelto conserva el valor CRUDO del dibujo
     (null si el dibujo no lo trae) para que al mezclar sobreviva lo digitado. */
  const altDeriv: number | null = montDer ? (leerAltDeriv(montDer) ?? ALT_DERIV_DEF) : null;
  /** Bajada de la llegada (techo − altDeriv) solo cuando hay montante que la defina. */
  const bajadaDe = (esLlegada: boolean): number =>
    esLlegada && altDeriv !== null ? Math.max(0, techo - altDeriv) : 0;

  /** Números de rociador DIBUJADOS en un conjunto de accesorios (su consecutivo ROC-N):
   *  rango mín–máx para la columna «Rociadores n.º». Los accesorios sin `#` reciben el
   *  correlativo asignado por piso (abajo), para que el rango salga siempre que haya
   *  rociadores dibujados, fluyan o no. null si no hay ninguno. */
  const numerosRociadorEn = (
    accs: readonly { tipo: string; idx: number }[],
    asignados?: ReadonlyMap<number, number>,
  ): { min: number; max: number } | null => {
    const nums = new Set<number>();
    for (const a of accs) {
      const lbl = numeroRociador(a.tipo);
      const n = lbl ? parseInt(lbl.slice(4), 10) : (asignados?.get(a.idx) ?? NaN);
      if (Number.isFinite(n)) nums.add(n);
    }
    return nums.size ? { min: Math.min(...nums), max: Math.max(...nums) } : null;
  };

  /** Texto de extremo DEFINIDO POR EL USUARIO en el dibujo (su ini/fin digitado; si no, el
   *  ROC-N del accesorio de ese extremo). Es lo que muestran las columnas Inicio/Fin de
   *  Tramos: sin definición, cadena vacía y la tabla pinta '—'. Misma regla que delExtremo
   *  de las filas R. Ej: el.ini='A' → 'A'; sin ini ni accesorio → ''. */
  const textoExtremo = (el: RawElement, esIni: boolean): string => {
    const pts = el.pts || [];
    const idx = esIni ? 0 : Math.max(0, pts.length - 1);
    const med = el.accMed?.[`accMed${idx}`];
    return (
      nombrePropioDe(el, esIni) ||
      numeroRociador(esIni ? el.accesorioInicio : el.accesorioFin) ||
      numeroRociador(med) ||
      ''
    );
  };

  /* Correlativo de rociadores SIN número en el dibujo (accesorio 'rociador'/'rociadorNF'
   * sin #N — colocados a mano sin pasar por la renumeración): se les asigna el siguiente
   * consecutivo libre del piso en orden de dibujo, para que «Rociadores n.º» muestre el
   * rango de TODOS los dibujados (fluyan o no) y la lista pueda ordenarse ascendente. */
  const asignadosPorTrazo = new Map<number, Map<number, number>>();
  {
    const usados = new Set<number>();
    const pendientes: { orden: number; idx: number }[] = [];
    for (const t of trazos) {
      const vistos = new Set<number>();
      for (const a of accesoriosDe(t.el)) {
        if (!/rociador/i.test(a.tipo) || vistos.has(a.idx)) continue;
        vistos.add(a.idx);
        let mapa = asignadosPorTrazo.get(t.orden);
        if (!mapa) {
          mapa = new Map();
          asignadosPorTrazo.set(t.orden, mapa);
        }
        const lbl = numeroRociador(a.tipo);
        const n = lbl ? parseInt(lbl.slice(4), 10) : NaN;
        if (Number.isFinite(n)) {
          mapa.set(a.idx, n);
          usados.add(n);
        } else {
          pendientes.push({ orden: t.orden, idx: a.idx });
        }
      }
    }
    /* Correlativo en orden de recorrido (como renumeraRociadores): los que ya traen #N
     * conservan su número; los que no, reciben el siguiente libre desde 1 en orden de
     * dibujo — así el rango de cada ramal queda ascendente y coincidente con los
     * consecutivos reales del plano. */
    let siguiente = 1;
    for (const p of pendientes) {
      while (usados.has(siguiente)) siguiente++;
      asignadosPorTrazo.get(p.orden)!.set(p.idx, siguiente);
      usados.add(siguiente);
      siguiente++;
    }
  }

  /* Filas de ramales: orden remoto primero (posición del apeadero ASC, desempate orden de dibujo).
     Entra TODO trazo que no sea pieza de tronco ni conector (esos ya salen como T): también los
     sin rociadores o sin conexión resuelta, que antes se descartaban en silencio. El marcado como
     RAMAL FINAL DE DERIVACIÓN entra SIEMPRE (fluya o no; conectado o suelto). */
  const ordenados = trazos
    .filter((t) => !enTronco.has(t.orden) && !enConector.has(t.orden) && !huerfanoSet.has(t.orden))
    .sort(
      (x, y) =>
        (conexiones.get(x.orden)?.pos ?? 0) - (conexiones.get(y.orden)?.pos ?? 0) ||
        x.orden - y.orden,
    );
  const ramalesRows: TuberiaRow[] = [];
  const splitTramos: TuberiaRow[] = [];
  let iR = 0;
  for (const t of ordenados) {
    const con = conDe.get(t.orden) || '';
    /* Sin conexión (ramal final de derivación suelto, o red sin montante): manda el extremo
     * pts[0] por defecto y sin letra de nudo — la conexión la avisará computeRed. */
    const conecta = conexiones.get(t.orden);
    const esDeriv = esDerivFinal(t.el);
    let esB = false;
    if (conecta) {
      const dA = Math.hypot(t.a.x - conecta.punto.x, t.a.y - conecta.punto.y);
      const dB = Math.hypot(t.b.x - conecta.punto.x, t.b.y - conecta.punto.y);
      esB = dB <= dA;
    } else {
      /* Sin conexión previa (el ramal entra por la pasada de SUELTOS, que corre después de
       * este bucle): el extremo de conexión se infiere — si solo UNA punta trae nombre
       * propio (ini/fin real), esa es la intersección (p. ej. fin='B' en RRCI3: sin esto
       * posDib se medía desde el extremo libre y el brazo salía al revés, 18,00 en vez de
       * 0,95 hasta la tee); si ninguna o ambas, la punta más cercana a la red (tronco o
       * montante). */
      const nombreIni = nombrePropioDe(t.el, true);
      const nombreFin = nombrePropioDe(t.el, false);
      if (!!nombreFin !== !!nombreIni) {
        esB = !!nombreFin;
      } else {
        const distRed = (p: Punto): number =>
          Math.min(
            Math.hypot(p.x - posMont.x, p.y - posMont.y),
            ...troncoPos.map((x) => masCercanoEnPolilinea(p, x.t.el.pts || []).dist),
          );
        esB = distRed(t.b) < distRed(t.a);
      }
    }
    const pts = t.el.pts || [];
    const idxCon = esB ? pts.length - 1 : 0;
    const esLlegada = con === letraDeriv;
    const bajada = bajadaDe(esLlegada);
    /* Geometría REAL del dibujo (ped. usuario 2026-11-20): posición de arco (m) de cada
     *  rociador que fluye medida desde la PUNTA (el extremo opuesto a la conexión). El walk
     *  del motor usa estos tramos reales entre rociadores en vez de asumir S parejo. */
    let posDib: number[] | undefined;
    if (t.L > 0) {
      const mPorPx = t.L / totalPxDe(pts);
      const arcoDe0 = (idx: number): number => {
        let acc = 0;
        for (let i = 0; i < idx; i++) acc += lonSeg(pts, i);
        return acc * mPorPx;
      };
      const fluPorIdx = new Map<number, number>();
      for (const a of accesoriosDe(t.el)) {
        if (/rociador/i.test(a.tipo) && !/NF/.test(a.tipo) && !fluPorIdx.has(a.idx))
          fluPorIdx.set(a.idx, a.idx);
      }
      posDib = [...fluPorIdx.values()]
        .map((idx) => (esB ? arcoDe0(idx) : t.L - arcoDe0(idx)))
        .sort((x, y) => x - y);
      if (t.roci < 1 || posDib.length !== t.roci) posDib = undefined;
    }
    /* Tee: las dibujadas cuentan; si el flujo gira en el nudo y no hay tee dibujada ahí, 1 auto. */
    const dirEnt = esB
      ? {
          x: pts[pts.length - 1][0] - pts[pts.length - 2][0],
          y: pts[pts.length - 1][1] - pts[pts.length - 2][1],
        }
      : { x: pts[0][0] - pts[1][0], y: pts[0][1] - pts[1][1] };
    const dirSal = conecta ? dirSalidaTronco(troncoPos, conecta.pos) : null;
    const gira =
      !esLlegada && !!dirSal && anguloEntre(dirEnt.x, dirEnt.y, dirSal.x, dirSal.y) > UMBRAL_GIRO;
    // Sin conexión resuelta no hay sentido de flujo que afirmar: el render cae a su fallback
    // por el rociador del extremo. La fila se exporta igual.
    if (conecta) flujoDesdeFin.set(t.el.id, esB);
    const delExtremo = (idx: number, texto?: string, accesorio?: string) => {
      const med = t.el.accMed?.[`accMed${idx}`];
      /* Un texto que solo repite una etiqueta de rociador («Rociador #1») no va a la tabla de
         recorrido: manda el ROC-N del glifo, igual que en el dibujo (ped. 2026-12-03). */
      const digitado = texto?.trim();
      return (
        (digitado && !esEtiquetaRociador(digitado) ? digitado.toUpperCase() : '') ||
        numeroRociador(accesorio) ||
        numeroRociador(med) ||
        ''
      );
    };
    /* Anfitrión PARTIDO por tee(s) definida(s) (p. ej. «RRCI7 llega a B» sobre RRCI8): su
     * fila única se reemplaza por secciones en orden de flujo — la sección remota sale
     * como R con con=<nudo definido> (sus rociadores descargan ahí), las secciones sin
     * rociadores como T reales encadenando hasta su conexión original, y una sección
     * intermedia CON rociadores como R con con=<nudo de abajo>. */
    const splits = splitPorOrden.get(t.orden);
    if (splits?.length) {
      const origCon = splitOrigCon.get(t.orden) || con;
      const bounds = [...splits].sort((a, b) => a.frac - b.frac);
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
        const enSeccion = t.acc.filter((a) => {
          const fa = accFracS(a.idx);
          return fa >= sec.f1 - 1e-9 && (esUltimaPts ? fa <= sec.f2 + 1e-9 : fa < sec.f2 - 1e-9);
        });
        const fluAcc: typeof enSeccion = [];
        const dibAcc: typeof enSeccion = [];
        {
          const vistosFlu = new Set<number>();
          const vistosDib = new Set<number>();
          for (const a of enSeccion) {
            if (!RE_ROCIADOR.test(a.tipo)) continue;
            if (!vistosDib.has(a.idx)) {
              vistosDib.add(a.idx);
              dibAcc.push(a);
            }
            if (!/NF/.test(a.tipo) && !vistosFlu.has(a.idx)) {
              vistosFlu.add(a.idx);
              fluAcc.push(a);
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
            nombre: `R${++iR}`,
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
            esp: '',
            leqOtros: '',
            zr: '',
            con: sec.post,
            ...(sec.pre ? { nudoEntrada: sec.pre } : {}),
            id: `${t.id}#s${j}r`,
          };
          if (esDeriv && esTermDown) {
            filaS.derivFinal = true;
            filaS.c90 = Math.max(filaS.c90 as number, 1);
            filaS.tee = Math.max(filaS.tee as number, 1);
          }
          const numsSec = numerosRociadorEn(enSeccion, asignadosPorTrazo.get(t.orden));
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
              .map((a) => {
                const fa = accFracS(a.idx);
                return esB ? (fa - sec.f1) * t.L : (sec.f2 - fa) * t.L;
              })
              .sort((x, y) => x - y);
            filaS.posConDib = Lsec + bajadaSec;
          }
          ramalesRows.push(filaS);
        } else {
          splitTramos.push({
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
            esp: '',
            leqOtros: '',
            id: `${t.id}#s${j}t`,
            desgPlanta: Lsec,
            ...(sec.post === letraDeriv ? { desgBajada: bajadaSec } : {}),
          });
        }
      }
      /* Tee en el extremo REMOTO del anfitrión (extremo↔extremo en B): la sección degenerada
       * no emite nada, pero el flujo que llega a B necesita el tramo B→su conexión original
       * (el anfitrión entero ya salió como R con sus rociadores hacia esa conexión). */
      const remoteSplit = bounds.find((b) => (esB ? b.frac < 1e-3 : b.frac > 1 - 1e-3));
      if (remoteSplit) {
        const bajadaOrig = origCon === letraDeriv ? bajadaDe(true) : 0;
        splitTramos.push({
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
            (origCon === letraDeriv && altDeriv !== null
              ? codoEnVertice(t.acc, idxCon)
                ? 1
                : 2
              : 0),
          tee: contarAcc(t.acc, RE_TEE),
          mar: '',
          comp: '',
          ret: '',
          esp: '',
          leqOtros: '',
          id: `${t.id}#sendt`,
          desgPlanta: t.L,
          ...(origCon === letraDeriv ? { desgBajada: bajadaOrig } : {}),
        });
      }
      continue;
    }
    /* Ramal final de derivación: SIEMPRE lleva 1 codo 90° y 1 tee (max, no suma — si el
     * dibujo ya los contó no se duplican). Los 2 codos de llegada existen solo con bajada
     * real (altDeriv del montante). */
    const c90Base =
      contarAcc(t.acc, RE_CODO90) +
      (esLlegada && altDeriv !== null ? (codoEnVertice(t.acc, idxCon) ? 1 : 2) : 0);
    /* Doctrina del brazo (HTML de referencia): las tees de SALIDA a cada rociador (vértice con
     * accMed rociador*) son de PASO y NO se cuentan en la columna tee; sí cuentan la tee donde
     * ENTREGA (nudo con, idxCon) y las tees en vértices sin rociador. La auto por giro (+1 sin
     * tee dibujada en el nudo) queda igual. */
    const verticeConRociador = (idx: number): boolean =>
      t.acc.some((a) => a.idx === idx && RE_ROCIADOR.test(a.tipo));
    const teesContables = t.acc.filter(
      (a) => RE_TEE.test(a.tipo) && (a.idx === idxCon || !verticeConRociador(a.idx)),
    ).length;
    const teeBase = teesContables + (gira && teesEnVertice(t.acc, idxCon) === 0 ? 1 : 0);
    const fila: TuberiaRow = {
      nombre: `R${++iR}`,
      iniDibujo: delExtremo(0, t.el.ini, t.el.accesorioInicio),
      finDibujo: delExtremo(pts.length - 1, t.el.fin, t.el.accesorioFin),
      dib: t.rociTot,
      fluDib: t.roci,
      fluyen: '',
      mat: t.mat,
      dn: t.dn || 'auto',
      S: '',
      Lr: t.L + bajada,
      c45: contarAcc(t.acc, RE_CODO45),
      c90: esDeriv ? Math.max(c90Base, 1) : c90Base,
      tee: esDeriv ? Math.max(teeBase, 1) : teeBase,
      mar: '',
      comp: '',
      ret: '',
      esp: '',
      leqOtros: '',
      zr: '',
      con,
      id: t.id,
    };
    if (esDeriv) fila.derivFinal = true;
    const numsDib = numerosRociadorEn(t.acc, asignadosPorTrazo.get(t.orden));
    if (numsDib) {
      fila.rocDibIni = numsDib.min;
      fila.rocDibFin = numsDib.max;
    }
    if (esLlegada) {
      fila.desgPlanta = t.L;
      fila.desgBajada = bajada;
    }
    if (posDib) {
      fila.posDib = posDib;
      // El arco incluye la bajada: la conexión del ramal de llegada está al pie de la
      // derivación (Lr = t.L + bajada), y el último tramo del walk transporta el caudal total.
      fila.posConDib = t.L + bajada;
    }
    ramalesRows.push(fila);
  }

  /* Filas de tramos: piezas en orden remoto → derivación; la que llega a la derivación carga
     la bajada (techo − altDeriv) y sus 2 codos (o 1 si el quiebre de planta ya está dibujado). */
  const tramosRows: TuberiaRow[] = [];
  let iT = 0;
  for (const f of splitTramos) {
    f.nombre = `T${++iT}`;
    tramosRows.push(f);
  }
  for (const p of piezasUtiles) {
    const esLlegada = p.a === letraDeriv;
    const bajada = bajadaDe(esLlegada);
    const planta = p.posFin - p.posIni;
    /* Tee del tramo ENTRANTE al nudo p.a: si su flujo gira y no hay tee dibujada ahí, 1 auto. */
    let tee = p.teeDib;
    if (!esLlegada && p.trazoFin) {
      const pts = p.trazoFin.el.pts || [];
      const dirEnt =
        p.idxFin >= 1
          ? {
              x: pts[p.idxFin][0] - pts[p.idxFin - 1][0],
              y: pts[p.idxFin][1] - pts[p.idxFin - 1][1],
            }
          : { x: pts[0][0] - pts[1][0], y: pts[0][1] - pts[1][1] };
      const dirSal = dirSalidaTronco(troncoPos, p.posFin);
      if (
        dirSal &&
        anguloEntre(dirEnt.x, dirEnt.y, dirSal.x, dirSal.y) > UMBRAL_GIRO &&
        teesEnVertice(p.trazoFin.acc, p.idxFin) === 0
      ) {
        tee += 1;
      }
    }
    /* Inicio/Fin = texto definido por el usuario en los extremos del tronco (remoto y
     * derivación); los límites interiores son nudos sin texto definido → ''. */
    const iniDibujo =
      p.posIni <= 1e-9 && troncoPos[0]
        ? textoExtremo(troncoPos[0].t.el, troncoPos[0].remotoEsA)
        : '';
    const finDibujo = (() => {
      if (!esLlegada || !p.trazoFin) return '';
      const nPts = p.trazoFin.el.pts?.length || 0;
      if (p.idxFin === 0) return textoExtremo(p.trazoFin.el, true);
      if (p.idxFin >= nPts - 1) return textoExtremo(p.trazoFin.el, false);
      return '';
    })();
    /* Tramos del piso = SOLO piezas ENTRE DOS NUDOS definidos (de y a con clave del
     * registro). Una pieza con un extremo libre (sin nudo: el arranque remoto sin
     * conexión, pieza de respaldo cuando ningún ramal toca la red) NO es tramo: va a la
     * tabla Ramales del piso como fila R (ped. usuario 2026-12-09). */
    const entreDefinidos = !!(p.de && p.a);
    const fila: TuberiaRow = {
      nombre: entreDefinidos ? `T${++iT}` : `R${++iR}`,
      de: p.de || '',
      a: p.a,
      iniDibujo,
      finDibujo,
      mat: p.trazoFin?.mat || '',
      dn: p.trazoFin?.dn || 'auto',
      L: planta + bajada,
      c45: p.c45,
      c90:
        p.c90 +
        (esLlegada && altDeriv !== null && p.trazoFin
          ? codoEnVertice(p.trazoFin.acc, p.idxFin)
            ? 1
            : 2
          : 0),
      tee,
      mar: '',
      comp: '',
      ret: '',
      esp: '',
      leqOtros: '',
      id: p.id,
      desgPlanta: planta,
    };
    if (esLlegada) fila.desgBajada = bajada;
    if (!entreDefinidos) {
      fila.Lr = fila.L;
      fila.con = String(fila.a || fila.de || '');
      fila.dib = 0;
      fila.fluDib = 0;
      delete fila.de;
      delete fila.a;
    }
    (entreDefinidos ? tramosRows : ramalesRows).push(fila);
  }
  /* Filas T de los CONECTORES trazados a mano (doctrina: son tramos). Después de las piezas
   * del tronco; iT continúa la numeración. desgPlanta = L completa (no llegan a la derivación). */
  for (const c of conectores) {
    tramosRows.push({
      nombre: `T${++iT}`,
      de: c.de,
      a: c.a,
      iniDibujo: textoExtremo(c.t.el, true),
      finDibujo: textoExtremo(c.t.el, false),
      mat: c.t.mat,
      dn: c.t.dn || 'auto',
      L: c.t.L,
      c45: contarAcc(c.t.acc, RE_CODO45),
      c90: contarAcc(c.t.acc, RE_CODO90),
      tee: contarAcc(c.t.acc, RE_TEE),
      mar: '',
      comp: '',
      ret: '',
      esp: '',
      leqOtros: '',
      id: c.t.id,
      desgPlanta: c.t.L,
    });
  }

  /* ── SUELTOS: secciones entre intersecciones DEFINIDAS ───────────────────────────────
   * Un tramo es la sección entre dos intersecciones de ramales y un nudo es cada
   * intersección DEFINIDA POR EL USUARIO con nombre propio (ini/fin digitado en la punta
   * que apoya): sin nombre propio NO hay nudo, ni letra en Nudos, ni corte en el trazo
   * anfitrión — primero se define el nudo, si no, no se muestra nada (ped. usuario
   * 2026-12-09; el extractor ya no inventa la serie D, E, F… para los sueltos). Las
   * intersecciones son solo TEES: el extremo de un trazo apoyado sobre el cuerpo de otro
   * (un cruce en X interior-interior NO crea nudo). Los trazos fuera de la red principal
   * se cortan solo en sus tees DEFINIDAS: cada sección sale como fila T (sinConexion:
   * computeRed la exporta sin calcularla). La red ya conectada no se toca. Ej: vertical
   * que apoya su punta (fin='TEE-2') sobre un ramal horizontal suelto → el horizontal se
   * corta en 2 secciones en el nudo TEE-2; el mismo apoyo sin fin digitado no corta nada. */
  const nudosSueltos = new Map<string, string>();
  const grupoSuelto = trazos.filter(
    (t) =>
      !enTronco.has(t.orden) &&
      !enConector.has(t.orden) &&
      !conexiones.has(t.orden) &&
      !esDerivFinal(t.el),
  );
  if (grupoSuelto.length) {
    /* nombre = nombre PROPIO digitado en la punta que apoya (ini/fin); '' si el usuario
     * no definió nombre ahí — esa intersección no llega a nudo (abajo). */
    type Hit = { t: TrazoDib; frac: number; punto: Punto; nombre: string };
    const hits: Hit[] = [];
    const registrar = (t: TrazoDib, frac: number, punto: Punto, nombre = ''): void => {
      hits.push({ t, frac: Math.max(0, Math.min(1, frac)), punto, nombre });
    };
    for (let i = 0; i < grupoSuelto.length; i++) {
      const A = grupoSuelto[i];
      const ptsA = A.el.pts || [];
      for (let j = i + 1; j < grupoSuelto.length; j++) {
        const B = grupoSuelto[j];
        const ptsB = B.el.pts || [];
        /* Extremo sobre el cuerpo del otro (tee dibujada): el punto del extremo manda.
         * Tolerancia de contacto en metros del trazo (0,10 m): a escala de plano real la
         * punta puede quedar a pocos px del cuerpo y aun así estar apoyada. */
        const tolHit = Math.max(TOL_PUNTO, tolContactoDe(A), tolContactoDe(B));
        for (const [punto, fracA] of [
          [A.a, 0],
          [A.b, 1],
        ] as const) {
          const mc = masCercanoEnPolilinea(punto, ptsB);
          if (mc.dist < tolHit) {
            const nombre = nombrePropioDe(A.el, fracA === 0);
            registrar(A, fracA, { x: punto.x, y: punto.y }, nombre);
            registrar(B, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
        for (const [punto, fracB] of [
          [B.a, 0],
          [B.b, 1],
        ] as const) {
          const mc = masCercanoEnPolilinea(punto, ptsA);
          if (mc.dist < tolHit) {
            const nombre = nombrePropioDe(B.el, fracB === 0);
            registrar(B, fracB, { x: punto.x, y: punto.y }, nombre);
            registrar(A, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
      }
    }
    /* CLÚSTERES de puntos coincidentes (la misma intersección vista desde los dos trazos).
     * Solo los clústeres con nombre PROPIO digitado en alguna punta llegan a nudo, y su
     * letra ES ese nombre; los demás no cortan ningún trazo ni entran al registro: el
     * extractor ya no continúa la serie automática (D, E, F…) para los sueltos. El
     * clúster usa la tolerancia de contacto mayor del grupo (0,10 m), no 0,5 px: el mismo
     * punto visto desde dos trazos puede diferir en pocos px de plano. */
    const tolCluster = Math.max(TOL_PUNTO, ...grupoSuelto.map((t) => tolContactoDe(t)));
    const clusters: { punto: Punto; nombre: string; clave?: string }[] = [];
    for (const h of hits) {
      let c = clusters.find(
        (cl) => Math.hypot(cl.punto.x - h.punto.x, cl.punto.y - h.punto.y) < tolCluster,
      );
      if (!c) {
        c = { punto: h.punto, nombre: '' };
        clusters.push(c);
      }
      if (!c.nombre && h.nombre) c.nombre = h.nombre;
    }
    for (const c of clusters) {
      if (!c.nombre) continue;
      c.clave = clavesUsadas.has(c.nombre) ? nextAutoClave() : c.nombre;
      clavesUsadas.add(c.clave);
      nudosSueltos.set(c.clave, c.nombre);
    }
    const letraDe = (punto: Punto): string | null => {
      const c = clusters.find(
        (cl) => Math.hypot(cl.punto.x - punto.x, cl.punto.y - punto.y) < tolCluster,
      );
      return c?.clave ?? null;
    };
    /* Secciones de cada trazo suelto entre sus fronteras (extremos + intersecciones). */
    for (const t of grupoSuelto) {
      const pts = t.el.pts || [];
      const totalPx = totalPxDe(pts);
      type Bnd = { frac: number; letra: string };
      const bs: Bnd[] = [
        { frac: 0, letra: '' },
        { frac: 1, letra: '' },
      ];
      const porLetra = new Map<string, number>();
      for (const h of hits) {
        if (h.t !== t) continue;
        /* Intersección SIN nombre propio del usuario: no es frontera — el trazo no se
         * corta ahí y no aparece nudo alguno (primero definirlo, si no, nada). */
        const letra = letraDe(h.punto);
        if (!letra) continue;
        if (!porLetra.has(letra)) porLetra.set(letra, h.frac);
      }
      for (const [letra, frac] of porLetra) {
        if (frac <= 1e-9) bs[0].letra = letra;
        else if (frac >= 1 - 1e-9) bs[1].letra = letra;
        else bs.push({ frac, letra });
      }
      bs.sort((x, y) => x.frac - y.frac);
      /* Ramal suelto CON rociadores y extremo DEFINIDO (con nombre propio en la punta):
       * ese extremo ES su conexión — se le asigna el nombre del nudo ahí. Sin nombre
       * propio no hay conexión inventada (con='' y nada en Nudos). La cola (frac 0)
       * manda si ambos extremos apoyan, como en mejorConexion.
       * Adopción por proximidad (orig. usuario): el nombre del nodo puede vivir en UNA
       * sola punta del punto compartido (p. ej. fin='A' de RRCI7) y los demás ramales del
       * mismo punto toman ese nombre — si este ramal quedó a ≤1,00 m del punto nombrado
       * sin registrar hit en su propio extremo, conecta ahí igual. */
      if (t.roci > 0) {
        const filaR = ramalesRows.find((r) => r.id === t.id);
        let letraCon = bs[0]?.letra || bs[bs.length - 1]?.letra || '';
        if (!letraCon) {
          const pxPorM = t.L > 0 ? totalPx / t.L : 0;
          const tolCerca = Math.max(0.5, 1.0 * pxPorM);
          let mejorD = Infinity;
          for (const c of clusters) {
            if (!c.clave) continue;
            const d = Math.min(
              Math.hypot(t.a.x - c.punto.x, t.a.y - c.punto.y),
              Math.hypot(t.b.x - c.punto.x, t.b.y - c.punto.y),
            );
            if (d < tolCerca && d < mejorD) {
              mejorD = d;
              letraCon = c.clave;
            }
          }
          /* La intersección nombrada puede estar sobre el CUERPO de este ramal cerca de
           * su extremo (la punta ajena apoya a mitad de su último segmento, a <1,00 m de
           * arco del extremo): ese boundary también es su conexión. */
          if (!letraCon) {
            for (const b of bs) {
              if (!b.letra) continue;
              const dArco = Math.min(b.frac, 1 - b.frac) * (t.L || 0);
              if (dArco < 1.0 && dArco < mejorD) {
                mejorD = dArco;
                letraCon = b.letra;
              }
            }
          }
        }
        if (filaR && !String(filaR.con || '').trim() && letraCon) filaR.con = letraCon;
      }
      const accFrac = (idx: number): number => {
        let acc = 0;
        for (let i = 0; i < idx && i < pts.length - 1; i++) acc += lonSeg(pts, i);
        return totalPx > 0 ? acc / totalPx : 0;
      };
      let emitidas = 0;
      /* La sección lleva la ETIQUETA del trazo del dibujo (RRCI2-P1) en Tramos; si el trazo
       * se cortó en varias secciones, la 2ª en adelante lleva sufijo #n. Sin etiqueta, T
       * correlativo. CLASIFICACIÓN (ped. usuario): Tramos del piso = SOLO secciones entre
       * DOS nudos definidos; una sección con un extremo libre va a Ramales del piso — y si
       * el trazo ya tiene rociadores, su fila R entera ya existe arriba, así que la sección
       * simplemente no se emite como T. */
      const rotulo = String(t.el.label || '').trim();
      for (let k = 0; k < bs.length - 1; k++) {
        const f1 = bs[k].frac,
          f2 = bs[k + 1].frac;
        const L = (f2 - f1) * (t.L || 0);
        if (L <= 1e-9) continue;
        const esUltima = k === bs.length - 2;
        const enSeccion = t.acc.filter((a) => {
          const fa = accFrac(a.idx);
          return fa >= f1 - 1e-9 && (esUltima ? fa <= f2 + 1e-9 : fa < f2 - 1e-9);
        });
        const entreDefinidos = !!(bs[k].letra && bs[k + 1].letra);
        if (!entreDefinidos && t.roci > 0) continue;
        /* Dibujados de la SECCIÓN (incl. NF, deduplicado por vértice): un ramal con todos
         * sus rociadores en NF tiene roci=0 y cae aquí como suelto — su dibujados NO es 0. */
        const dibVistos = new Set<number>();
        const fluVistos = new Set<number>();
        for (const a of enSeccion) {
          if (!RE_ROCIADOR.test(a.tipo)) continue;
          dibVistos.add(a.idx);
          if (!/NF/.test(a.tipo)) fluVistos.add(a.idx);
        }
        const base: TuberiaRow = {
          de: bs[k].letra,
          a: bs[k + 1].letra,
          iniDibujo: k === 0 ? textoExtremo(t.el, true) : '',
          finDibujo: esUltima ? textoExtremo(t.el, false) : '',
          mat: t.mat,
          dn: t.dn || 'auto',
          L,
          c45: contarAcc(enSeccion, RE_CODO45),
          c90: contarAcc(enSeccion, RE_CODO90),
          tee: contarAcc(enSeccion, RE_TEE),
          mar: '',
          comp: '',
          ret: '',
          esp: '',
          leqOtros: '',
          id: emitidas === 0 ? t.id : `${t.id}#${emitidas + 1}`,
          desgPlanta: L,
        };
        if (entreDefinidos) {
          base.nombre = rotulo
            ? emitidas === 0
              ? rotulo
              : `${rotulo}#${emitidas + 1}`
            : `T${++iT}`;
          base.sinConexion = true;
          tramosRows.push(base);
        } else {
          base.nombre = `R${++iR}`;
          base.Lr = L;
          base.con = bs[k + 1].letra || bs[k].letra;
          base.dib = dibVistos.size;
          base.fluDib = fluVistos.size;
          delete base.de;
          delete base.a;
          ramalesRows.push(base);
        }
        const numsSec = numerosRociadorEn(enSeccion, asignadosPorTrazo.get(t.orden));
        if (numsSec) {
          base.rocDibIni = numsSec.min;
          base.rocDibFin = numsSec.max;
        }
        emitidas++;
      }
      /* Sin longitud (totalL ausente): la sección entera sale igual, con L del estado —
       * con la misma clasificación entre-dos-definidos / Ramales. */
      if (emitidas === 0) {
        const entreDefinidos = !!(bs[0]?.letra && bs[bs.length - 1]?.letra);
        if (entreDefinidos || t.roci === 0) {
          const base: TuberiaRow = {
            de: bs[0]?.letra || '',
            a: bs[bs.length - 1]?.letra || '',
            iniDibujo: textoExtremo(t.el, true),
            finDibujo: textoExtremo(t.el, false),
            mat: t.mat,
            dn: t.dn || 'auto',
            L: t.L,
            c45: contarAcc(t.acc, RE_CODO45),
            c90: contarAcc(t.acc, RE_CODO90),
            tee: contarAcc(t.acc, RE_TEE),
            mar: '',
            comp: '',
            ret: '',
            esp: '',
            leqOtros: '',
            id: t.id,
            desgPlanta: t.L,
          };
          if (entreDefinidos) {
            base.nombre = rotulo || `T${++iT}`;
            base.sinConexion = true;
            tramosRows.push(base);
          } else {
            base.nombre = `R${++iR}`;
            base.Lr = t.L;
            base.con = bs[bs.length - 1]?.letra || bs[0]?.letra || '';
            base.dib = t.rociTot;
            base.fluDib = t.roci;
            delete base.de;
            delete base.a;
            ramalesRows.push(base);
          }
          const numsTodo = numerosRociadorEn(t.acc, asignadosPorTrazo.get(t.orden));
          if (numsTodo) {
            base.rocDibIni = numsTodo.min;
            base.rocDibFin = numsTodo.max;
          }
        }
      }
    }
  }

  /* PROMOCIÓN de secciones sueltas entre nudos definidos: si una sección sinConexion
   * descarga en un nudo del árbol (derivación, clúster del tronco, nudo partido o nodo
   * con ramales conectados), pasa a tramo REAL calculable — en cadena desde la derivación
   * hacia atrás. Sin esto la cadena dibujada completa (A→B→D→C) quedaba fuera del cálculo
   * y Tramos salía vacío de resultados aunque todo se tocara en el plano (orig. usuario). */
  {
    const alcanzables = new Set<string>(sinDeriv ? [] : [letraDeriv]);
    const aristas = [
      ...tramosRows.map((row) => ({ de: String(row.de || ''), a: String(row.a || '') })),
      ...ramalesRows.map((row) => ({ de: row.nudoEntrada || '', a: String(row.con || '') })),
    ];
    let cambio = true;
    while (cambio) {
      cambio = false;
      for (const { de, a } of aristas) {
        if (de && alcanzables.has(a) && !alcanzables.has(de)) {
          alcanzables.add(de);
          cambio = true;
        }
      }
    }
    for (const row of tramosRows) {
      if (row.sinConexion && alcanzables.has(String(row.a || ''))) delete row.sinConexion;
    }
  }

  /* Registro de nudos con su marca de DEFINIDO: def=true solo donde el usuario digitó el
   * nombre propio (ini/fin real) en ese punto; nombre = ese texto. Las claves automáticas
   * quedan def=false (internas del cálculo) — la tabla Nudos muestra solo las definidas. */
  const nodos: Record<string, { z: number | string; def?: boolean; nombre?: string }> = {};
  for (const n of nudos)
    nodos[n.letra] = {
      z: '',
      def: !!n.def,
      ...(n.nombre ? { nombre: n.nombre } : {}),
    };
  nodos[letraDeriv] = {
    z: altDeriv !== null ? altDeriv : '',
    def: !!nombreDerivU,
    ...(nombreDerivU ? { nombre: nombreDerivU } : {}),
  };
  /* Nudos de intersecciones entre trazos sueltos DEFINIDAS (nombre propio en la punta). */
  for (const [clave, nombre] of nudosSueltos) nodos[clave] = { z: '', def: true, nombre };
  /* Nudos definidos PARTIENDO un trazo conectado (la punta los trae): clave automática
   * interna, nombre visible = el propio digitado en la punta que llega ahí. */
  for (const sp of splitPuntos) nodos[sp.key] = { z: '', def: true, nombre: sp.nombre };

  /* Aviso de ramales que NO tocan la red, con el estado FINAL de conexiones: cuentan como
   * conectados los que entraron por mejorConexion, los que la pasada de tees definidas
   * conectó sobre un anfitrión conectado (split: quedan en `conexiones`) y los que la
   * pasada de sueltos conectó en un nudo definido (su fila R trae `con`). Sin montante
   * conectado NO avisa (sin raíz, el aviso lo pone computeRed); los ramal final de
   * derivación tampoco (su fila sale siempre). Un solo aviso contado, nunca por ramal. */
  if (!sinDeriv) {
    const conDeFila = (t: TrazoDib): string =>
      String(ramalesRows.find((r) => r.id === t.id)?.con || '').trim();
    const sueltos = trazos.filter(
      (t) => t.roci > 0 && !conexiones.has(t.orden) && !esDerivFinal(t.el) && !conDeFila(t),
    );
    if (sueltos.length > 0) {
      avisos.push({
        piso: piso.label,
        msg: `${sueltos.length} ramal(es) con rociadores no tocan la red y NO entran al cálculo: ${etiquetasDe(sueltos)}. Sus extremos deben tocar el montante, el tronco u otro ramal ya conectado. Los paralelos de «Dibujar ramales paralelos» nacen conectados; si lo dibujó a mano, arrastre su extremo hasta la red.`,
      });
    }
  }

  /* El piso se exporta SIEMPRE que tenga trazos: sin montante la raíz queda vacía (red sin
   * raíz usable — los avisos de conexión los pone computeRed) y los datos del montante van
   * vacíos (nada inventado). */
  return {
    flujoDesdeFin,
    red: {
      raiz: sinDeriv ? '' : letraDeriv,
      mat: '',
      zRam: techo,
      nodos,
      ramales: ramalesRows,
      tramos: tramosRows,
    },
    idMont: montDer ? String(montDer.id) : '',
    nombreMont: montDer ? montDer.code || 'Montante RCI' : '',
    matMont: montDer ? leerMaterial(montDer) : '',
    dnMont: montDer ? leerDn(montDer) : '',
    altDeriv: montDer ? leerAltDeriv(montDer) : null,
  };
}
