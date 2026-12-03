/** MOTOR EPC (ped. 2026-11-19): port EXACTO de calcular() del HTML de referencia
 *  (CIVILFLOW_EPC_Modulo) a TypeScript puro — sin React, sin DOM. La UI (ep/) solo lo
 *  pinta. Paridad verificada contra la prueba de aceptación de la HU (docs del 10/11/2026):
 *  caso red → P mín 53,23 · arranque/objetivo/parada 56,0/58,5/61,0 · Hf_otros 1,43 ·
 *  HMT 49,93 · hcero 51,0 · NPSH 19,82 · 8,11 HP · tanque 449 L · PSV 67,1 · DN 150/100 ·
 *  0 alertas; variante cisterna → HMT 61,85 · NPSH 7,90 · 12,5 HP · 2×3,80×1,90 m · H 5,25 ·
 *  75,7 m³. Las diferencias vs el motor viejo (epCalcs.ts): control con variador real
 *  (arranque redondeado, setpoint, banda, Boyle CON precarga), Hf del cuarto método K,
 *  NPSH de red con Patm por altitud y Pv Antoine, 6 materiales con presión admisible y PSV,
 *  aparato crítico con tabla de 3 niveles, cisterna EPC completa (usos, compartimentos,
 *  sumergencia ANSI/HI 9.8, reposición). TODO en m.c.a. — la unidad del proyecto es solo
 *  presentación (regla de la HU). */
import { diagnosticarEpc } from './epDiagnostics.ts';
import { selectDn, type EpcDn } from './epPipeSizing.ts';
import { calcularCisterna, type EpcCis } from './epCistern.ts';

export type { EpcCis };

import {
  EP_HP2KW,
  EP_MATS,
  EP_POT_COM_HP,
  EP_USO_CAT,
  PSI,
  type EpcUso,
  type MatEpc,
} from './epCatalog.ts';

// Re-export de compatibilidad: los consumidores siguen importando los catálogos desde aquí.
export { EP_HP2KW, EP_MATS, EP_POT_COM_HP, EP_USO_CAT, PSI };
export type { EpcUso, MatEpc };

/** Inputs del motor — todo en m.c.a./m/L/s SIEMPRE (la unidad del proyecto convierte en la UI). */
export interface EpcIn {
  modo: 'red' | 'cis';
  qac: number;
  hfac: number;
  pred: number;
  pmin: number;
  apcrit: string;
  apsel: number; // -1 = otro
  pmax: number;
  zbomba: number;
  ztop: number;
  poffmax: number | null;
  altitud: number;
  temp: number;
  margen: number;
  dif: number;
  qminp: number;
  ciclos: number;
  etab: number;
  etam: number;
  fs: number;
  vsuc: number;
  vimp: number;
  nt: number;
  nr: number;
  mat: string;
  hfauto: boolean;
  hfotros: number;
  // cisterna
  zcis: number;
  hfcis: number;
  diasauto: number;
  vincendio: number;
  usos: EpcUso[];
  cisHu: number;
  cisHs: number;
  cisBl: number;
  cisQa: number | null;
  cisHsum: number;
  cisDc: boolean;
  // potencia comercial elegida (0 = auto)
  potSel: number;
}

/** Alerta del cálculo en 3 niveles: 'er' bloquea la emisión, 'wa' advierte y 'in' es una
 *  recomendación PARA LA RED (el equipo cumple). h = cómo resolverlo (lista numerada);
 *  go = campo a enfocar («Ir al dato»); fix = arreglo directo con un clic. */
export interface EpcAlerta {
  tipo: 'er' | 'wa' | 'in';
  msg: string;
  h: string[];
  /** Campo al que saltar ('Ir al dato'). */
  go?: string;
  /** Arreglo directo: valor sugerido para el campo. */
  fix?: { go: string; val: number; t: string };
}

export { selectDn } from './epPipeSizing.ts';
export type { EpcDn } from './epPipeSizing.ts';

/** RESULTADO COMPLETO del motor EPC (todo en m.c.a. — la unidad del proyecto convierte en
 *  la UI). Incluye entradas ecoadas (qac/pmin/…), cadena de alturas (hg/pdesc/hsuc/hmt/hcero),
 *  potencias (phid/pb/pbhp/pins/pinkw), control variador (ponMca/pset/poffMca/pn2Mca/vu/vtk/alfa),
 *  diámetros (dnSuc/dnImp/dnB/dnBs), NPSH (npshd/patm/pvMca), presión admisible y PSV (paMin/psv),
 *  potencia comercial (potComHp/potComKw), cisterna (cis), alertas y datos faltantes (incompleto). */
export interface EpcR {
  qac: number;
  hfac: number;
  hfotros: number;
  pred: number;
  pmin: number;
  pmax: number;
  zbomba: number;
  ztop: number;
  zcis: number;
  hfcis: number;
  poffmax: number | null;
  altitud: number;
  temp: number;
  margen: number;
  dif: number;
  qminp: number;
  ciclos: number;
  etab: number;
  etam: number;
  fs: number;
  nt: number;
  nr: number;
  ntot: number;
  vsuc: number;
  vimp: number;
  apcrit: string;
  apIdx: number;
  mat: string;
  hfauto: boolean;
  cdia: number;
  usos: EpcUso[];
  vcisCons: number;
  vcisTot: number;
  vincendio: number;
  diasauto: number;
  qd: number;
  qb: number;
  hg: number;
  pdesc: number;
  hsuc: number;
  hmt: number;
  hcero: number;
  hmtDesc: string;
  phid: number;
  pb: number;
  pbhp: number;
  pins: number;
  pinkw: number;
  pset: number;
  ponMca: number;
  poffMca: number;
  ponBar: number;
  poffBar: number;
  pn2Mca: number;
  pn2Bar: number;
  vu: number;
  vtk: number;
  alfa: number;
  qmin: number;
  tc: number;
  patm: number;
  pvMca: number;
  dnSuc: EpcDn;
  dnImp: EpcDn;
  dnB: EpcDn;
  dnBs: EpcDn;
  npshd: number;
  hfsc: number;
  HC: { tot: number; suc: number; p: Array<[string, number]> };
  paMin: number | null;
  psv: number;
  matNombre: string;
  potComHp: number;
  potComKw: number;
  cis: EpcCis | null;
  alertas: EpcAlerta[];
  incompleto: string[] | null;
}

// ── Fórmulas base (port exacto) ──
/** Presión de vapor del agua (Antoine, 1–100 °C) en m.c.a. */
export const pvAgua = (t: number): number =>
  (Math.pow(10, 8.07131 - 1730.63 / (233.426 + t)) * 0.133322) / 9.80665;
/** Presión atmosférica por altitud. Ej: 0 m → 10,33 m.c.a. */
export const patmAlt = (h: number): number => 10.33 * Math.pow(1 - 2.2557e-5 * h, 5.2559);
const vQ = (q: number, d: number): number => q / 1000 / ((Math.PI / 4) * Math.pow(d / 1000, 2));

/** Hf del cuarto de bombas con los accesorios del esquema sugerido (método K, +10% tramos).
 *  K: VC 0,2 · cheque 2,5 · tee paso 1,0 · codo 0,75 · tee tanque 0,4 · filtro Y 3,0. */
const KACC = { vc: 0.2, ch: 2.5, teeR: 1.0, codo: 0.75, teeD: 0.4, y: 3.0 };
const hK = (K: number, v: number): number => (K * v * v) / 19.62;
function hfCuarto(
  qd: number,
  qb: number,
  dnS: EpcDn,
  dnI: EpcDn,
  dnB: EpcDn,
  dnBs: EpcDn,
  red: boolean,
): { tot: number; suc: number; p: Array<[string, number]> } {
  const vb = vQ(qb, dnB.di),
    vbs = vQ(qb, dnBs.di),
    vs = vQ(qd, dnS.di),
    vi = vQ(qd, dnI.di);
  const p: Array<[string, number]> = [
    ['Ramal de succión: VC + tee + codo', hK(KACC.vc + KACC.teeR + KACC.codo, vbs)],
    [
      'Ramal de impulsión: cheque + VC + codo + tee',
      hK(KACC.ch + KACC.vc + KACC.codo + KACC.teeR, vb),
    ],
    ['Colector de impulsión: tee del tanque + VC de salida', hK(KACC.teeD + KACC.vc, vi)],
  ];
  if (red) p.push(['Colector de succión: filtro Y', hK(KACC.y, vs)]);
  const tot = p.reduce((a, x) => a + x[1], 0) * 1.1;
  const suc = (p[0][1] + (red ? p[3][1] : 0)) * 1.1;
  return { tot, suc, p };
}

/** Entradas normalizadas y diámetros/caudales derivados (ronda 7C): bloque PURO al inicio de
 *  calcularEpc, sin alertas ni presentación. Separarlo deja el motor legible en dos mitades —
 *  esto es "entradas y conversiones"; el resto es cálculo hidráulico y diagnóstico. */
export function derivadasEpc(ep: EpcIn): {
  red: boolean;
  mat: MatEpc;
  qd: number;
  nt: number;
  nr: number;
  ntot: number;
  qb: number;
  ciclos: number;
  dnSuc: EpcDn;
  dnImp: EpcDn;
  dnB: EpcDn;
  dnBs: EpcDn;
  HC: { tot: number; suc: number; p: Array<[string, number]> };
  hfotros: number;
} {
  const red = ep.modo === 'red';
  const mat = EP_MATS[ep.mat] || EP_MATS.pvc40;
  const qd = Math.max(0, ep.qac);
  const nt = Math.max(1, Math.round(ep.nt) || 1);
  const nr = Math.max(0, Math.round(ep.nr) || 0);
  const ntot = nt + nr;
  const qb = qd / nt;
  const ciclos = Math.max(1, ep.ciclos);

  const dnSuc = selectDn(mat, qd, ep.vsuc);
  const dnImp = selectDn(mat, qd, ep.vimp);
  const dnB = selectDn(mat, qb, ep.vimp);
  const dnBs = selectDn(mat, qb, ep.vsuc);
  const HC = hfCuarto(qd, qb, dnSuc, dnImp, dnB, dnBs, red);
  const hfotros = ep.hfauto ? HC.tot : ep.hfotros;
  return { red, mat, qd, nt, nr, ntot, qb, ciclos, dnSuc, dnImp, dnB, dnBs, HC, hfotros };
}

/** MOTOR COMPLETO. Ej: calcularEpc({...HU caso red...}) → R con pdesc 53,23 y 0 alertas. */
export function calcularEpc(ep: EpcIn): EpcR {
  const { red, mat, qd, nt, nr, ntot, qb, ciclos, dnSuc, dnImp, dnB, dnBs, HC, hfotros } =
    derivadasEpc(ep);

  // Control con variador: el arranque garantiza la P mínima; setpoint al centro de la banda.
  const hg = ep.ztop - ep.zbomba;
  const pdesc = hg + ep.hfac + ep.pmin;
  const ponMca = Math.ceil(pdesc + ep.margen - 1e-9); // STEP 1 en m.c.a. (motor SIEMPRE mca)
  const poffMca = ponMca + ep.dif;
  const pset = ponMca + ep.dif / 2;
  const pn2Mca = ponMca * 0.9;
  const ponBar = ponMca * 0.0980665;
  const poffBar = poffMca * 0.0980665;
  const pn2Bar = pn2Mca * 0.0980665;

  const hsuc = red ? -ep.pred : ep.zbomba - ep.zcis + ep.hfcis;
  const hmt = pset + hfotros + hsuc;
  const hcero = poffMca + (red ? -ep.pred : ep.zbomba - ep.zcis);
  const hmtDesc = red
    ? 'HMT = P objetivo + Hf_otros − Pred'
    : 'HMT = P objetivo + Hf_otros + (z_bomba − z_cis) + Hf_suc';

  const phid = 1000 * 9.81 * (qb / 1000) * Math.max(hmt, 0);
  const pb = phid / (ep.etab * ep.etam);
  const pbhp = pb / 745.7;
  const pins = pbhp * ep.fs;
  const pinkw = (pb * ep.fs) / 1000;

  const patm = patmAlt(ep.altitud);
  const pvMca = pvAgua(ep.temp);
  const qmin = (qb * ep.qminp) / 100;
  const alfa =
    ep.dif > 0 ? (pn2Mca + patm) / (ponMca + patm) - (pn2Mca + patm) / (poffMca + patm) : 0;
  const tc = 3600 / ciclos;
  const vu = (qmin * tc) / 4;
  const vtk = alfa > 0 ? vu / alfa : Infinity;
  const hfsc = HC.suc;
  const npshd = red
    ? patm + ep.pred - hfsc - pvMca
    : patm + (ep.zcis - ep.zbomba) - ep.hfcis - hfsc - pvMca;

  // Potencia comercial: sugerida = primera que cubre; la del usuario no baja de la calculada.
  const iSug = EP_POT_COM_HP.findIndex((p) => p >= pins);
  const sug = EP_POT_COM_HP[iSug < 0 ? EP_POT_COM_HP.length - 1 : iSug];
  const potComHp = ep.potSel && ep.potSel >= pins ? ep.potSel : sug;
  const potComKw = EP_HP2KW[potComHp] || potComHp * 0.7457;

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
    pset,
    ponMca,
    poffMca,
    ponBar,
    poffBar,
    pn2Mca,
    pn2Bar,
    vu,
    vtk,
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
    cis,
    alertas,
    incompleto,
  };
}
