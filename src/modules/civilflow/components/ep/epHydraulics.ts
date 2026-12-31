/** Hidráulica del motor EPC (Equipo de Presión): pérdidas del cuarto de bombas por
 *  coeficientes K con +10 % de holgura, derivados de entrada (diámetros, caudales, material)
 *  y cadena de alturas (geodésica, descarga, arranque, setpoint, parada, succión, HMT y
 *  altura a caudal cero). Ej: caso red → Hf_otros 1,43 m, HMT 49,93 m y hcero 51,0 m. */
import { EP_MATS, type MatEpc } from './epCatalog.ts';
import { dnAdoptado, type EpcDn } from './epPipeSizing.ts';
import type { EpcIn } from './epTypes.ts';

// Límite de representación del montaje y sus combinaciones, sin carácter normativo.
export const MAX_BOMBAS = 100;
export function bombasValidas(nt: number, nr: number) {
  return (
    Number.isInteger(nt) && nt >= 1 && Number.isInteger(nr) && nr >= 0 && nt + nr <= MAX_BOMBAS
  );
}

const vQ = (q: number, d: number): number => q / 1000 / ((Math.PI / 4) * Math.pow(d / 1000, 2));

// ── Coeficientes K de accesorios del cuarto de bombas y pérdida localizada hK = K·v²/2g ──
const KACC = { vc: 0.2, ch: 2.5, teeR: 1.0, codo: 0.75, teeD: 0.4, y: 3.0 };
const hK = (K: number, v: number): number => (K * v * v) / 19.62;

/** Hf del cuarto de bombas con los accesorios del esquema sugerido (método K, +10% tramos).
 *  K: VC 0,2. cheque 2,5. tee paso 1,0. codo 0,75. tee tanque 0,4. filtro Y 3,0.
 *  Ej: qd 12,8 L/s, qb 6,4 L/s y DN 150/100 → tot 1,43 m y suc 0,28 m. */
export function hfCuarto(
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
  // Como parseInt del HTML V24: parte entera (mín. 1 en trabajo, mín. 0 en reserva). El
  // resguardo de MAX_BOMBAS evita generar millones de combinaciones con entradas absurdas.
  const ntR = Math.max(1, Math.trunc(ep.nt) || 1);
  const nrR = Math.max(0, Math.trunc(ep.nr) || 0);
  const validas = Number.isFinite(ntR) && Number.isFinite(nrR) && ntR + nrR <= MAX_BOMBAS;
  const nt = validas ? ntR : 1;
  const nr = validas ? nrR : 0;
  const ntot = nt + nr;
  const qb = qd / nt;
  const ciclos = Math.max(1, ep.ciclos);

  const dnSuc = dnAdoptado(mat, qd, ep.vsuc, ep.dnSucSel);
  const dnImp = dnAdoptado(mat, qd, ep.vimp, ep.dnImpSel);
  const dnB = dnAdoptado(mat, qb, ep.vimp, ep.dnBimpSel);
  const dnBs = dnAdoptado(mat, qb, ep.vsuc, ep.dnBsucSel);
  const HC = hfCuarto(qd, qb, dnSuc, dnImp, dnB, dnBs, red);
  const hfotros = ep.hfauto ? HC.tot : ep.hfotros;
  return { red, mat, qd, nt, nr, ntot, qb, ciclos, dnSuc, dnImp, dnB, dnBs, HC, hfotros };
}

/** Alturas de la cadena hidráulica en m.c.a.: geodésica (hg), descarga mínima (pdesc),
 *  arranque (ponMca), parada (poffMca), setpoint (pset), succión (hsuc), HMT y hcero. */
export interface EpcAlturas {
  hg: number;
  pdesc: number;
  ponMca: number;
  poffMca: number;
  pset: number;
  hsuc: number;
  hmt: number;
  hcero: number;
  hmtDesc: string;
}

/** Calcula las alturas del equipo: la descarga mínima garantiza P mín y el arranque se redondea
 *  al m.c.a. entero (STEP 1); setpoint al centro de la banda.
 *  Ej: ztop 31,7, zbomba −2,5, pmin 7,13, margen 2 y dif 5 → pdesc 53,23 y pset 58,5 m.c.a. */
export function calcularAlturas(ep: EpcIn, red: boolean, hfotros: number): EpcAlturas {
  // Control con variador: el arranque garantiza la P mínima; setpoint al centro de la banda.
  const hg = ep.ztop - ep.zbomba;
  const pdesc = hg + ep.hfac + ep.pmin;
  const ponMca = Math.ceil(pdesc + ep.margen - 1e-9); // STEP 1 en m.c.a. (motor SIEMPRE mca)
  const poffMca = ponMca + ep.dif;
  const pset = ponMca + ep.dif / 2;
  const hsuc = red ? -ep.pred : ep.zbomba - ep.zcis + ep.hfcis;
  const hmt = pset + hfotros + hsuc;
  const hcero = poffMca + (red ? -ep.pred : ep.zbomba - ep.zcis);
  const hmtDesc = red
    ? 'HMT = P objetivo + Hf_otros − Pred'
    : 'HMT = P objetivo + Hf_otros + (z_bomba − z_cis) + Hf_suc';
  return { hg, pdesc, ponMca, poffMca, pset, hsuc, hmt, hcero, hmtDesc };
}
