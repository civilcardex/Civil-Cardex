// Paridad verificada (HU 10/11/2026): red → arranque/objetivo/parada 56,0/58,5/61,0 m.c.a.,
// Hf_otros 1,43 m, hcero 51,0 m, NPSH 19,82 m, 8,11 HP, tanque 449 L, PSV 67,1, DN 150/100,
// 0 alertas; cisterna → HMT 61,85 m, NPSH 7,90 m, 12,5 HP, 2×3,80×1,90 m, H 5,25 m, 75,7 m³.
// Vs epCalcs.ts: variador real (Boyle con precarga), Hf método K, NPSH con Patm por altitud
// y Pv Antoine, 6 materiales con presión admisible/PSV, aparato crítico 3 niveles, cisterna ANSI/HI 9.8.
/** Fachada del motor EPC (Equipo de Presión): re-exporta catálogos, tipos y utilidades y
 *  orquesta el cálculo completo en `derivadasEpc` y `calcularEpc` (misma firma y resultado).
 *  Todo va en m.c.a. y la unidad del proyecto es solo presentación.
 *  Ej: caso red de aceptación → P mín 53,23 m.c.a., HMT 49,93 m.c.a. y 0 alertas. */
import { diagnosticarEpc } from './epDiagnostics.ts';
import { calcularCisterna } from './epCistern.ts';
import { calcularAlturas, derivadasEpc } from './epHydraulics.ts';
import { calcularControl } from './epControl.ts';
import { calcularTanque } from './epTank.ts';
import { calcularNpsh, patmAlt, pvAgua } from './epCavitation.ts';
import { calcularPotencia } from './epPower.ts';
import type { EpcIn, EpcR } from './epTypes.ts';

// Re-export de compatibilidad: los consumidores siguen importando los catálogos desde aquí.
export {
  EP_HP2KW,
  EP_MATS,
  EP_POT_COM_HP,
  EP_POT_COM_KW_IEC,
  EP_USO_CAT,
  PSI,
  sugerirPotencia,
} from './epCatalog.ts';
export type { EpcUso, MatEpc, SeriePot } from './epCatalog.ts';
export type { EpcCis, EpcDn, EpcIn, EpcAlerta, EpcR } from './epTypes.ts';
export { selectDn } from './epPipeSizing.ts';
export { derivadasEpc, patmAlt, pvAgua };

/** MOTOR COMPLETO. Ej: calcularEpc({...HU caso red...}) → R con pdesc 53,23 y 0 alertas. */
export function calcularEpc(ep: EpcIn): EpcR {
  const { red, mat, qd, nt, nr, ntot, qb, ciclos, dnSuc, dnImp, dnB, dnBs, HC, hfotros } =
    derivadasEpc(ep);

  const { hg, pdesc, ponMca, poffMca, pset, hsuc, hmt, hcero, hmtDesc } = calcularAlturas(
    ep,
    red,
    hfotros,
  );
  const { pmaxEval, pn2Mca, ponBar, poffBar, pn2Bar } = calcularControl(ep, ponMca, poffMca);

  const patm = patmAlt(ep.altitud);
  const pvMca = pvAgua(ep.temp);
  const { alfa, qmin, tc, vu, vtk, tanqueSel, vtkAdoptado, vuDisp } = calcularTanque(
    ep,
    qb,
    ciclos,
    patm,
    pn2Mca,
    ponMca,
    poffMca,
  );
  const { hfsc, npshd, npshReq, npshMargen, npshEstado } = calcularNpsh(
    ep,
    red,
    patm,
    pvMca,
    HC.suc,
  );

  const pot = calcularPotencia(ep, { qd, qb, nt, ntot, hmt });
  const {
    fsAplicado,
    phid,
    pb,
    pbhp,
    pins,
    pinkw,
    peleW,
    peleKw,
    seriePot,
    sug,
    potComHp,
    potComKw,
    potOrigen,
    potMargenPct,
    modBomba,
    potMaxCurvaHp,
    curvaEstado,
    curvaCaso,
    predimensionamiento,
    opMin,
    opPuntos,
    opPeor,
    potSvcHpTot,
    potInstHpTot,
    peleKwSvcTot,
    peleKwInstTot,
  } = pot;

  // ── Cisterna (geometría, sumergencia ANSI/HI 9.8, reposición) — módulo epCistern ──
  const { cdia, vcisCons, vcisTot, cis } = calcularCisterna({
    modo: ep.modo,
    usos: ep.usos,
    diasauto: ep.diasauto,
    vincendio: ep.vincendio,
    cisHu: ep.cisHu,
    cisHs: ep.cisHs,
    cisBl: ep.cisBl,
    cisHsum: ep.cisHsum,
    cisQa: ep.cisQa,
    cisDc: ep.cisDc,
    zcis: ep.zcis,
    qd,
    dSucMm: dnSuc.di,
  });

  const paL = [dnSuc, dnImp, dnB, dnBs].map((d) => d.pa).filter((x): x is number => x != null);
  const paMin = paL.length ? Math.min(...paL) : null;
  const psv = Math.max(poffMca * 1.1, poffMca + 3);
  const { alertas, incompleto } = diagnosticarEpc(ep, {
    tanque: { alfa, vu, vuDisp, tanqueSel },
    red,
    mat,
    qd,
    qb,
    dnSuc,
    dnImp,
    dnB,
    dnBs,
    hg,
    poffMca,
    hmt,
    npshd,
    cdia,
    cis,
    paMin,
    psv,
    pins,
    pinkw,
    potComHp,
    potComKw,
    seriePot,
    potFueraCatalogo: sug.fuera,
    potMaxCurvaHp,
    curvaEstado,
    opPeor,
    opMin,
    predimensionamiento,
    fsJust: ep.fsJust ?? '',
    fsAplicado,
  });

  // Potencia comercial en el resultado (para memoria/entrega).
  return {
    qac: ep.qac,
    hfac: ep.hfac,
    hfotros,
    pred: ep.pred,
    pmin: ep.pmin,
    pmax: ep.pmax,
    zbomba: ep.zbomba,
    ztop: ep.ztop,
    zcis: ep.zcis,
    hfcis: ep.hfcis,
    poffmax: ep.poffmax,
    altitud: ep.altitud,
    temp: ep.temp,
    margen: ep.margen,
    dif: ep.dif,
    qminp: ep.qminp,
    ciclos,
    etab: ep.etab,
    etam: ep.etam,
    fs: ep.fs,
    nt,
    nr,
    ntot,
    vsuc: ep.vsuc,
    vimp: ep.vimp,
    apcrit: ep.apcrit,
    apIdx: ep.apsel,
    mat: mat.clave,
    hfauto: ep.hfauto,
    cdia,
    usos: ep.usos.map((u) => ({ ...u })),
    vcisCons,
    vcisTot,
    vincendio: ep.vincendio,
    diasauto: ep.diasauto,
    qd,
    qb,
    hg,
    pdesc,
    hsuc,
    hmt,
    hcero,
    hmtDesc,
    phid,
    pb,
    pbhp,
    pins,
    pinkw,
    peleW,
    peleKw,
    pset,
    ponMca,
    poffMca,
    ponBar,
    poffBar,
    pn2Mca,
    pn2Bar,
    vu,
    vtk,
    vtkAdoptado,
    tanqueSel,
    vuDisp,
    alfa,
    qmin,
    tc,
    patm,
    pvMca,
    dnSuc,
    dnImp,
    dnB,
    dnBs,
    npshd,
    hfsc,
    HC,
    paMin,
    psv,
    matNombre: mat.corto,
    potComHp,
    potComKw,
    potOrigen,
    seriePot,
    potReqHp: pins,
    potReqKw: pinkw,
    potSugHp: sug.hp,
    potSugKw: sug.kw,
    potFueraCatalogo: sug.fuera,
    potMargenPct,
    potSvcHpTot,
    potInstHpTot,
    peleKwSvcTot,
    peleKwInstTot,
    fsJust: ep.fsJust ?? '',
    fsAplicado,
    modBomba,
    potMaxCurvaHp,
    curvaEstado,
    curvaCaso,
    opPuntos,
    opPeor,
    opMin,
    predimensionamiento,
    npshReq,
    npshMargen,
    npshEstado,
    pmaxEval,
    cis,
    alertas,
    incompleto,
  };
}
