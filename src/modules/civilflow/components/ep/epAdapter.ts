/** Adaptador de EPData al motor EPC: pasa los strings del formulario (coma decimal) a
 *  números en m.c.a. siempre — la unidad del proyecto convierte en la UI, no aquí.
 *  Ej: epEngineIn(ep).qac = 12.8 con ep.qac '12,80'. */
import { dec } from '../../utils/parseDecimal.ts';
import {
  calcularEpc,
  EP_USO_CAT,
  type EpcDn,
  type EpcIn,
  type EpcR,
  type SeriePot,
} from './epEngine.ts';
import { apMatch } from './epAparatos.ts';
import type { EPData } from './EPShared.ts';

const g = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const n = (v: unknown): number => {
  const s = g(v);
  return s.trim() === '' ? 0 : dec(s);
};
const nO = (v: unknown): number | null => (g(v).trim() === '' ? null : dec(g(v)));
/** Cota: vacío = NaN (dato AUSENTE) para que 0 m siga siendo una cota válida. */
const nCota = (v: unknown): number => (g(v).trim() === '' ? NaN : dec(g(v)));

/** EPData → EpcIn en m.c.a. Ej: epEngineIn(ep).qac = 12.8 con ep.qac '12,80'. */
export function epEngineIn(ep: EPData): EpcIn {
  // parseInt('0') || -1 convertía el índice VÁLIDO 0 (primer aparato) en -1 «otro» y se
  // perdían sus límites. Vacío → se deduce del nombre; texto inválido → -1.
  const selTxt = g(ep.apsel).trim();
  const selNum = parseInt(selTxt, 10);
  const apsel = selTxt === '' ? apMatch(g(ep.apcrit)) : Number.isNaN(selNum) ? -1 : selNum;
  // qasc/hfacs (diseño ACS aparte) no entran al motor: el equipo abastece agua fría +
  // calentadores con UN caudal; los alias del panel se derivan en calcEpc, no aquí.
  return {
    modo: ep.modo === 'cisterna' ? 'cis' : 'red',
    qac: n(ep.qac),
    hfac: n(ep.hfac),
    pred: n(ep.pred),
    pmin: n(ep.pmin),
    apcrit: g(ep.apcrit),
    apsel,
    pmax: n(ep.pmax),
    zbomba: nCota(ep.zbomba),
    ztop: nCota(ep.ztop),
    poffmax: nO(ep.poffmax),
    altitud: n(ep.altitud),
    temp: n(ep.temp) || 20,
    margen: n(ep.margen),
    dif: n(ep.dif),
    // Como V() del HTML V24: vacío o 0 vale 0 (el motor y los diagnósticos deciden).
    // Los valores iniciales los pone EP_DEFAULTS, no el adaptador.
    qminp: n(ep.qminp),
    ciclos: n(ep.ciclos),
    etab: n(ep.etab),
    etam: n(ep.etam),
    fs: n(ep.fs),
    vsuc: n(ep.vsuc),
    vimp: n(ep.vimp),
    nt: n(ep.nt),
    nr: n(ep.nr),
    mat: ep.mat || 'pvc40',
    hfauto: ep.hfauto !== 'false',
    hfotros: n(ep.hfotros),
    zcis: nCota(ep.zcis),
    hfcis: n(ep.hfcis),
    diasauto: n(ep.diasAut) || 1,
    vincendio: n(ep.bciL),
    /* Cisterna: usos (JSON) y geometría desde el formulario. */
    usos: parseUsos(g(ep.usos)),
    cisHu: n(ep.cisHu) || 2,
    cisHs: n(ep.cisHs),
    cisBl: n(ep.cisBl),
    cisQa: nO(g(ep.cisQa)),
    cisHsum: n(ep.cisHsum) || 24,
    cisDc: ep.cisDc === 'true',
    potSel: n(ep.potSel),
    seriePot: g(ep.seriePot) === 'iec' ? 'iec' : 'nema',
    potSelKw: n(g(ep.potSelKw)),
    // Campos heredados que ya no tienen control en la vista de 3 páginas: se dejan en su
    // valor neutro para que un dato viejo no dispare diagnósticos o cambios invisibles.
    fsJust: '',
    fsIncluido: false,
    modBomba: '',
    potMaxCurvaHp: null,
    velBomba: null,
    opMin: null,
    dnSucSel: 0,
    dnImpSel: 0,
    dnBsucSel: 0,
    dnBimpSel: 0,
    npshr: nO(ep.npshr),
    pn2Pct: 90,
    tanqueSel: 0,
    hfSucMan: null,
  };
}

/** Tabla de usos desde el JSON del formulario (tolerante: fila inválida se salta). */
function parseUsos(json: string): EpcIn['usos'] {
  try {
    const arr = JSON.parse(json || '[]') as Array<{ k: number; c: number; d: number }>;
    return Array.isArray(arr)
      ? arr
          .filter((u) => u && EP_USO_CAT[u.k] && Number(u.c) >= 0 && Number(u.d) >= 0)
          .map((u) => ({ k: u.k, c: Number(u.c) || 0, d: Number(u.d) || 0 }))
      : [];
  } catch {
    return [];
  }
}

/** Ramal con su Ø teórico, DN comercial y velocidad real (forma del viejo EpRamalCol). */
export interface EpRamalCol {
  diamCalcMm: number;
  dn: number;
  vReal: number;
}

/** Resultado del motor EPC + los alias que los paneles de verificación ya consumen (forma
 *  compatible con el EpVerifCalc viejo). Ej: calc.Pon = 56 (prueba de aceptación HU). */
export interface EpCalc extends EpcR {
  Qd: number;
  Qm3h: number;
  Qgpm: number;
  Qb: number;
  isRed: boolean;
  Hg: number;
  Hf: number;
  HMT: number;
  HfCrit: number;
  Phid: number;
  /** P al freno: hidráulica ÷ (η_bomba × η_motor). */
  Pfreno_w: number;
  Pfreno_hp: number;
  /** Entrada eléctrica del motor: coincide con la potencia absorbida (sin FS). */
  Pelec_w: number;
  Pelec_kw: number;
  Pins_hp: number;
  Pins_kw: number;
  Pon: number;
  Poff: number;
  PN2: number;
  Pon_bar: number;
  Poff_bar: number;
  PN2_bar: number;
  vsuc: number;
  vimp: number;
  Vu: number;
  Vt: number;
  autoNema: number;
  nemaSel: number;
  /** Serie/requisito/sugerencia y totales (P2/P3/P6): misma fuente que el motor. */
  potSerie: SeriePot;
  potReqHp: number;
  potReqKw: number;
  potSugHp: number;
  potSugKw: number;
  potFueraCatalogo: boolean;
  potSvcHpTot: number;
  potInstHpTot: number;
  peleKwSvcTot: number;
  peleKwInstTot: number;
  fsJust: string;
  fsAplicado: boolean;
  modBomba: string;
  potMaxCurvaHp: number | null;
  curvaEstado: 'sin-dato' | 'cumple' | 'no-cumple';
  curvaCaso: string | null;
  opPuntos: EpcR['opPuntos'];
  opPeor: EpcR['opPeor'];
  opMin: EpcR['opMin'];
  predimensionamiento: boolean;
  margenPct: number;
  pComercialOk: boolean;
  alertaPmax: boolean;
  hgOk: boolean;
  hfOk: boolean;
  pminOk: boolean;
  predOk: boolean;
  hmtOk: boolean;
  rSucColector: EpRamalCol;
  rImpColector: EpRamalCol;
  rSucBomba: EpRamalCol;
  rImpBomba: EpRamalCol;
  sucDiam: { dn: number; Vreal: number };
  impDiam: { dn: number; Vreal: number };
}

/** Cadena completa desde EPData. Ej: calcEpc(ep).pdesc = 53.23 (prueba de aceptación HU). */
export function calcEpc(ep: EPData): EpCalc {
  const r = calcularEpc(epEngineIn(ep));
  const Qd = r.qd;
  const ramalCol = (q: number, v: number, d: EpcDn): EpRamalCol => ({
    diamCalcMm: q > 0 ? Math.sqrt((4 * (q / 1000)) / (Math.PI * v)) * 1000 : 0,
    dn: d.dn,
    vReal: d.vreal,
  });
  const isRed = ep.modo === 'red';
  return {
    ...r,
    Qd,
    Qm3h: Qd * 3.6,
    Qgpm: Qd * 15.8503,
    Qb: r.qb,
    isRed,
    Hg: r.hg,
    Hf: isRed ? r.hfac + r.hfotros : r.hfac + r.hfotros + r.hfcis,
    HMT: r.hmt,
    HfCrit: ep.hfacs !== '' ? Math.max(r.hfac, n(ep.hfacs)) : r.hfac,
    Phid: r.phid,
    Pfreno_w: r.pb,
    Pfreno_hp: r.pbhp,
    Pelec_w: r.peleW,
    Pelec_kw: r.peleKw,
    Pins_hp: r.pins,
    Pins_kw: r.pinkw,
    Pon: r.ponMca,
    Poff: r.poffMca,
    PN2: r.pn2Mca,
    Pon_bar: r.ponBar,
    Poff_bar: r.poffBar,
    PN2_bar: r.pn2Bar,
    vsuc: r.vsuc,
    vimp: r.vimp,
    Vu: r.vu,
    Vt: r.vtkAdoptado,
    autoNema: r.potSugHp,
    nemaSel: r.potComHp,
    potSerie: r.seriePot,
    potReqHp: r.potReqHp,
    potReqKw: r.potReqKw,
    potSugHp: r.potSugHp,
    potSugKw: r.potSugKw,
    potFueraCatalogo: r.potFueraCatalogo,
    potSvcHpTot: r.potSvcHpTot,
    potInstHpTot: r.potInstHpTot,
    peleKwSvcTot: r.peleKwSvcTot,
    peleKwInstTot: r.peleKwInstTot,
    fsJust: r.fsJust,
    fsAplicado: r.fsAplicado,
    modBomba: r.modBomba,
    potMaxCurvaHp: r.potMaxCurvaHp,
    curvaEstado: r.curvaEstado,
    curvaCaso: r.curvaCaso,
    opPuntos: r.opPuntos,
    opPeor: r.opPeor,
    opMin: r.opMin,
    predimensionamiento: r.predimensionamiento,
    margenPct: r.potMargenPct,
    pComercialOk: r.potComHp >= r.pins,
    // Presión MÁXIMA comparada contra la PARADA (misma referencia: descarga) — nunca contra la HMT.
    // Límite único: el del Perfil si existe, si no la P máx. del sistema (evaluarPmax).
    alertaPmax: r.pmaxEval.exceso,
    hgOk: r.hg > 0,
    hfOk: r.hfotros >= 0 && r.hfac >= 0,
    pminOk: r.pmin > 0,
    predOk: isRed ? r.pred > 0 : r.zcis !== 0 || r.hfcis > 0,
    hmtOk: r.hmt > 0,
    rSucColector: ramalCol(r.qd, r.vsuc, r.dnSuc),
    rImpColector: ramalCol(r.qd, r.vimp, r.dnImp),
    rSucBomba: ramalCol(r.qb, r.vsuc, r.dnBs),
    rImpBomba: ramalCol(r.qb, r.vimp, r.dnB),
    sucDiam: { dn: r.dnSuc.dn, Vreal: r.dnSuc.vreal },
    impDiam: { dn: r.dnImp.dn, Vreal: r.dnImp.vreal },
  };
}
