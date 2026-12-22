/**
 * Bomba principal (NFPA 20), perfil de presiones por piso, siamesa (conexión de bomberos,
 * NFPA 14) y tanque (NFPA 22). La curva de la bomba es la parábola por los tres puntos de
 * NFPA 20: churn (caudal cero), nominal y 65 % al 150 %. Ej: el ejemplo cierra con 500 gpm a
 * 141 psi, churn 169.2 psi y tanque de 56.78 m³.
 */
import {
  GPM_M3S,
  LEQ,
  MOT,
  P20,
  PSI_M,
  PIPES,
  PV,
  RCI_MATERIAL_DEFECTO,
  RCI_STANDPIPE_DEFAULT,
  canonicalRciPipeMaterial,
  cfOf,
  type HzEntry,
} from './tables';
import { cOf, isSi, num, pfUnit, route } from './hydraulics';
import { resolverVrp } from './vrp';
import type {
  BombaResult,
  CalcCtx,
  Demanda,
  Edificio,
  PisoOut,
  RouteResult,
  RciResult,
  RciState,
  SiaResult,
  TanqueResult,
  TuberiaRow,
} from './types';

/** Interpola la curva de vapor/agua (PV) a la temperatura T (°C): presión de vapor pv (psi) y
 *  densidad rho (kg/m³). Ej: interpPV(23.5).pv = 0.3065 psi para el NPSH del ejemplo. */
export function interpPV(T: number): { pv: number; rho: number } {
  let i = 0;
  while (i < PV.length - 2 && T >= PV[i + 1][0]) i++;
  const [t0, p0, d0] = PV[i],
    [t1, p1, d1] = PV[i + 1];
  const f = (T - t0) / (t1 - t0);
  return { pv: p0 + f * (p1 - p0), rho: d0 + f * (d1 - d0) };
}

/** Siamesa (conexión de bomberos, NFPA 14): el carro alimenta el montante sin la bomba del
 *  edificio; la presión requerida en las entradas sube por la tubería de la siamesa con sus
 *  accesorios y el desnivel. Ej: el ejemplo da 125.1 psi en las entradas con 500 gpm. */
export function siamesaCalc(st: RciState, R: RciResult, ctx: CalcCtx): SiaResult {
  const S: RciState['sia'] = Object.assign(
    {
      n: 1,
      entradas: 2,
      rosca: '',
      npt: 0,
      h: 0.75,
      mat: 'Acero SCH 10',
      dn: '4"',
      L: 6,
      c90: 2,
      tee: 1,
      chq: 1,
      cierre: 'No',
      drenaje: 'Sí',
      hidrante: '',
    },
    st.sia || {},
  );
  if (S.cierre === '') S.cierre = 'No';
  /* Los selectores de la siamesa nacen vacíos: un campo '' NO puede pisar el default del
   * cálculo (Object.assign copiaba '' encima). Sin esto el Ø por defecto de 4" no llegaba al
   * chequeo «tubería de 4" como mínimo» (salía PENDIENTE «Sin diámetro», ped. usuario). */
  if (!String(S.mat || '').trim()) S.mat = 'Acero SCH 10';
  if (!String(S.dn || '').trim()) S.dn = '4"';
  const E = R.edif,
    nOut = E.outs.length,
    /* Verticales por tramo (vertGab): con descomposición por cambio de sección ya no hay
     * una fila por salida; sin la marca (edificios armados a mano) cae al corte por salidas. */
    vertGab = (E.gabRows || []).filter((r) => r.vertGab),
    up = vertGab.length ? vertGab : E.gabRows.slice(0, nOut);
  const extra = E.gabRows.reduce((a, r) => a + (r.qExtra || 0), 0);
  const zS = (num(S.npt) ?? 0) - E.zB + (num(S.h) ?? 0.75);
  /* Ø de la siamesa <4″ guardado → al mínimo de diseño (sin opciones <4″, ped. usuario). */
  const dnSia = S.dn && (PIPES[S.mat]?.[S.dn]?.inch ?? 0) >= 4 ? S.dn : '4"';
  const row: TuberiaRow = {
    ni: 'Base',
    nf: 'Siamesa',
    salida: false,
    qFijo: '',
    qExtra: extra,
    /* Siamesa vacía → materiales/diámetro de referencia al calcular (los selects nacen vacíos). */
    mat: S.mat,
    dn: dnSia,
    L: num(S.L) ?? 0,
    c90: num(S.c90) || 0,
    tee: num(S.tee) || 0,
    ret: num(S.chq) || 0,
    esp: '',
    zi: E.zBase,
    zf: zS,
  };
  const res = up.length ? route(up.concat([row]), ctx.PreqSP, 0, ctx, 'gab') : null;
  const zTop = E.outs.length ? Math.max(...E.outs.map((o) => o.zS as number)) : null;
  return {
    S,
    z: zS,
    res,
    rows: up.concat([row]),
    P: res && res.valid ? res.Pend : null,
    Q: res && res.valid ? res.Qend : null,
    alto: zTop !== null && zTop - zS > 22.86,
    combinado: isSi(st.local.exigeRoc),
  };
}

/**
 * Selección de la bomba (NFPA 20) y perfil de presiones por piso, en el MISMO orden que el
 * HTML: gobierna el piso que exige más presión neta; D1 rociadores, D2 montantes; la parábola
 * de la curva; el perfil (holgura, estáticas, VRP (Válvula Reductora de Presión) y válvulas
 * reguladoras por piso) y la potencia/NPSH (Net Positive Suction Head).
 *
 * Mutates E (R.edif): pf[].Pst/holg/vrp/reg…, E.gov, E.PstMax/hmin/Pc. Devuelve alim/effAlim
 * (demanda que gobierna) y el resultado de bomba. hz = R.roc.hz (respaldo de mangueras).
 */
export function bombaPerfilCalc(
  st: RciState,
  E: Edificio,
  gab: RouteResult | null,
  spActivo: boolean,
  ctx: CalcCtx,
  hz: HzEntry,
): { alim: RouteResult; effAlim: TuberiaRow[]; bomba: BombaResult } {
  const b = st.bomba;
  /* Succión sin material/diámetro (proyecto viejo o sin sembrar): el motor cae al material
   * por defecto y al mínimo de montante (como la red sin material cae a Acero SCH 40). Sin
   * esto el diámetro interior era NaN y TODA la curva (disponible, holgura, estática) casaba
   * a «—» aunque Q/Req sí estuvieran (ped. usuario). */
  const matSuc = canonicalRciPipeMaterial(b.matSuc) || RCI_MATERIAL_DEFECTO;
  const dnSuc = String(b.dnSuc || '').trim() || RCI_STANDPIPE_DEFAULT;
  const pipeS = PIPES[matSuc] && PIPES[matSuc][dnSuc];
  const IDs = pipeS ? pipeS.id : NaN;
  const Cs = cOf(matSuc, 'Húmedo') ?? NaN;
  const leqS = pipeS
    ? ((num(b.c90) || 0) * LEQ[dnSuc][1] +
        (num(b.tee) || 0) * LEQ[dnSuc][3] +
        (num(b.comp) || 0) * LEQ[dnSuc][5] +
        (num(b.chq) || 0) * LEQ[dnSuc][6]) *
      cfOf(Cs) *
      Math.pow(IDs / PIPES['Acero SCH 40'][dnSuc].id, 4.87)
    : 0;
  const LtS = (num(b.lSuc) || 0) + leqS;
  /* Gobierna el piso que exige más presión neta en la bomba */
  const Hmin = num(b.hmin) || 0,
    Hmax = num(b.hmax) || 0;
  const psuc = (q: number): number => PSI_M * Hmin - pfUnit(q, Cs, IDs) * LtS;
  /* Mangueras: las de la tipología de cada piso (cada riesgo tiene su caudal de mangueras) */
  const hoseOf = (o: { t?: { roc?: { hz: HzEntry } | null } | null } | null | undefined): number =>
    !isSi(st.mang.mangBomba) ? 0 : o && o.t && o.t.roc ? o.t.roc.hz.hose : hz.hose;
  const Pc = ctx.Pcomp,
    hmin = num(E.M.holgura) || 0,
    fChurn = num(b.fchurn) || 1.2,
    qrM = num(b.qrManual),
    margenB = num(b.margen) || 0;

  /* Bucle bomba ↔ VRP (plan §3.5): la VRP de un piso depende de la estática, que depende de la
   * bomba elegida, y su pérdida cambia la demanda. Se repite hasta repetir la firma del estado
   * (Pnom, piso que gobierna, pisos con VRP y Leq). Sin converger se marca E.vrpCiclo y los
   * resultados afectados se tratan como pendientes, nunca como cumplimiento. */
  let alim: RouteResult = {
    rows: [],
    Pend: 0,
    Qend: 0,
    qFix: 0,
    nIndiv: 0,
    nSpr: 0,
    valid: false,
  };
  let effAlim: TuberiaRow[] = [];
  let D1: Demanda = { Q: 0, Pdes: 0, Psuc: 0, P: 0 };
  let D2: Demanda | null = null;
  let Qdem = 0,
    Qnom = 0,
    Pnom = 0,
    Pchurn = 0,
    P150 = 0,
    ca = 0,
    cb = 0,
    Pmaxsis = 0;
  let curve = (_q: number): number => 0;
  let converged = false,
    firmaPrev = '';
  E.vrpCiclo = false;
  for (let it = 0; it < 6 && !converged; it++) {
    const cand = E.pf.filter((o) => o.res && o.res.valid);
    const net = (o: PisoOut): number => o.res!.Pend - psuc(o.Q! + hoseOf(o));
    const gov = cand.reduce<Edificio['gov']>((a, o) => (!a || net(o) > net(a) ? o : a), null);
    E.gov = gov;
    alim = gov
      ? gov.res!
      : { rows: [], Pend: 0, Qend: 0, qFix: 0, nIndiv: 0, nSpr: 0, valid: false };
    effAlim = gov ? gov.rows! : [];
    const D1Q = alim.Qend + (E.gov ? hoseOf(E.gov) : 0);
    D1 = { Q: D1Q, Pdes: alim.Pend, Psuc: psuc(D1Q), P: 0 };
    D1.P = D1.Pdes - D1.Psuc;
    D2 = null;
    if (spActivo && gab && gab.valid) {
      D2 = { Q: gab.Qend, Pdes: gab.Pend, Psuc: psuc(gab.Qend), P: 0 };
      D2.P = D2.Pdes - D2.Psuc;
    }
    Qdem = Math.max(
      D1.Q,
      D2 ? D2.Q : 0,
      Math.max(0, ...E.pf.filter((o) => o.res && o.res.valid).map((o) => o.Q! + hoseOf(o))),
    );
    Qnom = qrM || (P20.find((r) => r[0] >= Qdem - 1e-9) || P20[P20.length - 1])[0];
    Pnom = Math.ceil(Math.max(D1.P, D2 ? D2.P : 0) * (1 + margenB) - 1e-9);
    Pchurn = fChurn * Pnom;
    P150 = 0.65 * Pnom;
    ca = (((0.5 * fChurn - 0.85) / 0.75) * Pnom) / (Qnom * Qnom);
    cb = ((1 - fChurn) * Pnom - ca * Qnom * Qnom) / Qnom;
    curve = (q: number): number => (q > 1.5 * Qnom + 1e-9 ? 0 : ca * q * q + cb * q + Pchurn);
    D1.disp = curve(D1.Q);
    if (D2) D2.disp = curve(D2.Q);
    Pmaxsis = Pchurn + PSI_M * Math.max(Hmax, 0);
    const avail = (q: number): number => psuc(q) + curve(q);

    /* ---------- Perfil de presiones ---------- */
    E.pf.forEach((o) => {
      if (o.zT === null) return;
      o.Pst = Pmaxsis - PSI_M * o.zT;
      o.PstS = Pmaxsis - PSI_M * (o.zS as number);
      /* VRP en la derivación: se requiere si la estática supera la presión de los componentes.
       * Decisión del piso: Auto / Sí / No. Un piso solo de mangueras no crea derivación ficticia. */
      const tieneDeriv = !o.f.sinRoc;
      o.vrpReq = tieneDeriv && o.Pst > Pc;
      o.vrpSet = o.Preq !== undefined ? Math.ceil(o.Preq + Math.max(hmin, 5)) : null;
      o.vrp = tieneDeriv && (o.f.vrp === 'Sí' || (o.f.vrp !== 'No' && o.vrpReq));
      o.vrpFalta = tieneDeriv && o.vrpReq && o.f.vrp === 'No';
      o.vrpLeq = null;
      o.vrpDp = null;
      o.vrpDifMin = null;
      o.vrpPendiente = null;
      o.vrpDispAntes = null;
      o.vrpMargen = null;
      if (!tieneDeriv) o.vrpOrigen = 'no';
      else if (!o.vrp) o.vrpOrigen = o.vrpFalta ? 'falta' : 'no';
      else o.vrpOrigen = o.f.vrp === 'Sí' ? 'forzada' : 'auto';
      const filaDer = (o.rows || [])[0];
      if (o.vrp) {
        const tramo = o.res?.rows[0];
        if (!filaDer || !tramo?.ok) {
          o.vrpPendiente = 'Sin ruta de derivación calculada para valorar la VRP.';
          o.vrpOrigen = 'pendiente';
        } else {
          /* J del tramo con el caudal LOCAL que atraviesa la válvula (no la demanda total de
           * la bomba si parte circula por otra vía), material y Ø interior efectivos. */
          const Qloc = tramo.Q;
          const mat = canonicalRciPipeMaterial(String(filaDer.mat || '')) || RCI_MATERIAL_DEFECTO;
          const { dnUsed: dn, id: idmm, C, pfu: J } = tramo;
          const acc = (ctx.esp || []).find(
            (x) =>
              String(x.cod || '')
                .trim()
                .toUpperCase() === 'VRP',
          );
          const rr = resolverVrp({
            modo: String(acc?.modo || ''),
            dn,
            mat,
            Q: Qloc,
            J,
            C,
            idmm,
            leqDirecta: acc?.valor,
            /* Cada modo lee su propio campo del catálogo (L/D, Leq fija o Δp/Q ref.). */
            valorLD: acc?.valor,
            dpRef: acc?.valor,
            qRef: acc?.qref,
          });
          o.vrpLeq = rr.leq;
          o.vrpDp = rr.dpFriccion;
          o.vrpDifMin = rr.difMinRegulacionPsi ?? null;
          o.vrpPendiente = rr.pendiente ?? null;
          if (rr.pendiente) o.vrpOrigen = 'pendiente';
        }
      }
      /* Contabilidad única: la Leq de la VRP viaja UNA vez en esta fila (leqVrp) y su ΔP no se
       * suma aparte (resolverVrp ya la convirtió a metros con la J del tramo). */
      if (filaDer) {
        const nuevo = o.vrp && o.vrpLeq !== null ? o.vrpLeq : undefined;
        if (nuevo !== filaDer.leqVrp) {
          if (nuevo === undefined) delete filaDer.leqVrp;
          else filaDer.leqVrp = nuevo;
          if (o.Preq !== undefined && o.Q !== undefined)
            o.res = route(o.rows!, o.Preq, o.Q, ctx, 'alim');
        }
      }
      if (o.res && o.res.valid) {
        o.Qp = o.Q! + hoseOf(o);
        o.avail = avail(o.Qp);
        o.holg = o.avail - o.res.Pend;
        o.disp = o.Preq! + o.holg;
        o.okH = o.holg >= hmin - 1e-6;
        if (o.vrp) {
          /* Disponible AGUAS ARRIBA de la válvula = aguas abajo + su ΔP (la pérdida ya viaja en
           * la ruta: no se descuenta dos veces). Gobierna el MAYOR límite inferior entre la
           * paridad del HTML (ΔP) y el mínimo de regulación publicado; no se suman. */
          o.vrpDispAntes = o.disp + (o.vrpDp ?? 0);
          if (o.vrpSet !== null && o.vrpLeq !== null && o.vrpDp !== null) {
            const difDisp = o.vrpDispAntes - o.vrpSet;
            const difReq = Math.max(o.vrpDp, o.vrpDifMin ?? 0);
            o.vrpMargen = difDisp - difReq;
          }
        }
      }
      if (o.f.salida && o.f.salida !== 'Ninguna') {
        /* NFPA 14: válvula reguladora si la residual de 1½" supera 100 psi o si la estática de
         * cualquier salida supera 175 psi. Decide la salida EFECTIVA del piso (si incluye 1½");
         * la clase general solo es respaldo de datos históricos sin esa distinción. */
        const sal = String(o.f.salida || '');
        const has15 = sal.includes('1½') || (o.f.salida === 'Sí' && ctx.claseSP !== 'Clase I');
        if (has15) {
          /* Residual por la MISMA vertical de la ruta de gabinetes (sección por piso y
           * ajustes Leq incluidos), desde la salida de este piso hasta Base + cuarto;
           * sin tramo localizado cae a la fila única con el dnM global de antes. */
          const vertGab = (E.gabRows || []).filter((r) => r.vertGab);
          const idx = vertGab.findIndex((r) => r.ni === 'Gab ' + o.f.nombre);
          let filasRes15: TuberiaRow[];
          if (idx >= 0) {
            filasRes15 = [];
            for (let i = idx; i < vertGab.length; i++) {
              /* Sin aportes de gabinete: el residual fija Q=100 en la ruta, no suma salidas. */
              filasRes15.push({ ...vertGab[i], salida: false, qFijo: '', qExtra: 0 });
              if (vertGab[i].nf === 'Base') break;
            }
            filasRes15 = filasRes15.concat(E.cuarto);
          } else {
            filasRes15 = [
              {
                ni: 'S',
                nf: 'Base',
                mat: E.M.mat,
                dn: E.dnM,
                L: Math.abs((o.zS as number) - E.zBase),
                zi: o.zS as number,
                zf: E.zBase,
              },
              ...E.cuarto,
            ];
          }
          const rr = route(filasRes15, 0, 100, ctx, 'alim');
          o.res15 = rr.valid ? avail(100) - rr.Pend : null;
        }
        o.regRes = has15 && (o.res15 as number) > 100;
        o.regEst = (o.PstS as number) > 175;
        o.regReq = o.regRes || o.regEst;
        o.reg = o.f.vreg === 'Sí' || (o.f.vreg !== 'No' && o.regReq);
        o.regFalta = o.regReq && o.f.vreg === 'No';
      }
    });
    const firma = [
      Pnom,
      E.gov ? E.gov.f.i : 'x',
      ...E.pf.map((o) => `${o.vrp ? 1 : 0}:${o.vrpLeq ?? 'x'}:${o.vrpPendiente ? 'p' : ''}`),
    ].join('|');
    if (firma === firmaPrev) converged = true;
    else firmaPrev = firma;
  }
  if (!converged) E.vrpCiclo = true;
  {
    const zs = E.pf
      .flatMap((o) => (o.zT === null ? [] : [o.zT, o.zS as number]))
      .concat([E.zBase, 0]);
    E.PstMax = Pmaxsis - PSI_M * Math.min(...zs);
    E.hmin = hmin;
    E.Pc = Pc;
  }
  const HPr = (Pnom * 6894.76 * Qnom * GPM_M3S) / (745.7 * (num(b.etaN) || 0.65));
  const HP150 = (P150 * 6894.76 * 1.5 * Qnom * GPM_M3S) / (745.7 * (num(b.eta150) || 0.6));
  const HPreq = Math.max(HPr, HP150) / (num(b.fs) || 1);
  const HPmot = MOT.find((m) => m >= HPreq - 1e-9) || MOT[MOT.length - 1];
  const Patm =
    num(b.patmManual) !== null
      ? (num(b.patmManual) as number)
      : 10.33 - (num(b.altitud) || 0) / 900;
  const { pv } = interpPV(num(b.tagua) || 20);
  const HfS = (pfUnit(1.5 * Qnom, Cs, IDs) * LtS) / 1.4206;
  const NPSHd = Patm + Hmin - HfS - pv;
  const Vsuc = (1.5 * Qnom * GPM_M3S) / ((Math.PI * Math.pow(IDs / 1000, 2)) / 4);
  const p20row = P20.find((r) => r[0] >= Qnom - 1e-9) || P20[P20.length - 1];
  const PsMin = PSI_M * Hmin;
  const JkStop = Pchurn + PsMin;
  const bomba: BombaResult = {
    IDs,
    Cs,
    leqS,
    LtS,
    D1,
    D2,
    Qdem,
    Qnom,
    Pnom,
    Pchurn,
    P150,
    ca,
    cb,
    curve,
    Pmaxsis,
    HPr,
    HP150,
    HPmot,
    Patm,
    pv,
    HfS,
    NPSHd,
    Vsuc,
    DsucMin: p20row[1],
    DdesMin: p20row[2],
    Ncab: p20row[6],
    DsucAd: pipeS ? pipeS.inch : NaN,
    PsMin,
    JkStop,
    JkStart: JkStop - 10,
    PpStart: JkStop - 15,
    Qjockey: num(b.qjockey) || 0,
    DintReq: Math.sqrt((4 * 1.5 * Qnom * GPM_M3S) / (Math.PI * 4.57)) * 1000,
  };
  return { alim, effAlim, bomba };
}

/** Tanque de almacenamiento (NFPA 22): gobierna la tipología con mayor (caudal + mangueras) ×
 *  duración; la duración mínima es la de su riesgo. Ej: 500 gpm × 30 min de montantes →
 *  56.78 m³ útiles en el ejemplo. */
export function tanqueCalc(st: RciState, R: RciResult, hz: HzEntry): TanqueResult {
  const durA = num(st.mang.duracion),
    hoseT = (t: { roc?: { hz: HzEntry } | null } | null | undefined): number =>
      isSi(st.mang.mangTanque) ? (t && t.roc ? t.roc.hz.hose : hz.hose) : 0;
  const vT = Object.values(R.edif.typ)
    .filter((t) => t.ok)
    .map((t) => ({ t, d: durA || t.roc.hz.dmin, q: t.Q! + hoseT(t) }));
  const vG = vT.reduce<{ t: (typeof vT)[number]['t']; d: number; q: number } | null>(
    (a, x) => (!a || x.q * x.d > a.q * a.d ? x : a),
    null,
  );
  const dur = vG ? vG.d : durA || hz.dmin;
  const Vroc = vG
    ? Math.max(vG.q * vG.d, (R.alim.Qend + hoseT(R.edif.gov && R.edif.gov.t)) * dur) *
      0.003785411784
    : (R.alim.Qend + (isSi(st.mang.mangTanque) ? hz.hose : 0)) * dur * 0.003785411784;
  const Vsp = R.bomba.D2 ? R.bomba.D2.Q * 30 * 0.003785411784 : 0;
  const Vincendio = Math.max(Vroc, Vsp);
  const Vextra = num(st.tanque.vextra) ?? 0;
  const Vconsumo = num(st.tanque.vconsumo);
  return {
    tip: vG ? vG.t.g.id : null,
    dur,
    Vroc,
    Vsp,
    Vincendio,
    Vextra,
    Vconsumo,
    Vtotal: Vconsumo === null || Vconsumo < 0 || Vextra < 0 ? null : Vincendio + Vconsumo + Vextra,
    V: Vincendio + Vextra,
  };
}
