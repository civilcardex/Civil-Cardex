/** Recorre el agua tramo a tramo desde las puntas hasta la raíz: detecta bifurcaciones que
 *  vuelven a reunirse, resuelve cada tramo cuando su nudo de entrada ya tiene caudal y avisa
 *  las ramas muertas o interrumpidas. Ej: dos ramas que vuelven a reunirse → error R-02 (el
 *  caudal se duplicaría; la red no se calcula). */
import { route } from './hydraulics';
import { RCI_MATERIAL_DEFECTO } from './tables';
import type {
  CalcCtx,
  Criterios,
  NudoCalc,
  RamalCalc,
  Red,
  RouteResult,
  TramoCalc,
  TuberiaRow,
} from './types';

/** Resuelve los tramos pendientes dejando cada resultado en su ramal/tramo y los diagnósticos
 *  en `errs` (el arreglo recibido). Ej: un nudo sin aporte calculado deja su tramo en null y
 *  sigue con el resto de la red. */
export function recorrerTramos(recorrido: {
  tramos: TramoCalc[];
  nodes: Record<string, NudoCalc>;
  node: (nm: string) => NudoCalc;
  nombreNudoVisible: (clave: string) => string;
  solve: (nd: NudoCalc, pMin?: number) => boolean;
  calcRamal: (
    x: RamalCalc,
    ro: Criterios,
    ctx: CalcCtx,
    entrada?: { nudo: string; Q: number; P: number; z: number },
  ) => { rows: TuberiaRow[]; res: RouteResult };
  ro: Criterios;
  ctx: CalcCtx;
  zNode: (nm: string) => number;
  porNudo: boolean;
  red: Red | undefined;
  root: string;
  errs: string[];
}): void {
  const {
    tramos,
    nodes,
    node,
    nombreNudoVisible,
    solve,
    calcRamal,
    ro,
    ctx,
    zNode,
    porNudo,
    red,
    root,
    errs,
  } = recorrido;
  /* R-02 (revisión 2026-12-11): este motor resuelve ÁRBOLES. Un nudo con varias salidas
   * reparte el caudal COMPLETO por cada una; si esos caminos vuelven a reunirse, el caudal
   * se duplica en la llegada. Sin reparto con conservación, la tipología no es válida: se
   * reporta como error (no aviso) en vez de publicar un resultado inflado. */
  {
    const salidas = new Map<string, string[]>();
    for (const y of tramos) {
      if (!y.de || !y.a || y.t.sinConexion) continue;
      const lista = salidas.get(y.de) ?? [];
      lista.push(y.a);
      salidas.set(y.de, lista);
    }
    const alcanzables = (desde: string): Set<string> => {
      const visto = new Set<string>();
      const cola = [desde];
      while (cola.length) {
        const cur = cola.shift()!;
        for (const nb of salidas.get(cur) ?? []) {
          if (visto.has(nb)) continue;
          visto.add(nb);
          cola.push(nb);
        }
      }
      visto.add(desde);
      return visto;
    };
    for (const [nudo, destinos] of salidas) {
      if (destinos.length < 2) continue;
      const conjuntos = destinos.map(alcanzables);
      const seReunen = conjuntos.some((a, i) =>
        conjuntos.some((b, j) => i !== j && [...a].some((n) => b.has(n))),
      );
      if (seReunen)
        errs.push(
          `El nudo ${nombreNudoVisible(nudo)} bifurca hacia caminos que vuelven a reunirse: ` +
            'sin reparto de caudal con conservación, la red no se calcula.',
        );
    }
  }

  const pend = new Set(tramos.filter((y) => y.de && y.a && !y.t.sinConexion));
  const nudosSinCaudal = new Set<string>();
  let prog = true;
  while (prog && pend.size) {
    prog = false;
    for (const y of [...pend]) {
      /* ¿Hay otro tramo pendiente que descargue en y.de? Primer match, como el .some del HTML. */
      let waiting = false;
      for (const z of tramos) {
        if (pend.has(z) && z !== y && z.a === y.de) {
          waiting = true;
          break;
        }
      }
      if (waiting) continue;
      const nd = node(y.de);
      pend.delete(y);
      prog = true;
      // Las salidas comparten el estado del nudo y el diagnóstico si no se pudo resolver.
      const tieneAportes = nd.solved || solve(nd, y.ramal ? ro.Prem : undefined);
      if (!tieneAportes && !y.ramal) {
        if (!nudosSinCaudal.has(y.de)) {
          nudosSinCaudal.add(y.de);
          errs.push(`El nudo ${nombreNudoVisible(y.de)} no tiene un aporte de caudal calculado.`);
        }
        y.res = null;
        continue;
      }
      const row: TuberiaRow = Object.assign(
        {},
        y.t,
        { ni: y.de, nf: y.a },
        { mat: y.t.mat || red!.mat || RCI_MATERIAL_DEFECTO },
        porNudo ? { zi: zNode(y.de), zf: zNode(y.a) } : {},
      );
      if (y.ramal) {
        const calc = calcRamal(y.ramal, ro, ctx, {
          nudo: y.de,
          Q: nd.Q ?? 0,
          P: nd.P ?? ro.Prem,
          z: zNode(y.de),
        });
        y.ramal.rows = calc.rows;
        y.ramal.res = calc.res;
        y.res = calc.res;
      } else {
        y.res = route([row], nd.P!, nd.Q!, ctx, 'alim');
      }
      y.row = row;
      if (y.res.valid) node(y.a).inflows.push({ tipo: 'tramo', y, P: y.res.Pend, Q: y.res.Qend });
      else
        errs.push(
          `Tramo ${nombreNudoVisible(y.de)} → ${nombreNudoVisible(y.a)}: ${((y.res.rows[0] || {}) as { err?: string }).err || 'datos incompletos'}.`,
        );
    }
  }
  if (pend.size)
    errs.push(
      `Tramos sin resolver (${[...pend].map((y) => `${nombreNudoVisible(y.de)}→${nombreNudoVisible(y.a)}`).join(', ')}): revise que no haya ciclos.`,
    );
  if (!root) errs.push('Falta el nudo final de la red del piso.');
  /* Dos diagnósticos de conectividad, un solo recorrido por nudo:
   * - Rama muerta (local): el nudo tiene caudal entrando pero ninguna salida hidráulica
   *   (`outs` excluye los tramos sueltos sinConexion). Aunque el nudo toque la raíz vía
   *   su predecesor (B→C y B→D, C sin continuación), su caudal no tiene a dónde ir: sin
   *   este chequeo la rama muerta pasaba en silencio y el Q completo del nudo se
   *   duplicaba por cada salida.
   * - «Interrumpido» (componente): el nudo no está en la misma componente que la
   *   derivación en la red HIDRÁULICA (solo tramos con cálculo, no los sinConexion que
   *   quedan fuera del cálculo, aunque sí dibujados y en la tabla). Si la raíz no
   *   pertenece al grafo (raíz inventada sin montante), se salta: ya lo dice «Ningún
   *   ramal llega…», y repetir «se interrumpe en X» por cada nudo solo ruido. */
  {
    const ady = new Map<string, string[]>();
    const enlazar = (x: string, y: string): void => {
      if (!x || !y) return;
      (ady.get(x) || ady.set(x, []).get(x)!).push(y);
      (ady.get(y) || ady.set(y, []).get(y)!).push(x);
    };
    for (const y of tramos) if (!y.t.sinConexion) enlazar(y.de, y.a);
    const raizEnGrafo = ady.has(root);
    const componenteRaiz = new Set<string>();
    if (root) {
      componenteRaiz.add(root);
      const cola = [root];
      while (cola.length) {
        const cur = cola.shift()!;
        for (const nb of ady.get(cur) || []) {
          if (componenteRaiz.has(nb)) continue;
          componenteRaiz.add(nb);
          cola.push(nb);
        }
      }
    }
    const llegaARaiz = (desde: string): boolean => componenteRaiz.has(desde);
    Object.values(nodes).forEach((nd) => {
      if (nd.nombre !== root && !nd.outs?.length && nd.inflows.length)
        errs.push(
          `El nudo ${nombreNudoVisible(nd.nombre)} no tiene salida: conéctelo con un tramo hacia ${root ? nombreNudoVisible(root) : 'el nudo de alimentación'}.`,
        );
      if (raizEnGrafo && nd.nombre !== root && nd.inflows.length && !llegaARaiz(nd.nombre))
        errs.push(
          `El recorrido hidráulico se interrumpe en el nudo ${nombreNudoVisible(nd.nombre)} antes de llegar a ${root ? `la derivación ${nombreNudoVisible(root)}` : 'la derivación'}.`,
        );
    });
  }
}
