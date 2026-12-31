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
import { claveTramoRuta, isSi, num, route, suggestDn } from './hydraulics';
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
  SeccionMontantePiso,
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
    planId: String((p as PisoRow).planId || ''),
    montanteId: (p as PisoRow).montanteId,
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
  /* Sección del montante POR PISO (Fase 2): el Ø efectivo de una fila es el del montante
   * asociado al piso de su nudo inicial. Match por nombre de piso (o planId si la sección no
   * trae nombre); con montanteId explícito en el piso manda ese vínculo. Si hay DOS montantes
   * candidatos sin vínculo explícito → ambigua: NO se elige el primero, cae al global dnM. */
  const conteoPlan = new Map<string, number>();
  for (const f of floors)
    if (f.planId) conteoPlan.set(f.planId, (conteoPlan.get(f.planId) || 0) + 1);
  const secciones: SeccionMontantePiso[] = st.seccionesMontante || [];
  const seccionCrudaDe = (f: PisoRowF): SeccionMontantePiso | undefined => {
    let cand = secciones.filter((s) =>
      s.piso ? s.piso === f.nombre : f.planId ? s.planId === f.planId : false,
    );
    if (f.montanteId) cand = cand.filter((s) => (s.montanteId || '') === f.montanteId);
    if (!cand.length) return undefined;
    if (new Set(cand.map((s) => s.montanteId || '')).size > 1) return undefined;
    return cand[0];
  };
  const seccionDe = (
    f: PisoRowF,
  ): { mat: string; dn: string; dnNominal: string; cruda?: SeccionMontantePiso } => {
    const cruda = seccionCrudaDe(f);
    const mat = (cruda?.material && canonicalRciPipeMaterial(cruda.material)) || M.mat;
    const concreto =
      cruda?.modo === 'manual'
        ? cruda.dnNominal || cruda.dnResuelto
        : cruda?.dnResuelto || cruda?.dnNominal;
    const dn = concreto && concreto !== 'auto' && PIPES[mat]?.[concreto] ? concreto : dnM;
    /* Modo visible del desplegable de Gabinetes: 'auto' manda aunque el Ø efectivo sea el
     * global resuelto (dnM); sin sección cruda manda el Ø global digitado en Montantes. */
    const dnNominal = cruda
      ? cruda.modo === 'manual'
        ? dn
        : 'auto'
      : M.dn && M.dn !== 'auto'
        ? dnM
        : 'auto';
    return { mat, dn, dnNominal, cruda };
  };
  /* Segunda pasada: el ramal final de derivación (el que llega al gabinete/montante de cada
   * piso) toma SIEMPRE el Ø efectivo de la sección del montante de su piso base, y sus pérdidas
   * alimentan P/Q de la tipología (ped. usuario 2026-12-30). dnM/secciones quedan de la primera
   * pasada (sin realimentar: una sola corrección). */
  groups.forEach((g) => {
    const t0 = typ[g.id];
    if (!t0?.rd) return;
    const red2 = (st.redes || {})[g.planta];
    if (!red2) return;
    const rocT2 = g.roc || roc;
    const cx2: CalcCtx = Object.assign({}, ctx, {
      hD: num(M.hD) ?? 2.5,
      K: rocT2.K,
      Pmin: rocT2.Pmin,
      sistema: g.sistema || ctx.sistema,
      branches: {},
      dnMontante: seccionDe(floors[g.base]).dn || undefined,
    });
    const raiz2 = String(red2.raiz || 'D').trim() || 'D';
    const rd2 = computeRed(red2, raiz2, rocT2, cx2);
    const ok2 = !!(rd2.rt && rd2.rt.solved && !rd2.errs.length);
    typ[g.id] = {
      ...t0,
      rd: rd2,
      ok: ok2,
      P: ok2 ? (rd2.rt!.P as number) : null,
      Q: ok2 ? (rd2.rt!.Q as number) : null,
    };
  });
  /* Identidad estable de un nudo de piso para ajustesLeqRuta: planId si es ÚNICO entre pisos;
   * si varios pisos comparten planId (ejemplo 'A'), desempata el nombre del piso. */
  const idNudoPiso = (f: PisoRowF): string =>
    f.planId && conteoPlan.get(f.planId) === 1 ? `plan:${f.planId}` : `piso:${f.nombre}`;
  const montRutaId =
    (st.montantes && st.montantes[0]?.id) ||
    [...floors].map((f) => seccionCrudaDe(f)?.montanteId).find(Boolean) ||
    'M1';
  const ajustesLeq: Record<string, number> = st.ajustesLeqRuta || {};
  /** Clave del nudo del piso (montante + piso): identifica la sección real del montante que se
   *  edita desde la tabla y que vive en el dibujo. */
  const claveDnDe = (f: PisoRowF): string => `${montRutaId}|${idNudoPiso(f)}`;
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
      const secDe = seccionDe(f);
      o.rows = [
        {
          ni: 'D ' + f.nombre,
          nf: 'Base',
          mat: secDe.mat,
          dn: secDe.dn,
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
  /* Outlets: el piso con SALIDA marcada. Cota de salida = npt − zB + hS, como siempre.
   * Sin salidas → tabla vacía, nada fabricado. El Ø de cada fila es el de la sección del piso
   * de su nudo inicial; si entre dos salidas cambia la sección (piso intermedio sin salida),
   * la ruta se descompone SOLO en ese cambio real (nudo «Cambio», sin salida ficticia). */
  const conSalida = (o: PisoOut): boolean => !!o.f.salida && o.f.salida !== 'Ninguna';
  const outs = pf
    .filter((o) => conSalida(o) && o.zS !== null)
    .sort((a, b) => (b.zS as number) - (a.zS as number));
  /* Piso con salida pero sin cota (NPT faltante): no desaparece — fila incompleta visible */
  const outsSinCota = pf.filter((o) => conSalida(o) && o.zS === null);
  interface NodoRuta {
    f: PisoRowF;
    z: number;
    id: string;
    etiqueta: string;
  }
  if (outs.length || outsSinCota.length) {
    const cl2 = st.sp.clase === 'Clase II',
      qo = cl2 ? 100 : 250,
      nfl = cl2 ? 1 : 2;
    const niveles = pf
      .filter((o) => o.zS !== null)
      .sort((a, b) => (b.zS as number) - (a.zS as number));
    outs.forEach((o, k) => {
      const nx = outs[k + 1],
        zFin = (nx ? nx.zS : zBase) as number,
        ini: NodoRuta = {
          f: o.f,
          z: o.zS as number,
          id: `gab:${idNudoPiso(o.f)}`,
          etiqueta: 'Gab ' + o.f.nombre,
        };
      const nodos: NodoRuta[] = [ini];
      let cur = seccionDe(o.f);
      const lo = Math.min(ini.z, zFin),
        hi = Math.max(ini.z, zFin);
      for (const m of niveles) {
        const mz = m.zS as number;
        if (mz <= lo || mz >= hi) continue;
        const sec = seccionDe(m.f);
        if (sec.dn !== cur.dn || sec.mat !== cur.mat) {
          nodos.push({
            f: m.f,
            z: mz,
            id: `cambio:${idNudoPiso(m.f)}`,
            etiqueta: 'Cambio ' + m.f.nombre,
          });
          cur = sec;
        }
      }
      nodos.push(
        nx
          ? {
              f: nx.f,
              z: nx.zS as number,
              id: `gab:${idNudoPiso(nx.f)}`,
              etiqueta: 'Gab ' + nx.f.nombre,
            }
          : { f: o.f, z: zBase, id: 'base', etiqueta: 'Base' },
      );
      for (let j = 0; j < nodos.length - 1; j++) {
        const a = nodos[j],
          b = nodos[j + 1],
          sec = seccionDe(a.f),
          clave = claveTramoRuta(montRutaId, a.id, b.id);
        const claveDn = claveDnDe(a.f);
        gabRows.push({
          ni: a.etiqueta,
          nf: b.etiqueta,
          /* El aporte de la salida nace SOLO en la primera sub-fila que nace en el gabinete. */
          salida: j === 0 && k < nfl,
          qFijo: j === 0 && k < nfl ? qo : '',
          mat: sec.mat,
          dn: sec.dn,
          dnNominal: sec.dnNominal,
          dnKey: claveDn,
          L: Math.abs(a.z - b.z),
          zi: a.z,
          zf: b.z,
          vertGab: true,
          rutaId: clave,
          /* Ajuste manual por identidad física; clave huérfana (tramo desaparecido) no aplica. */
          ...(clave in ajustesLeq ? { leqManual: ajustesLeq[clave] } : {}),
        });
      }
    });
    for (const o of outsSinCota) {
      const sec = seccionDe(o.f);
      const claveDn = claveDnDe(o.f);
      gabRows.push({
        ni: 'Gab ' + o.f.nombre,
        nf: 'Sin cota',
        salida: false,
        qFijo: '',
        mat: sec.mat,
        dn: sec.dn,
        dnNominal: sec.dnNominal,
        dnKey: claveDn,
        rutaId: claveTramoRuta(montRutaId, `gab:${idNudoPiso(o.f)}`, 'sin-cota'),
      });
    }
    const extra = Math.max(0, QreqSP - Math.min(nfl, outs.length) * qo);
    gabRows = gabRows.concat(
      cuarto.map((r, k) => {
        const copia = Object.assign({}, r, {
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
        });
        copia.dnNominal = copia.dn;
        delete copia.vertGab;
        delete copia.rutaId;
        return copia;
      }),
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
    outsSinCota,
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
