/**
 * Red del piso por ramales y nudos (árbol): cada ramal es una unidad de un solo diámetro, sus
 * rociadores que fluyen se calculan nudo a nudo desde la punta y en cada nudo gobierna la mayor
 * presión requerida; los demás aportes se equilibran con su K equivalente (Q = K·√P).
 * Ej: en el nudo A del ejemplo gobierna R1 con 20.29 psi y R2 se equilibra a esa presión.
 */
import { canonicalRciPipeMaterial, NOM, PIPES, RCI_MATERIAL_DEFECTO } from './tables';
import { num, route, suggestDn } from './hydraulics';
import type {
  CalcCtx,
  Criterios,
  Inflow,
  NudoCalc,
  RamalCalc,
  Red,
  RedResult,
  RouteResult,
  TuberiaRow,
  TramoCalc,
} from './types';

/** Calcula un ramal: rociadores con q = K·√P y todos los accesorios del ramal en el brazo.
 *  La L entre rociadores sale del DIBUJO (posDib/posConDib, ped. usuario 2026-11-20); sin
 *  geometría dibujada (ramal manual/proyecto viejo) cae a S parejo y brazo = Lr − (n−1)·S.
 *  Devuelve las filas y la ruta con su Keq. */
export function calcRamal(
  x: RamalCalc,
  ro: Criterios,
  ctx: CalcCtx,
  entrada?: { nudo: string; Q: number; P: number; z: number },
): { rows: TuberiaRow[]; res: RouteResult } {
  const r = x.rEff || x.r,
    /* Sin material elegido se calcula con el del selector (RCI_MATERIAL_DEFECTO): lo que ve el
       usuario y el C que muestra el indicador son los que entran al cálculo. */
    mat = canonicalRciPipeMaterial(r.mat) || RCI_MATERIAL_DEFECTO,
    S = num(r.S) || ro.S,
    n = x.fl;
  const zr = num(r.zr) || 0,
    zc = num(r.zc) ?? zr;
  /* Brazo = L del ramal (punta → conexión) − (fluyen − 1)·S. Proyectos antiguos traen el brazo directo. */
  const Lr = num(r.Lr),
    brazo = Lr !== null ? Lr - (n - 1) * S : num(r.brazo);
  /* Geometría REAL del dibujo: posición de arco (m) de cada rociador que fluye desde la punta
   *  y del punto de conexión. Los L del walk = diferencias entre posiciones consecutivas. */
  const posDib = Array.isArray((x.rEff || x.r).posDib)
    ? ((x.rEff || x.r).posDib as number[])
    : null;
  const posConDib = (x.rEff || x.r).posConDib;
  /* dibOk exige geometría FINITA y coherente: finita ≥ 0, ascendente, y la conexión al pie
   *  (posConDib ≥ última posición). Datos inválidos → fallback S/brazo — Math.max(0,…) ya no
   *  tapa incoherencias (convertirlas en tramos L=0 era un error silencioso). */
  const dibOk =
    !!posDib &&
    posDib.length === n &&
    n > 0 &&
    posDib.every((v, i) => Number.isFinite(v) && v >= 0 && (i === 0 || v >= posDib[i - 1])) &&
    typeof posConDib === 'number' &&
    Number.isFinite(posConDib) &&
    (posConDib as number) >= (posDib as number[])[n - 1];
  const brazoDib = dibOk ? (posConDib as number) - (posDib as number[])[n - 1] : 0;
  x.brazo = dibOk ? brazoDib : brazo;
  /* Sin nudo de conexión: el detalle muestra un guion (mismo vacío que las tablas), no «?» (ped. usuario 2026-12-09). */
  const con = String(r.con || '').trim() || '—';
  const build = (dn: string) => {
    const rows: TuberiaRow[] = [];
    for (let j = 0; j < n; j++) {
      const last = j === n - 1,
        a = x.n0 + j;
      rows.push(
        last
          ? {
              ni: String(a),
              nf: con,
              roc: true,
              mat,
              dn,
              L: dibOk ? brazoDib : brazo === null ? '' : brazo,
              c45: r.c45,
              c90: r.c90,
              clr: r.clr,
              tee: r.tee,
              mar: r.mar,
              comp: r.comp,
              ret: r.ret,
              esp: r.esp,
              // R-03: la longitud equivalente adicional guardada del ramal viaja a la fila
              // del último tramo; el cálculo de pérdidas la suma (hydraulics.ts).
              leqOtros: r.leqOtros,
              zi: zr,
              zf: zc,
            }
          : {
              ni: String(a),
              nf: String(a + 1),
              roc: true,
              mat,
              dn,
              L: dibOk ? Math.max(0, (posDib as number[])[j + 1] - (posDib as number[])[j]) : S,
              zi: zr,
              zf: zr,
            },
      );
    }
    if (entrada) {
      rows.unshift({
        ni: entrada.nudo,
        nf: String(x.n0),
        mat,
        dn,
        L: dibOk ? posDib[0] : 0,
        zi: entrada.z,
        zf: zr,
      });
    }
    return rows;
  };
  const sizes = NOM.filter((d) => PIPES[mat] && PIPES[mat][d] && PIPES[mat][d].inch >= 1);
  const Q0 = entrada?.Q ?? 0;
  const P0 = entrada?.P ?? ro.Prem;
  let dn = r.dn && r.dn !== 'auto' ? r.dn : suggestDn(Q0 + n * ro.Q1 * 1.1, mat, ctx.Vmax);
  let rows = build(dn),
    res = route(rows, P0, Q0, ctx, 'ramal');
  if (!r.dn || r.dn === 'auto') {
    let i = sizes.indexOf(dn);
    while (
      res.valid &&
      Math.max(...res.rows.map((o) => (o as { V?: number }).V || 0)) > ctx.Vmax + 1e-9 &&
      i < sizes.length - 1
    ) {
      dn = sizes[++i];
      rows = build(dn);
      res = route(rows, P0, Q0, ctx, 'ramal');
    }
  }
  res.Keq = res.valid && res.Pend > 0 ? res.Qend / Math.sqrt(res.Pend) : 0;
  res.dn = dn;
  res.Vmax = Math.max(0, ...res.rows.map((o) => (o as { V?: number }).V || 0));
  return { rows, res };
}

/** Resuelve la red del piso: reparte los rociadores que fluyen desde el primer ramal (el más
 *  remoto), calcula ramales y tramos hasta la raíz (derivación del montante) y equilibra los
 *  aportes en cada nudo. Ej: la red "A" del ejemplo cierra en C con 128.54 gpm a 37.70 psi. */
export function computeRed(
  red: Red | undefined,
  root: string,
  ro: Criterios,
  ctx: CalcCtx,
): RedResult {
  red = red || { ramales: [], tramos: [] };
  const errs: string[] = [];
  const avisos: string[] = [];
  root = String(root || '').trim();
  /* Cotas por nudo (modelo actual): una cota por nudo y una cota común de los ramales; los proyectos antiguos traen cotas por fila */
  const porNudo = !!red.nodos,
    zRam = num(red.zRam) ?? 0;
  const zNode = (nm: string): number => {
    const v = red!.nodos && red!.nodos[nm] ? num(red!.nodos[nm].z) : null;
    return v !== null ? v : nm === root && num(ctx.hD) !== null ? (num(ctx.hD) as number) : zRam;
  };
  /* Rociadores que fluyen (ped. usuario 2026-11-19, doctrina final): TODOS los dibujados
   *  que fluyen (el extractor ya excluye los NF). Sin reparto por área de diseño — el
   *  chequeo «Rociadores en operación ≥ requeridos» sigue vigilando que alcancen para el
   *  área. El override manual (r.fluyen) se retiró de la tabla y se ignora aquí. */
  const rams: RamalCalc[] = red.ramales.map((r, i) => {
    const dib = num(r.dib);
    /* fluyen = los que fluyen DEL DIBUJO (rociadores con flujo; el extractor excluye los NF).
     *  La columna DIBUJADOS (r.dib) cuenta TODOS los dibujados, incluidos los NF. */
    const fl = Math.max(0, num(r.fluDib) ?? num(r.dib) ?? 0);
    const auto = true;
    return {
      r,
      i,
      id: 'RM' + (i + 1),
      nombre: r.nombre || `Ramal ${i + 1}`,
      dib,
      fl,
      auto,
      n0: 0,
      n1: 0,
      brazo: null,
    };
  });
  let k = 0;
  rams.forEach((x) => {
    x.n0 = k + 1;
    k += x.fl;
    x.n1 = k;
  });
  const nodes: Record<string, NudoCalc> = {},
    node = (nm: string): NudoCalc =>
      (nodes[nm] = nodes[nm] || { nombre: nm, inflows: [], out: null });
  /* Nombre VISIBLE de un nudo en los mensajes: el nombre propio que el usuario definió en
   * el dibujo (registro `def`/`nombre`), no la clave automática interna (E, C…) — en el
   * plano no hay ningún nodo E si él solo definió A, B, C, D (ped. usuario 2026-12-10).
   * Sin registro definido cae a la clave, como en redes manuales/legado. */
  const nombreNudoVisible = (clave: string): string => {
    const reg = red.nodos?.[clave];
    return reg?.def === true && reg.nombre ? String(reg.nombre) : clave;
  };
  /* Nombre VISIBLE del ramal en los mensajes: la etiqueta del trazo en el dibujo (segmento
   * tras el «|» de `planId|idTrazo`, sufijos de sección retirados) — RRCI1, no el R1 interno
   * del extractor (ped. usuario 2026-12-09). Sin etiqueta derivable (pieza de tronco
   * `t1:A-D`, fila manual) cae al nombre de la fila. */
  const nombreVisibleDe = (x: RamalCalc): string => {
    const id = String((x.r as { id?: unknown }).id || '');
    const seg = id.includes('|') ? id.slice(id.indexOf('|') + 1) : '';
    const limpio = seg
      .replace(/#s\d+[rt]$/, '')
      .replace(/#sendt$/, '')
      .replace(/#\d+$/, '');
    return /^[A-Za-z][A-Za-z0-9_-]*\d$/.test(limpio) ? limpio : x.nombre;
  };
  const conduccionesConRociadores: TramoCalc[] = [];
  rams.forEach((x) => {
    if (x.fl <= 0) return;
    if (porNudo || (!x.r.mat && red!.mat)) {
      const zr = num(x.r.zr) ?? zRam;
      x.rEff = Object.assign({}, x.r, {
        mat: x.r.mat || red!.mat,
        zr,
        zc: porNudo ? zNode(String(x.r.con || '').trim()) : x.r.zc,
      });
    }
    const con = String(x.r.con || '').trim();
    const desde = x.r.nudoEntrada?.trim();
    if (desde && con) {
      conduccionesConRociadores.push({
        t: x.r,
        i: (red!.tramos?.length ?? 0) + conduccionesConRociadores.length,
        de: desde,
        a: con,
        ramal: x,
      });
      return;
    }
    const c = calcRamal(x, ro, ctx);
    x.rows = c.rows;
    x.res = c.res;
    if (!con) {
      // Fila exportada sin conexión resuelta: no puede calcularse, pero NO invalida el resto
      // del piso. El aviso se muestra sin tumbar la tipología.
      avisos.push(`${nombreVisibleDe(x)}: falta el nudo de conexión.`);
      return;
    }
    if (x.brazo !== null && x.brazo < 0) {
      errs.push(
        `${nombreVisibleDe(x)}: la L del ramal (${num(x.r.Lr)} m) no alcanza para ${x.fl} rociadores con flujo a ${(num(x.r.S) || ro.S).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m. Revise la longitud o los rociadores que fluyen.`,
      );
      x.res!.valid = false;
      return;
    }
    if (x.res!.valid) node(con).inflows.push({ tipo: 'ramal', x, P: x.res!.Pend, Q: x.res!.Qend });
    else {
      let bad: { err?: string } | undefined;
      for (const o of x.res!.rows) {
        if (!o.ok) {
          bad = o;
          break;
        }
      }
      errs.push(`${nombreVisibleDe(x)}: datos incompletos (${(bad || {}).err || 'revise'}).`);
    }
  });
  const tramos: TramoCalc[] = (red.tramos || []).map((t, i) => ({
    t,
    i,
    de: String(t.de || '').trim(),
    a: String(t.a || '').trim(),
  }));
  tramos.push(...conduccionesConRociadores);
  tramos.forEach((y) => {
    // Sección entre intersecciones fuera de la red principal: sale en la tabla con su
    // info del dibujo, sin cálculo y SIN aviso (ped. usuario: no importa que no toque
    // dos elementos de la red).
    if (y.t.sinConexion) return;
    if (!y.de || !y.a)
      // Tramo exportado sin contactos de red (huérfano del dibujo): sale en la tabla con su
      // info, pero no entra al árbol — aviso, no error que invalide el resto de la red.
      avisos.push(
        `Tramo ${y.t.nombre || `T${y.i + 1}`}: sin nudos de red; se exporta sin cálculo hidráulico.`,
      );
    else {
      /* out conserva la ÚLTIMA salida para los chequeos históricos; `outs` guarda TODAS
       * (un nudo puede tener varias salidas válidas — la red se ramifica). */
      (node(y.de).outs ||= []).push(y);
      node(y.de).out = y;
      node(y.a);
    }
  });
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

  const solve = (nd: NudoCalc, pMin = -Infinity): boolean => {
    if (!nd.inflows.length) return false;
    nd.P = Math.max(pMin, ...nd.inflows.map((f) => f.P));
    nd.inflows.forEach((f) => {
      f.Qb = f.Q * Math.sqrt(nd.P! / f.P);
    });
    nd.Q = nd.inflows.reduce((a, f) => a + (f.Qb as number), 0);
    nd.gov = nd.inflows.reduce((a, f) => (f.P > a.P ? f : a));
    nd.solved = true;
    return true;
  };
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
  const rt = root ? node(root) : null;
  const salidasRaiz = rt ? (rt.outs?.length ? rt.outs : rt.out ? [rt.out] : []) : [];
  if (salidasRaiz.length)
    errs.push(
      `La derivación ${nombreNudoVisible(root)} tiene ${salidasRaiz.length > 1 ? 'tramos' : 'un tramo'} de salida (${salidasRaiz.map((y) => `${nombreNudoVisible(root)} → ${nombreNudoVisible(y.a)}`).join(', ')}): la red del piso termina en ${nombreNudoVisible(root)}. Elimine ${salidasRaiz.length > 1 ? 'esos tramos' : 'ese tramo'} o elija otra derivación.`,
    );
  /* La derivación ya resuelta como nudo interior (un ramal o tramo con flujo llegó a ella)
   * cuenta como alimentada: no se re-solve ni se avisa «ningún ramal llega». */
  if (rt && !rt.solved && !solve(rt))
    errs.push(`Ningún ramal llega al nudo ${nombreNudoVisible(root)}.`);
  /* Equilibrio: presión real en cada nudo y caudal real de cada aporte */
  const push = (nd: NudoCalc, P: number): void => {
    nd.Peq = P;
    nd.inflows.forEach((f: Inflow) => {
      const fac = Math.sqrt(P / f.P);
      if (f.tipo === 'ramal') {
        f.x.Qeq = f.Q * fac;
        f.x.Peq = P;
      } else {
        f.y.Qeq = f.Q * fac;
        const up = node(f.y.de);
        if (f.y.ramal) {
          f.y.ramal.Qeq = (f.Q - (up.Q ?? 0)) * fac;
          f.y.ramal.Peq = P;
        }
        if (up.solved) push(up, up.P! * fac * fac);
      }
    });
  };
  if (rt && rt.solved) push(rt, rt.P!);
  const conn = rams.filter((x) => x.res && x.Qeq !== undefined);
  return {
    rams,
    tramos,
    nodes,
    root,
    rt,
    errs,
    avisos,
    Nop: conn.reduce((a, x) => a + x.fl, 0),
    dibTot: rams.reduce((a, x) => a + (x.dib || 0), 0),
    flTot: rams.reduce((a, x) => a + x.fl, 0),
    desc: `${rams.filter((x) => x.fl > 0).length} ramales con flujo (${rams
      .filter((x) => x.fl > 0)
      .map((x) => x.fl)
      .join(' + ')}) hacia el nudo ${root ? nombreNudoVisible(root) : '?'}`,
  };
}
