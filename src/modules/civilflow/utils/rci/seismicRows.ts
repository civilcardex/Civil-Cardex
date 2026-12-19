/** Recuentos de soportes sísmicos (RCI — Red Contra Incendio) para las tablas de la pestaña
 *  Sismo: riostras, restricciones, cuatro vías, acoples y holguras por tipología, para la
 *  memoria. Ej: una tipología sin red (`sin: true`) debe distinguirse de una calculada con
 *  cero riostras. */

import { PIPES } from '../../lib/rci/tables.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import { txt } from './RCIRowsModel2.ts';
import type {
  Edificio,
  PisoRow,
  RamalCalc,
  RciLocal,
  RciSp,
  Red,
  Tipologia,
} from '../../lib/rci/types.ts';

/* ============================ 7. Soportes sísmicos ============================ */

/** NFPA 13 cap. 18: separación máxima entre riostras laterales / longitudinales / de cuatro vías de un montante (m). */
export const SIS_LAT = 12.2;
export const SIS_LONG = 24.4;
export const SIS_4V = 7.6;

/**
 * Diámetro en pulgadas de una tubería comercial: catálogo PIPES del material o, si no está,
 * el parseo de la cadena de pulgadas ('2 1/2"' → 2.5). Ej: inchOf('Acero SCH 10', '4"') = 4.
 */
export function inchOf(mat: string, dn: unknown): number | null {
  const p = PIPES[mat] && PIPES[mat][String(dn)];
  if (p) return p.inch;
  return (
    parseFloat(
      String(dn)
        .replace(' 1/2', '.5')
        .replace(' 1/4', '.25')
        .replace('1/2', '0.5')
        .replace('3/4', '0.75'),
    ) || null
  );
}

/** Un tipo de tipología en el conteo sísmico (las longitudes y riostras que le corresponden). */
export interface SismoTip {
  id: string;
  /** Número de pisos que representa (una tipología implícita cuenta 1). */
  nF: number;
  /** Rango de pisos ("P1, P2, P3"); vacío en implícitas. */
  pisos?: string;
  /** true si la tipología aún no tiene red calculada. */
  sin?: boolean;
  /** Longitud total de tramos (troncales y secundarias, m). */
  Lm?: number;
  /** Riostras laterales de los tramos. */
  lat?: number;
  /** Riostras longitudinales de los tramos. */
  lon?: number;
  /** Ramales de 2½" o más (llevan riostra lateral). */
  ramG?: number;
  /** Longitud de esos ramales (m). */
  LrG?: number;
  /** Riostras laterales de los ramales grandes. */
  latR?: number;
  /** Ramales menores: llevan restricción. */
  restr?: number;
}

/** Una fila del desglose de holguras por diámetro: pulgadas y juego (50 mm, 100 mm desde 4"). */
interface SismoHolg {
  dn: string;
  i: number;
  mm: number;
}

/* ============================ Colgantes (NFPA 13 cap. 17) ============================ */

/** Separación máxima entre colgantes ≤7,6 m en montantes (base, pisos alternos y arriba). */
export const COLG_MONT = 7.6;

/** Tabla 17.4.2.2.1(a) del HTML (a confirmar en la edición vigente): [tope pulgadas, sep. máx. m]. */
const COLG_T: Record<'acero' | 'cpvc', [number, number][]> = {
  acero: [
    [1.25, 3.66],
    [99, 4.57],
  ],
  cpvc: [
    [0.75, 1.68],
    [1, 1.83],
    [1.25, 1.98],
    [1.5, 2.13],
    [2, 2.44],
    [2.5, 2.74],
    [99, 3.05],
  ],
};

/** Separación máxima entre colgantes (m) para material/Ø dados; null = sin criterio (PVC C900
 *  enterrado o diámetro no resoluble). Ej: colgSep('Acero SCH 40', '1"') = 3.66. */
export function colgSep(mat: unknown, dn: unknown): number | null {
  const m = txt(mat) || 'Acero SCH 40';
  if (/C900/.test(m)) return null;
  const i = inchOf(m, dn);
  if (!i) return null;
  const T = /CPVC/.test(m) ? COLG_T.cpvc : COLG_T.acero;
  return (T.find(([d]) => i <= d + 1e-9) || T[T.length - 1])[1];
}

export interface ColgTip {
  id: string;
  nF: number;
  pisos?: string;
  sin?: boolean;
  nR?: number;
  nT?: number;
  nRam?: number;
  nTr?: number;
}

export interface ColgK {
  tips: ColgTip[];
  hM: number;
  nM: number;
  abr: number;
  nC: number;
  tot: number;
  used: { mat: string; dn: string; sp: number; i: number }[];
}

/** Conteo indicativo de colgantes por tipología (port de colgConteo del HTML): ramales =
 *  max(ceil(Lr/sep), rociadores dibujados); tramos = max(1, ceil(L/sep)); montante = base +
 *  cada ≤7,6 m. Ej: el ejemplo da el total por tipología × pisos + cuarto de bombas. */
export function colgConteo(
  edif: Edificio,
  pisos: PisoRow[],
  sp: RciSp,
  redes?: Record<string, Red>,
): ColgK | null {
  if (!edif) return null;
  const tips: ColgTip[] = [];
  const usedMap = new Map<string, { mat: string; dn: string; sp: number; i: number }>();
  const registrar = (mat: unknown, dn: unknown): number | null => {
    const sp = colgSep(mat, dn);
    if (sp) {
      const matS = txt(mat) || 'Acero SCH 40';
      usedMap.set(`${matS}|${dn}`, {
        mat: matS,
        dn: String(dn),
        sp,
        i: inchOf(matS, dn) as number,
      });
    }
    return sp;
  };
  for (const t of Object.values(edif.typ)) {
    const implicit = (t.g as Tipologia & { implicit?: boolean }).implicit;
    if (!t.rd) {
      tips.push({ id: t.g.id, sin: true, nF: t.g.pisos.length || 1 });
      continue;
    }
    const red: Partial<Red> = (redes || {})[t.g.planta] || {};
    const nF = implicit ? 1 : t.g.pisos.length || 1;
    let nR = 0;
    for (const x of t.rd.rams) {
      const mat = txt((x.rEff || x.r).mat) || txt(red.mat) || 'Acero SCH 40';
      const dn = x.res ? x.res.dn : x.r.dn;
      const sp = registrar(mat, dn);
      const L = num(x.r.Lr) || 0;
      nR += sp && L > 0 ? Math.max(Math.ceil(L / sp), x.dib ?? x.fl ?? 1) : 0;
    }
    let nT = 0;
    for (const y of t.rd.tramos) {
      const dn = y.res && y.res.rows[0] ? (y.res.rows[0] as { dnUsed?: string }).dnUsed : y.t.dn;
      const sp = registrar(y.t.mat || 'Acero SCH 40', dn);
      const L = num(y.t.L) || 0;
      nT += sp && L > 0 ? Math.max(1, Math.ceil(L / sp)) : 0;
    }
    tips.push({
      id: t.g.id,
      nF,
      pisos: implicit ? '' : rangoTipologia(t.g, pisos),
      nR,
      nT,
      nRam: t.rd.rams.length,
      nTr: t.rd.tramos.length,
    });
  }
  const zs: number[] = [];
  for (const o of edif.pf) if (o.zT !== null) zs.push(o.zT);
  for (const o of edif.outs) zs.push(o.zS as number);
  const hM = zs.length ? Math.max(...zs) - edif.zBase : 0;
  const nM = Math.max(1, num(sp.num) || 1);
  registrar(edif.M.mat, edif.dnM);
  const abr = hM > 0.9 ? nM * (1 + Math.ceil(hM / COLG_MONT)) : 0;
  let nC = 0;
  for (const r of edif.cuarto || []) {
    const dn = r.dn === 'auto' ? edif.dnM : r.dn;
    const sp = registrar(r.mat, dn);
    const L = num(r.L) || 0;
    nC += sp && L > 0 ? Math.max(1, Math.ceil(L / sp)) : 0;
  }
  const tot =
    tips.filter((t) => !t.sin).reduce((a, t) => a + ((t.nR || 0) + (t.nT || 0)) * t.nF, 0) + nC;
  return {
    tips,
    hM,
    nM,
    abr,
    nC,
    tot,
    used: [...usedMap.values()].sort((a, b) => a.mat.localeCompare(b.mat) || a.i - b.i),
  };
}

/** Conteo sísmico completo: por tipología, altura del montante, penetraciones, cuatro vías,
 *  acoples y holguras por diámetro. null sin edificio. */
export interface SismoK {
  tips: SismoTip[];
  /** Altura del montante: cota máxima (derivación o salida) − base (m). */
  hM: number;
  /** Penetraciones de losa (pisos sobre la base − 1). */
  nPen: number;
  /** ¿Restricción en penetración de losa? (local.losaRestr distinto de "No"). */
  losaR: boolean;
  /** Riostras de cuatro vías adicionales por altura (0 con restricción de losa). */
  fourInt: number;
  /** Riostras de cuatro vías por montante: nM·(1 + fourInt). */
  four: number;
  /** Acoples flexibles: nM·(2 + 2·nPen). */
  acop: number;
  /** Longitud del cuarto de bombas (m). */
  Lc: number;
  /** Riostras laterales del cuarto. */
  latC: number;
  /** Número de montantes (sp.num). */
  nM: number;
  /** Holguras por diámetro, de menor a mayor (50 mm; 100 mm desde 4"). */
  holg: SismoHolg[];
}

/** "P2 – P3" (o la lista corta) de los pisos de una tipología, para tablas de tipologías/sismo. */
export function rangoTipologia(g: Tipologia, rows: PisoRow[]): string {
  const n: string[] = [];
  for (const i of g.pisos) n.push(String(rows[i]?.nombre || '(sin nombre)'));
  return n.length <= 3 ? n.join(', ') : `${n[0]} a ${n[n.length - 1]} (${n.length})`;
}

/** Conteo indicativo de soportes sísmicos (NFPA 13 cap. 18) por tipología: riostras,
 *  restricciones, cuatro vías por altura, acoples y holguras. Ej: el ejemplo (montante de
 *  14.7 m con restricción de losa) da four = 1 y acop = 6. */
export function sismoConteo(
  edif: Edificio,
  pisos: PisoRow[],
  sp: RciSp,
  local: RciLocal,
  redes?: Record<string, Red>,
): SismoK | null {
  const tips: SismoTip[] = [];
  for (const t of Object.values(edif.typ)) {
    const implicit = (t.g as Tipologia & { implicit?: boolean }).implicit;
    if (!t.rd) {
      tips.push({ id: t.g.id, sin: true, nF: t.g.pisos.length || 1 });
      continue;
    }
    const red: Partial<Red> = (redes || {})[t.g.planta] || {};
    const nF = implicit ? 1 : t.g.pisos.length || 1;
    let Lm = 0;
    for (const y of t.rd.tramos) Lm += num(y.t.L) || 0;
    const ramG: RamalCalc[] = [];
    let LrG = 0;
    let latR = 0;
    for (const x of t.rd.rams) {
      const dn = x.res ? x.res.dn : x.r.dn;
      if ((inchOf(txt((x.rEff || x.r).mat) || txt(red.mat), dn) || 0) >= 2.5) {
        ramG.push(x);
        const Lr = num(x.r.Lr) || 0;
        LrG += Lr;
        latR += Math.max(1, Math.ceil(Lr / SIS_LAT));
      }
    }
    const lat = Lm > 0 ? Math.max(1, Math.ceil(Lm / SIS_LAT)) : 0;
    const lon = Lm > 0 ? Math.max(1, Math.ceil(Lm / SIS_LONG)) : 0;
    tips.push({
      id: t.g.id,
      nF,
      pisos: implicit ? '' : rangoTipologia(t.g, pisos),
      Lm,
      lat,
      lon,
      ramG: ramG.length,
      LrG,
      latR,
      restr: t.rd.rams.length - ramG.length,
    });
  }
  const zs: number[] = [];
  for (const o of edif.pf) if (o.zT !== null) zs.push(o.zT);
  for (const o of edif.outs) zs.push(o.zS as number);
  const hM = zs.length ? Math.max(...zs) - edif.zBase : 0;
  let nConT = 0;
  for (const o of edif.pf) if (o.zT !== null && o.zT > edif.zBase + 0.5) nConT++;
  const nPen = Math.max(0, nConT - 1);
  let Lc = 0;
  for (const r of edif.cuarto || []) Lc += num(r.L) || 0;
  const nM = Math.max(1, num(sp.num) || 1);
  const dns = new Map<string, number>();
  const addDn = (mat: unknown, dn: unknown): void => {
    const i = inchOf(txt(mat), dn);
    if (i) dns.set(String(dn), i);
  };
  for (const t of Object.values(edif.typ)) {
    if (!t.rd) continue;
    for (const x of t.rd.rams) addDn((x.rEff || x.r).mat, x.res ? x.res.dn : x.r.dn);
    for (const y of t.rd.tramos)
      addDn(
        y.t.mat,
        y.res && y.res.rows[0] ? (y.res.rows[0] as { dnUsed?: string }).dnUsed : y.t.dn,
      );
  }
  addDn(edif.M.mat, edif.dnM);
  for (const r of edif.cuarto || []) addDn(r.mat, r.dn);
  const losaR = local.losaRestr !== 'No';
  const fourInt = hM > 0.9 && !losaR ? Math.max(0, Math.ceil(hM / SIS_4V) - 1) : 0;
  const holg: SismoHolg[] = [];
  const pares = [...dns.entries()].sort((a, b) => a[1] - b[1]);
  for (const [dn, i] of pares) holg.push({ dn, i, mm: i >= 4 ? 100 : 50 });
  return {
    tips,
    hM,
    nPen,
    losaR,
    fourInt,
    four: hM > 0.9 ? nM * (1 + fourInt) : 0,
    acop: hM > 0.9 ? nM * (2 + 2 * nPen) : 0,
    Lc,
    latC: Lc > 0 ? Math.max(1, Math.ceil(Lc / SIS_LAT)) : 0,
    nM,
    holg,
  };
}
