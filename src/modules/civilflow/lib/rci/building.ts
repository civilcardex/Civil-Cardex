/**
 * Edificio: agrupa los pisos en tipologías (clasificar) y calcula una red por tipología
 * (edificio), generando la ruta del montante NFPA 14 (standpipe) desde la derivación de cada
 * piso hasta la brida de la bomba, más la ruta de gabinetes. Ej: los 3 pisos del ejemplo
 * comparten criterios y planta → una sola tipología T1 con representativo P3 (el más alto).
 */
import {
  NOM,
  PIPES,
  RCI_STANDPIPE_MIN,
  RCI_STANDPIPE_DEFAULT,
  canonicalRciPipeMaterial,
} from './tables';
import { isSi, num, route, suggestDn } from './hydraulics';
import { computeRed } from './network';
import type {
  CalcCtx,
  Criterios,
  Edificio,
  MontCfg,
  PisoOut,
  PisoRow,
  PisoRowF,
  RciState,
  Tips,
  TipCalc,
  Tipologia,
  TuberiaRow,
} from './types';

export { clasificar } from './floorTypology';

/** Calcula el edificio completo: una red por tipología en su planta, la ruta del montante por
 *  piso (derivación → base → cuarto de bombas) y la ruta de gabinetes del montante. No muta
 *  nada fuera de su resultado; quien llama lo adjunta a R.edif. */
export function edificio(
  st: RciState,
  roc: Criterios,
  ctx: CalcCtx,
  tips: Tips | undefined,
  QreqSP: number,
): Edificio {
  const M: MontCfg = Object.assign(
    { mat: '', dn: RCI_STANDPIPE_DEFAULT, hS: 1.2, hD: 2.5, zBase: 0, holgura: 0, cuarto: [] },
    st.mont || {},
  );
  M.mat = canonicalRciPipeMaterial(M.mat);
  const P = st.pisos || {
      zBomba: 0,
      activa: '',
      rep: {},
      estado: {},
      gen: { sot: 0, pis: 10, h: 3, hs: 3, z1: 0 },
      rows: [],
    },
    zB = num(P.zBomba) ?? 0;
  const hasRows = P.rows.length > 0 && tips && tips.groups;
  const spOn = isSi(st.local.exigeSP);
  const baseRows: (PisoRow | Pick<PisoRow, 'nombre' | 'npt' | 'salida'>)[] = P.rows.length
    ? P.rows
    : [
        {
          nombre: 'Piso',
          npt: 0,
          salida: spOn
            ? st.sp.clase === 'Clase II'
              ? '1½"'
              : st.sp.clase === 'Clase I'
                ? '2½"'
                : '2½" + 1½"'
            : 'Ninguna',
        },
      ];
  const floors: PisoRowF[] = baseRows.map((p, i) => ({
    i,
    nombre: String(p.nombre || `Piso ${i + 1}`),
    npt: num(p.npt),
    salida: (p as PisoRow).salida || 'Ninguna',
    sinRoc: (p as PisoRow).riesgo === 'Sin rociadores',
    vreg: (p as PisoRow).vreg || 'auto',
    vrp: (p as PisoRow).vrp || 'auto',
  }));
  const groups: Tipologia[] = hasRows
    ? tips!.groups
    : [
        {
          id: 'T1',
          key: null,
          pisos: [0],
          mixed: [],
          base: 0,
          auto: true,
          highest: 0,
          rep: 0,
          roc,
          hts: [],
          enEntradas: true,
          planta: 'A',
          sistema: st.clas.sistema,
          riesgo: st.clas.riesgo,
        },
      ];
  const activeId = (
    groups.find((g) => g.id === (tips && tips.activeId)) ||
    groups[0] || { id: 'T1' }
  ).id;
  const typ: Record<string, TipCalc> = {};
  groups.forEach((g) => {
    const red = (st.redes || {})[g.planta];
    /* Criterios SIEMPRE del piso base de la tipología (ped. plan 2026-11-27): la activa ya no
     * toma prestados los globales de Entradas, así su resultado no cambia al seleccionarla y
     * los campos vacíos heredan de la configuración del proyecto (no de la tipología anterior). */
    const rocT = g.roc || roc,
      /* Riesgo se clasifica por piso: incluso la tipología activa debe conservar el de su
       * representante, para que sus cálculos y verificaciones reaccionen al cambio en Pisos. */
      riesgo = g.riesgo || st.clas.riesgo;
    if (!red) {
      typ[g.id] = { g, pend: true, ok: false, roc: rocT, riesgo };
      return;
    }
    const cx: CalcCtx = Object.assign({}, ctx, {
      hD: num(M.hD) ?? 2.5,
      K: rocT.K,
      Pmin: rocT.Pmin,
      /* El sistema también sale del piso base (vacío = configuración del proyecto), igual que
       * los criterios: seleccionar la tipología no puede cambiar su hidráulica. */
      sistema: g.sistema || ctx.sistema,
      branches: {},
    });
    const raiz = String(red.raiz || 'D').trim() || 'D';
    const rd = computeRed(red, raiz, rocT, cx);
    /* Tramo y ramal que aterrizan en la derivación: primer match, como el .find del HTML. */
    let tin: TuberiaRow | undefined, rin: TuberiaRow | undefined;
    for (const t of red.tramos || []) {
      if (String(t.a || '').trim() === raiz) {
        tin = t;
        break;
      }
    }
    for (const r of red.ramales || []) {
      if (String(r.con || '').trim() === raiz) {
        rin = r;
        break;
      }
    }
    const hD = red.nodos
      ? (num((red.nodos[raiz] || {}).z) ?? null)
      : tin
        ? num(tin.zf)
        : rin
          ? (num(rin.zc) ?? num(rin.zr))
          : null;
    const ok = !!(rd.rt && rd.rt.solved && !rd.errs.length);
    typ[g.id] = {
      g,
      rd,
      ok,
      P: ok ? (rd.rt!.P as number) : null,
      Q: ok ? (rd.rt!.Q as number) : null,
      hD,
      roc: rocT,
      riesgo,
    };
  });
  const tipOf: Record<number, string | undefined> = {};
  groups.forEach((g) =>
    (g.pisos || []).forEach((i) => {
      tipOf[i] = g.id;
    }),
  );
  const zBase = num(M.zBase) ?? 0,
    hS = num(M.hS) ?? 1.2,
    hDdef = num(M.hD) ?? 2.5;
  const qMax = Math.max(
    1,
    ...Object.values(typ)
      .filter((t) => t.ok)
      .map((t) => t.Q || 0),
    spOn ? QreqSP : 0,
  );
  let dnM = M.dn || RCI_STANDPIPE_DEFAULT;
  /* Un Ø de montante <4″ guardado (sembrado del dibujo) no es opción: cae a auto, que
   * luego aplica el mínimo de norma (ped. usuario 2026-12-10). */
  if (dnM !== 'auto' && (PIPES[M.mat]?.[dnM]?.inch ?? 0) < RCI_STANDPIPE_MIN) dnM = 'auto';
  if (dnM === 'auto') {
    const candidato = suggestDn(qMax, M.mat, ctx.Vmax);
    const minIn = Math.max(
      RCI_STANDPIPE_MIN,
      spOn ? (num(st.sp.diam) ?? RCI_STANDPIPE_MIN) : RCI_STANDPIPE_MIN,
    );
    const tamanos = PIPES[M.mat];
    const requerido = Math.max(minIn, tamanos?.[candidato]?.inch ?? 0);
    dnM = NOM.find((n) => (tamanos?.[n]?.inch ?? 0) >= requerido) ?? '';
  }
  const cuarto: TuberiaRow[] = (M.cuarto || []).map((r) => Object.assign({}, r));
  const pf: PisoOut[] = floors.map((f) => {
    const tId = tipOf[f.i],
      t = tId ? typ[tId] : null;
    const base = f.npt === null ? null : f.npt - zB;
    const hD = t && t.hD !== null && t.hD !== undefined ? t.hD : hDdef;
    const o: PisoOut = {
      f,
      tId,
      t,
      zT: base === null ? null : base + hD,
      zS: base === null ? null : base + hS,
    };
    if (t && t.ok && o.zT !== null) {
      o.rows = [
        {
          ni: 'D ' + f.nombre,
          nf: 'Base',
          mat: M.mat,
          dn: dnM,
          L: Math.abs(o.zT - zBase),
          zi: o.zT,
          zf: zBase,
        },
        ...cuarto,
      ];
      o.res = route(o.rows, t.P as number, t.Q as number, ctx, 'alim');
      o.Preq = t.P as number;
      o.Q = t.Q as number;
    }
    return o;
  });
  let gabRows: TuberiaRow[] = [];
  /* Outlets: el piso con SALIDA marcada — el desplegable de Tipologías es editable de nuevo
     (ped. usuario) y el extractor la propone 'Sí' donde hay GAB dibujado. Cota de salida =
     npt − zB + hS, como siempre. Sin salidas → tabla vacía, nada fabricado. */
  const outs = pf
    .filter((o) => o.f.salida && o.f.salida !== 'Ninguna' && o.zS !== null)
    .sort((a, b) => (b.zS as number) - (a.zS as number));
  if (outs.length) {
    const cl2 = st.sp.clase === 'Clase II',
      qo = cl2 ? 100 : 250,
      nfl = cl2 ? 1 : 2;
    outs.forEach((o, k) => {
      const nx = outs[k + 1],
        zf = nx ? nx.zS : zBase;
      gabRows.push({
        ni: 'Gab ' + o.f.nombre,
        nf: nx ? 'Gab ' + nx.f.nombre : 'Base',
        salida: k < nfl,
        qFijo: k < nfl ? qo : '',
        mat: M.mat,
        dn: dnM,
        L: Math.abs((o.zS as number) - (zf as number)),
        zi: o.zS as number,
        zf: zf as number,
      });
    });
    const extra = Math.max(0, QreqSP - Math.min(nfl, outs.length) * qo);
    gabRows = gabRows.concat(
      cuarto.map((r, k) =>
        Object.assign({}, r, {
          /* Ø del cuarto <4″ guardado → al mínimo de diseño (sin opciones <4″, ped. usuario). */
          dn:
            !r.dn || r.dn === 'auto'
              ? r.dn || 'auto'
              : (PIPES[canonicalRciPipeMaterial(String(r.mat || ''))]?.[String(r.dn)]?.inch ?? 0) >=
                  RCI_STANDPIPE_MIN
                ? r.dn
                : RCI_STANDPIPE_DEFAULT,
          salida: false,
          qFijo: '',
          qExtra: k === 0 && extra > 0 ? extra : 0,
        }),
      ),
    );
  }
  const qRocMax = Math.max(0, ...pf.filter((o) => o.res && o.res.valid).map((o) => o.Q || 0));
  /* Montantes: estructura preparada para varios (llegarán desde PLANO). Hoy se calcula una sola ruta, la del primero;
     los adicionales solo suman caudal (sp.num, 250 gpm c/u). */
  const montantes =
    st.montantes && st.montantes.length
      ? st.montantes
      : [{ id: 'M1', nombre: 'Montante 1', pisos: [] }];
  return {
    M,
    zB,
    zBase,
    hS,
    floors,
    groups,
    typ,
    activeId,
    active: typ[activeId],
    pf,
    outs,
    gabRows,
    dnM,
    qMax,
    qRocMax,
    cuarto,
    montantes,
    mont: montantes[0],
  };
}

/** Número EFECTIVO de montantes (ped. usuario: lo manda el dibujo): códigos distintos de los
 *  montantes rci (Red Contra Incendio) extraídos (st.montantes, un código por montante vertical aunque cruce pisos);
 *  sin dibujo cae al amarillo sp.num. Ej: 2 montantes dibujados → 2 (500+250 gpm de demanda). */
export function numMontantesDibujados(st: RciState): number {
  const codigos = new Set<string>();
  for (const m of st.montantes || []) codigos.add(m.nombre || m.id);
  return codigos.size || num(st.sp.num) || 1;
}
