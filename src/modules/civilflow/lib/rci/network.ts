/**
 * Red del piso por ramales y nudos (árbol): cada ramal es una unidad de un solo diámetro, sus
 * rociadores que fluyen se calculan nudo a nudo desde la punta y en cada nudo gobierna la mayor
 * presión requerida; los demás aportes se equilibran con su K equivalente (Q = K·√P).
 * Ej: en el nudo A del ejemplo gobierna R1 con 20.29 psi y R2 se equilibra a esa presión.
 */
import { canonicalRciPipeMaterial, NOM, PIPES, RCI_MATERIAL_DEFECTO } from './tables';
import { num, route, suggestDn } from './hydraulics';
import { fmtEs } from './fmtEs';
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
import { recorrerTramos } from './networkTraversal';
export { recorrerTramos };

/** Calcula un ramal: rociadores con q = K·√P y todos los accesorios del ramal en el brazo.
 *  Fórmula del archivo CIVILFLOW_RCI_v1.7.82 (tooltip «El brazo se calcula: L ramal −
 *  (fluyen − 1)·S»): segmentos intermedios a S parejo y último segmento = brazo. Sin
 *  geometría real del dibujo en el walk (posDib ya no participa; ped. usuario 2026-12-15).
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
  const Lr = num(r.Lr);
  /* Posiciones dibujadas (solo conducción pura y arranque de entrada; el walk va a S parejo). */
  const posDib = Array.isArray((x.rEff || x.r).posDib)
    ? ((x.rEff || x.r).posDib as number[])
    : null;
  /* Arranque de entrada (nudoEntrada → primer rociador que fluye): su fila ya lleva esa
   *  longitud dibujada; el brazo de fórmula HTML se mide desde ese primer rociador para
   *  no contarla dos veces en la ruta. */
  const entradaStretch =
    entrada && posDib && posDib.length > 0 && Number.isFinite(posDib[0]) ? posDib[0] : 0;
  const brazo = Lr !== null ? Lr - entradaStretch - (n - 1) * S : num(r.brazo);
  const posConDib = (x.rEff || x.r).posConDib;
  /* Sin walk por posDib (fórmula HTML): segmentos a S parejo; posDib solo alimenta la
   *  conducción pura (n = 0) y el arranque de entrada. */
  /* Conducción pura (sin rociadores que fluyen, n = 0): el ramal eslabona dos nudos y su única
   *  fila lleva la longitud completa — posConDib (posición de la conexión en el dibujo) si la
   *  geometría es coherente (sin posiciones de rociador) y, si no, la Lr (longitud del ramal
   *  punta→conexión, la misma que el extractor guardó como longitud dibujada). El brazo
   *  Lr − (n−1)·S no aplica con n = 0: sumaría una separación de más. */
  const dibPuraOk =
    n === 0 &&
    !!posDib &&
    posDib.length === 0 &&
    typeof posConDib === 'number' &&
    Number.isFinite(posConDib) &&
    posConDib >= 0;
  const lonPura: number | '' =
    n !== 0
      ? ''
      : dibPuraOk
        ? (posConDib as number)
        : Lr !== null && Lr >= 0
          ? Lr
          : (num(r.brazo) ?? '');
  x.brazo = n === 0 && lonPura !== '' ? lonPura : brazo;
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
              L: brazo === null ? '' : brazo,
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
              L: S,
              zi: zr,
              zf: zr,
            },
      );
    }
    if (n === 0) {
      /* Conducción pura: la única fila va de la entrada a `con` con la longitud real y todos
       *  los accesorios del ramal (como la última fila de un ramal con rociadores); el caudal
       *  recibido (Q0) la atraviesa sin sumar rociadores. */
      rows.push({
        ni: entrada?.nudo || String(r.nudoEntrada || '').trim() || '—',
        nf: con,
        mat,
        dn,
        L: lonPura,
        c45: r.c45,
        c90: r.c90,
        clr: r.clr,
        tee: r.tee,
        mar: r.mar,
        comp: r.comp,
        ret: r.ret,
        esp: r.esp,
        leqOtros: r.leqOtros,
        zi: entrada?.z ?? zr,
        zf: zc,
      });
    } else if (entrada) {
      rows.unshift({
        ni: entrada.nudo,
        nf: String(x.n0),
        mat,
        dn,
        L: entradaStretch,
        zi: entrada.z,
        zf: zr,
      });
    }
    return rows;
  };
  const sizes = NOM.filter((d) => PIPES[mat] && PIPES[mat][d] && PIPES[mat][d].inch >= 1);
  const Q0 = entrada?.Q ?? 0;
  const P0 = entrada?.P ?? ro.Prem;
  /* Derivación al gabinete/montante: SIEMPRE el Ø de la sección del montante de su piso
   * (ctx.dnMontante), sin subida por Vmax — el montante manda sobre el ramal de llegada. */
  const dnForzado =
    r.derivFinal && ctx.dnMontante && PIPES[mat]?.[ctx.dnMontante] ? ctx.dnMontante : undefined;
  let dn =
    dnForzado ?? (r.dn && r.dn !== 'auto' ? r.dn : suggestDn(Q0 + n * ro.Q1 * 1.1, mat, ctx.Vmax));
  let rows = build(dn),
    res = route(rows, P0, Q0, ctx, 'ramal');
  if (!dnForzado && (!r.dn || r.dn === 'auto')) {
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
    const con = String(x.r.con || '').trim();
    const desde = x.r.nudoEntrada?.trim();
    /* Eslabón entre dos nudos definidos (ped. usuario: conectados por otros ramales): su
     * conducción cuenta aunque no tenga rociadores propios — sin ella el nudo remoto quedaba
     * como rama muerta aunque el dibujo lo conecta a la red por este ramal. */
    if (desde && con && desde !== con) {
      if (porNudo || (!x.r.mat && red!.mat)) {
        const zr = num(x.r.zr) ?? zRam;
        x.rEff = Object.assign({}, x.r, {
          mat: x.r.mat || red!.mat,
          zr,
          zc: porNudo ? zNode(con) : x.r.zc,
        });
      }
      conduccionesConRociadores.push({
        t: x.r,
        i: (red!.tramos?.length ?? 0) + conduccionesConRociadores.length,
        de: desde,
        a: con,
        ramal: x,
      });
      return;
    }
    if (x.fl <= 0) return;
    if (porNudo || (!x.r.mat && red!.mat)) {
      const zr = num(x.r.zr) ?? zRam;
      x.rEff = Object.assign({}, x.r, {
        mat: x.r.mat || red!.mat,
        zr,
        zc: porNudo ? zNode(String(x.r.con || '').trim()) : x.r.zc,
      });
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

  recorrerTramos({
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
  });
  const rt = root ? node(root) : null;
  const salidasRaiz = rt ? (rt.outs?.length ? rt.outs : rt.out ? [rt.out] : []) : [];
  if (salidasRaiz.length)
    errs.push(
      `La derivación ${nombreNudoVisible(root)} tiene ${salidasRaiz.length > 1 ? 'tramos' : 'un tramo'} de salida (${salidasRaiz.map((y) => `${nombreNudoVisible(root)} → ${nombreNudoVisible(y.a)}`).join(', ')}): la red del piso termina en ${nombreNudoVisible(root)}. Elimine ${salidasRaiz.length > 1 ? 'esos tramos' : 'ese tramo'} o elija otra derivación.`,
    );
  /* La derivación ya resuelta como nudo interior (un ramal o tramo con flujo llegó a ella)
   * cuenta como alimentada: no se re-solve ni se avisa «ningún ramal llega». Si la raíz no es
   * un nudo DEFINIDO por el usuario no se nombra con su clave interna (un «nudo D» que en el
   * plano no existe, ped. usuario 2026-12-18): se dice «a la derivación». */
  if (rt && !rt.solved && !solve(rt)) {
    const regRaiz = red.nodos?.[root];
    const nombreRaiz = regRaiz?.def === true && regRaiz.nombre ? String(regRaiz.nombre) : null;
    errs.push(
      nombreRaiz
        ? `Ningún ramal llega al nudo ${nombreRaiz}.`
        : 'Ningún ramal llega a la derivación.',
    );
  }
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
  /* Ø digitado diminuto: la velocidad absurda no invalida el cálculo, pero explica presiones
   * y caudales equilibrados disparados aguas arriba (ped. usuario: derivación a 6523 psi por
   * un ramal gobernante con Ø forzado). Se avisa NOMBRANDO al culpable. */
  for (const x of rams) {
    const res = x.res;
    if (
      res?.valid &&
      res.Vmax !== undefined &&
      res.Vmax > 2 * ctx.Vmax &&
      x.r.dn &&
      x.r.dn !== 'auto'
    )
      avisos.push(
        `${nombreVisibleDe(x)}: velocidad ${fmtEs(res.Vmax)} m/s con Ø ${res.dn} digitado (criterio ${fmtEs(ctx.Vmax)} m/s): déjelo en Auto o suba el diámetro — dispara la presión equilibrada de su nudo y de la derivación.`,
      );
  }
  for (const y of tramos) {
    const v0 = (y.res?.rows?.[0] as { V?: number } | undefined)?.V;
    if (y.res?.valid && v0 !== undefined && v0 > 2 * ctx.Vmax && y.t.dn && y.t.dn !== 'auto')
      avisos.push(
        `Tramo ${y.t.nombre || `T${y.i + 1}`}: velocidad ${fmtEs(v0)} m/s con Ø ${y.t.dn} digitado (criterio ${fmtEs(ctx.Vmax)} m/s): déjelo en Auto o suba el diámetro — dispara la presión de la derivación.`,
      );
  }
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
