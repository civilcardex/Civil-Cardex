/**
 * Nudos y nombres propios de la extracción RCI (M-02, revisión 2026-12-11): construye el
 * registro de nombres que digitó el usuario (no códigos automáticos del motor), agrupa las
 * conexiones del tronco en nudos por posición con letras, y genera claves automáticas que
 * nunca chocan con lo existente ni con un nombre del usuario.
 * Ej: dos conexiones a 0,3 m del tronco caen en el mismo nudo; la última letra es la derivación.
 */
import type { RawElement } from '../../drawingSyncTypes.ts';
import type { Punto, TrazoDib } from './types.ts';
import { ACC_ABBR } from '../../accessoryAbbreviations.ts';
import { esEtiquetaRociador } from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import { TOL_PUNTO, letraNudo, tolContactoDe } from './puras.ts';

export interface NombresPropios {
  /** Nombre digitado por el usuario en un extremo ('' si es código automático o no hay). */
  nombrePropioDe: (el: RawElement, esIni: boolean) => string;
  /** Nombre propio de cualquier extremo que cae en el punto (tol. de contacto del trazo). */
  nombreEnPunto: (punto: Punto) => string;
  /** Todos los nombres digitados en los trazos (para que las claves automáticas los salten). */
  nombresUsuario: Set<string>;
}

/**
 * Construye los resolvedores de nombres propios del piso.
 * @param trazos - Trazos del dibujo.
 * @param montantesDib - Montantes (sus códigos tampoco son nombres propios).
 * @returns Resolvedores y el conjunto de nombres digitados.
 */
export function crearNombresPropios(
  trazos: readonly TrazoDib[],
  montantesDib: readonly { code?: string }[],
): NombresPropios {
  const abrevsAcc = new Set(Object.values(ACC_ABBR).map((a) => a.toUpperCase()));
  const idsTrazos = new Set(trazos.map((t) => String(t.el.label || t.el.id || '').toUpperCase()));
  const codigosMont = new Set(montantesDib.map((m) => String(m.code || '').toUpperCase()));
  const nombrePropioDe = (el: RawElement, esIni: boolean): string => {
    const digitado = String((esIni ? el.ini : el.fin) || '').trim();
    if (!digitado || esEtiquetaRociador(digitado)) return '';
    const upper = digitado.toUpperCase();
    return abrevsAcc.has(upper) || idsTrazos.has(upper) || codigosMont.has(upper) ? '' : upper;
  };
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
  const nombresUsuario = new Set<string>();
  for (const t of trazos) {
    const na = nombrePropioDe(t.el, true);
    if (na) nombresUsuario.add(na);
    const nb = nombrePropioDe(t.el, false);
    if (nb) nombresUsuario.add(nb);
  }
  return { nombrePropioDe, nombreEnPunto, nombresUsuario };
}

export interface NudoExtraido {
  pos: number;
  letra: string;
  ramales: number[];
  def?: boolean;
  nombre?: string;
}

export interface NudosCalculados {
  nudos: NudoExtraido[];
  ramalesDeriv: number[];
  letraDeriv: string;
  nombreDerivU: string;
  conDe: Map<number, string>;
  letrasDePos: Map<string, string>;
}

/**
 * Agrupa las conexiones del tronco en nudos por posición y reparte letras.
 * @param porPos - Conexiones ordenadas por posición en el tronco.
 * @param totalTronco - Longitud total del tronco (m).
 * @param gapNudo - Distancia máxima (m) para considerar dos conexiones el mismo nudo.
 * @param puntoTroncoEn - Punto del tronco en una posición de arco.
 * @param nombreEnPunto - Nombre propio del punto.
 * @param deriv - ¿Hay derivación? (para leer el nombre del montante).
 * @param posMont - Posición del montante.
 * @returns Nudos, ramales en la derivación y las claves por ramal y por posición.
 */
export function nudosDeConexiones(args: {
  porPos: ReadonlyArray<{ orden: number; pos: number; punto: Punto }>;
  totalTronco: number;
  gapNudo: number;
  puntoTroncoEn: (pos: number) => Punto | null;
  nombreEnPunto: (p: Punto) => string;
  deriv: boolean;
  posMont: Punto;
}): NudosCalculados {
  const { porPos, totalTronco, gapNudo, puntoTroncoEn, nombreEnPunto, deriv, posMont } = args;
  const nudos: NudoExtraido[] = [];
  const ramalesDeriv: number[] = [];
  for (const c of porPos) {
    if (totalTronco - c.pos < gapNudo) {
      ramalesDeriv.push(c.orden);
      continue;
    }
    const ultimo = nudos[nudos.length - 1];
    if (ultimo && c.pos - ultimo.pos < gapNudo) {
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
  return { nudos, ramalesDeriv, letraDeriv, nombreDerivU, conDe, letrasDePos };
}

/**
 * Generador de claves automáticas nuevas: salta las claves ya usadas y los nombres del
 * usuario (un nudo definido «B» no comparte clave con una automática).
 * @param nudos - Nudos ya asignados (define el arranque y las claves usadas).
 * @param letraDeriv - Letra de la derivación.
 * @param nombresUsuario - Nombres digitados que tampoco se pueden usar.
 * @returns Función que entrega la siguiente clave libre y el set de claves usadas (las
 * ramas posteriores registran ahí sus nudos definidos).
 */
export function crearNextAutoClave(
  nudos: ReadonlyArray<{ letra: string }>,
  letraDeriv: string,
  nombresUsuario: ReadonlySet<string>,
): { nextAutoClave: () => string; clavesUsadas: Set<string> } {
  const clavesUsadas = new Set<string>([...nudos.map((n) => n.letra), letraDeriv]);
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
  return { nextAutoClave, clavesUsadas };
}
