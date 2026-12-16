// Corrección de extremos y salida de UN piso RCI (Red Contra Incendio): ajusta la conexión
// de ramales enteros por su único extremo definido (XOR), promueve secciones, deduplica la
// misma pieza en ambas tablas, arma el registro de nudos y devuelve la red del piso.
// Ej: ramal con fin='B' y con difuso equivocado → con='B' y arista B actualizada antes de promover.
import { num } from '../../../lib/rci/hydraulics.ts';
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { BajanteRaw, RawElement } from '../../drawingSyncTypes.ts';
import {
  TOL_PUNTO,
  esDerivFinal,
  leerAltDeriv,
  leerDn,
  leerMaterial,
  tolContactoDe,
} from './puras.ts';
import type { AvisoRci, Punto, RedDePiso, TrazoDib } from './types.ts';
import { promoverSeccionesSueltas } from './promoteSections.ts';

/** Entradas vivas de la fase de salida: filas y aristas ya conectadas y sueltas, con nudos. */
export interface ArgsResultadoPiso {
  etiquetaPiso: string;
  techo: number;
  avisos: AvisoRci[];
  ramalesRows: TuberiaRow[];
  tramosRows: TuberiaRow[];
  aristasTramos: ReadonlyArray<{ de: string; a: string }>;
  aristasRamales: ReadonlyArray<{ de: string; a: string }>;
  aristaDeFilaEntera: ReadonlyMap<TuberiaRow, { de: string; a: string }>;
  trazos: readonly TrazoDib[];
  nombrePropioDe: (el: RawElement, esIni: boolean) => string;
  clavePorNombre: ReadonlyMap<string, { clave: string; punto: Punto }>;
  splitPuntos: ReadonlyArray<{ punto: Punto; key: string; nombre: string }>;
  nudos: ReadonlyArray<{ letra: string; def?: boolean; nombre?: string; pos: number }>;
  puntoTroncoEn: (pos: number) => Punto | null;
  letraDeriv: string;
  nombreDerivU: string;
  altDeriv: number | null;
  sinDeriv: boolean;
  nudosSueltos: ReadonlyMap<string, string>;
  nodosRemotosDefinidos: ReadonlyArray<{ clave: string; nombre: string }>;
  conexiones: ReadonlyMap<number, unknown>;
  montDer: BajanteRaw | null;
  flujoDesdeFin: ReadonlyMap<string, boolean>;
}

/**
 * Corrige extremos definidos (XOR), promueve, deduplica y devuelve la red del piso.
 * @param args - Filas/aristas vivas, nudos, contactos y datos del montante de derivación.
 * @returns Red del piso con raíz, registro de nudos, filas y grafo final ya promovidos.
 * Ej: armarResultadoDePiso(args) con la planta del ejemplo → red.raiz = 'C', bajada 2.80.
 */
export function armarResultadoDePiso(args: ArgsResultadoPiso): RedDePiso {
  const {
    etiquetaPiso,
    techo,
    avisos,
    ramalesRows,
    tramosRows,
    aristasTramos,
    aristasRamales,
    aristaDeFilaEntera,
    trazos,
    nombrePropioDe,
    clavePorNombre,
    splitPuntos,
    nudos,
    puntoTroncoEn,
    letraDeriv,
    nombreDerivU,
    altDeriv,
    sinDeriv,
    nudosSueltos,
    nodosRemotosDefinidos,
    conexiones,
    montDer,
    flujoDesdeFin,
  } = args;

  /* Etiquetas de trazos para los avisos (ped. usuario 2026-11-18: «qué tramo o montante»):
   * lista la etiqueta del dibujo (RRCI5) — cap 6 + «y N más» para no llenar la pantalla. */
  const etiquetasDe = (ts: TrazoDib[]): string => {
    const lbls = ts.map((t) => t.el.id);
    const visibles = lbls.slice(0, 6).join(', ');
    return lbls.length > 6 ? `${visibles} y ${lbls.length - 6} más` : visibles;
  };

  /* Con de ramales ENTEROS por su punta digitada (ped. usuario, plano PHARMASAN): la herencia
   * difusa de mejorConexion pudo dejar el ramal conectado en el nudo equivocado (RRCI1/2/3 en la
   * clave D visible por proximidad al tronco) aunque su extremo trae el nombre del nudo real
   * (fin='A', fin='B'). Si UN solo extremo resuelve a un nudo definido, esa es su conexión;
   * con AMBOS definidos (iguales o no) no se toca nada: nudoEntrada/con ya traen la
   * dirección resuelta y pisar con perdería un extremo del eslabón.
   * Va antes de la promoción para que el grafo de aristas nazca ya con la conexión corregida.
   * La resolución es por nombre Y punto (R-04/H-03): dos «B» lejanos son nudos distintos. */
  {
    const claveEnPunto = (nombre: string, punto: Punto, t: TrazoDib): string | undefined => {
      if (!nombre) return undefined;
      const tol = Math.max(TOL_PUNTO, tolContactoDe(t));
      const cerca = (q: Punto): boolean => Math.hypot(q.x - punto.x, q.y - punto.y) <= tol;
      const reg = clavePorNombre.get(nombre);
      if (reg && cerca(reg.punto)) return reg.clave;
      const sp = splitPuntos.find((s) => s.nombre === nombre && cerca(s.punto));
      if (sp) return sp.key;
      const n = nudos.find((nn) => nn.def && nn.nombre === nombre);
      if (n) {
        const pt = puntoTroncoEn(n.pos);
        if (pt && cerca(pt)) return n.letra;
      }
      return undefined;
    };
    const trazoPorId = new Map(trazos.map((t) => [t.id, t]));
    for (const fila of ramalesRows) {
      if (fila.derivFinal && fila.con === letraDeriv && !sinDeriv) continue;
      const idStr = String(fila.id || '');
      if (/#(?:s\d+[rt]|sendt)$/.test(idStr)) continue;
      const t = trazoPorId.get(idStr);
      if (!t) continue;
      const iniC = claveEnPunto(nombrePropioDe(t.el, true), t.a, t) || undefined;
      const finC = claveEnPunto(nombrePropioDe(t.el, false), t.b, t) || undefined;
      const unica = iniC && !finC ? iniC : finC && !iniC ? finC : undefined;
      if (!unica || unica === fila.con) continue;
      fila.con = unica;
      const arista = aristaDeFilaEntera.get(fila);
      if (arista) arista.a = unica;
    }
  }

  /* A-08/M-02 + A-PIPE-2: la conectividad se entrega EXPLÍCITA (nudos ya resueltos al emitir
   * cada fila, arriba), no se re-lee de columnas de presentación. Las filas siguen siendo la
   * salida de la tabla. Orden: tramos no sueltos primero, ramales después. */
  const aristasRed = [...aristasTramos, ...aristasRamales];
  promoverSeccionesSueltas(tramosRows, ramalesRows, letraDeriv, sinDeriv, aristasRed);

  /* Una misma pieza NUNCA sale en las dos tablas (ped. usuario: RRCI6 aparecía en Tramos y
   * en Ramales): si un trazo emitió su fila entera y además secciones suyas, se conserva lo
   * que lleva rociadores. Sin rociadores en la fila entera, las secciones T son la cadena
   * real del cálculo y la entera solo duplicaría la L en Ramales. Ids de sección: #sNr, #nt. */
  {
    const baseDeId = (id: string): string => id.replace(/#(?:s\d+[rt]|sendt|\d+)$/, '');
    const conRociadores = (f: TuberiaRow): boolean =>
      (num(f.dib) ?? 0) > 0 || (num(f.fluDib) ?? 0) > 0;
    /* Ids exactos: si el mismo id está en ambas tablas, la T y la R son la MISMA pieza
     * física (el tronco partido): se conserva la T para el árbol y la R aporta su
     * conexión si la T no la tiene. */
    const ramalesPorId = new Map(ramalesRows.map((f) => [String(f.id || ''), f]));
    for (const t of tramosRows) {
      const r = ramalesPorId.get(String(t.id || ''));
      if (!r) continue;
      if (!t.de && r.con) t.de = r.con;
      /* H-02: la fila R con rociadores NO se borra por mera colisión de id con la T:
       * perderla en silencio dejaba el trazo sin sus rociadores y disparaba después el
       * aviso falso de «no tocan la red». La fila entera se conserva; las secciones ya
       * llevan su propio sufijo y no necesitan esta limpieza por colisión. */
      if (conRociadores(r)) continue;
      ramalesPorId.delete(String(t.id));
    }
    /* Secciones con sufijo del mismo trazo: si su fila entera no lleva rociadores, sobra
     * (las secciones T son la cadena real); si la entera lleva el brazo, sobran las
     * secciones T del mismo trazo (evita doblar la L en el cálculo). */
    const basesConRociadores = new Set<string>();
    for (const [id, f] of ramalesPorId)
      if (baseDeId(id) === id && conRociadores(f)) basesConRociadores.add(id);
    const basesConSecciones = new Set<string>();
    for (const t of tramosRows) {
      const id = String(t.id || '');
      if (baseDeId(id) !== id) basesConSecciones.add(baseDeId(id));
    }
    for (const [id, f] of [...ramalesPorId]) {
      if (!basesConSecciones.has(baseDeId(id))) continue;
      if (baseDeId(id) !== id && conRociadores(f)) continue;
      if (!basesConRociadores.has(baseDeId(id)) && !conRociadores(f)) ramalesPorId.delete(id);
    }
    ramalesRows.splice(0, ramalesRows.length, ...ramalesPorId.values());
    if (basesConRociadores.size) {
      for (let i = tramosRows.length - 1; i >= 0; i--) {
        const id = String(tramosRows[i].id || '');
        /* H-02: las secciones `#s…` son piezas propias (tramo intermedio entre definidos
         * o sección de split), no la fila entera: no se borran porque la entera lleve
         * rociadores — la entera porta el brazo y la sección porta la cadena. Solo las
         * piezas numéricas del tronco (`#2`, `#3`…) compiten con la fila entera. */
        if (/#\d+$/.test(id) && basesConRociadores.has(baseDeId(id))) tramosRows.splice(i, 1);
      }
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
  /* Nodos definidos del extremo remoto del tronco con clave automática por colisión
   * (H-19a, vía trunkRow): def=true y nombre = el digitado en el extremo. */
  for (const nr of nodosRemotosDefinidos) nodos[nr.clave] = { z: '', def: true, nombre: nr.nombre };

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
        piso: etiquetaPiso,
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
