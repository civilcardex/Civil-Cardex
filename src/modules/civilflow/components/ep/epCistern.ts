/** Cisterna del módulo EP (Equipos de Presión): consumo diario, volúmenes, geometría de los
 *  compartimentos, sumergencia de la succión (ANSI/HI 9.8: American National Standards
 *  Institute / Hydraulic Institute) y reposición por la acometida. Vive aparte del motor
 *  general para poder probar la cisterna sin arrastrar bombas, NPSH ni potencias.
 *  Ej: 192 hab × 150 L/d, 1 día y 36 m³ de RCI (Red Contra Incendio) → 2 × 3,80 × 1,90 m. */

/** Geometría y operación de la cisterna calculadas: alturas por banda (hs/hrci/subS/hu/hbl),
 *  dimensiones internas (nC compartimentos de lC×bC), sumergencia ANSI/HI 9.8 (dS/vS/frS/subS),
 *  volúmenes (vuR útil, vmuerto muerto, vgeo construido), cotas (zFondo/zToma/zNAV/zLosa) y
 *  reposición (qrep necesario vs qa acometida; repOk veredicto; tLlen horas de llenado). */
export interface EpcCis {
  hu: number;
  hs: number;
  hbl: number;
  hsum: number;
  qa: number | null;
  nC: number;
  bC: number;
  lC: number;
  An: number;
  A: number;
  vuR: number;
  hrci: number;
  dS: number;
  vS: number;
  frS: number;
  subS: number;
  hTot: number;
  vgeo: number;
  vmuerto: number;
  zToma: number;
  zFondo: number;
  zNAV: number;
  zLosa: number;
  qrep: number;
  repOk: boolean | null;
  tLlen: number | null;
}

/** Entrada del cálculo de cisterna: filas de usos (cantidad × dotación), días de autonomía,
 *  reserva contra incendio, alturas de la ficha, acometida y el DN (diámetro nominal) interior
 *  de succión ya elegido por el motor (mm). Ej: {usos:[{c:192,d:150}], diasauto:1}. */
export interface CisIn {
  modo: 'red' | 'cis';
  usos: ReadonlyArray<{ c?: number; d?: number }>;
  diasauto: number;
  vincendio: number;
  cisHu: number;
  cisHs: number;
  cisBl: number;
  cisHsum: number;
  cisQa: number | null;
  cisDc: boolean;
  zcis: number;
  qd: number;
  /** Diámetro interior de la succión en mm (el DN ya seleccionado, no el nominal). */
  dSucMm: number;
}

/** Resultado de cisterna: el consumo y los volúmenes se calculan siempre (el motor los ecoa
 *  aunque el modo sea red); la geometría solo existe en modo cisterna. */
export interface CisR {
  cdia: number;
  vcisCons: number;
  vcisTot: number;
  cis: EpcCis | null;
}

/** Sube al siguiente múltiplo de 0,05 m (dimensiones comerciales en planta). La tolerancia
 *  1e-9 evita que un valor ya exacto suba un paso por error de coma flotante.
 *  Ej: 1,90 → 1,90; 1,9000001 → 1,95. */
const c05 = (x: number): number => Math.ceil(x / 0.05 - 1e-9) * 0.05;

/** Calcula la cisterna de agua potable: volumen de consumo, compartimentos rectangulares
 *  redondeados a 0,05 m, sumergencia de la succión y reposición. En modo red devuelve
 *  `cis: null` pero conserva los volúmenes. Ej: 192 hab × 150 L/d y 36 m³ RCI → 75,7 m³. */
export function calcularCisterna(ent: CisIn): CisR {
  const red = ent.modo === 'red';
  const cdia = ent.usos.reduce((a, u) => a + (u.c || 0) * (u.d || 0), 0);
  const vcisCons = cdia * ent.diasauto;
  const vcisTot = vcisCons + ent.vincendio;
  let cis: EpcCis | null = null;
  if (!red) {
    const hu = Math.max(0.3, ent.cisHu);
    const hs = Math.max(0, ent.cisHs);
    const hbl = Math.max(0, ent.cisBl);
    const hsum = Math.min(24, Math.max(1, ent.cisHsum));
    const nC = ent.cisDc ? 2 : 1;
    const cAreaN = vcisCons / 1000 / hu;
    const Ac = cAreaN / nC;
    const bC = Ac > 0 ? c05(Math.sqrt(Ac / 2)) : 0;
    const lC = bC > 0 ? c05(Ac / bC) : 0;
    const A = nC * bC * lC;
    const hrci = A > 0 ? ent.vincendio / 1000 / A : 0;
    const dS = ent.dSucMm / 1000;
    const vS = ent.qd / 1000 / ((Math.PI * dS * dS) / 4);
    const frS = vS / Math.sqrt(9.81 * dS);
    const subS = dS * (1 + 2.3 * frS);
    const hTot = hs + hrci + subS + hu + hbl;
    const vgeo = A * hTot;
    const vmuerto = A * (hs + subS);
    const zToma = ent.zcis - subS;
    const zFondo = zToma - hrci - hs;
    const zNAV = ent.zcis + hu;
    const zLosa = zNAV + hbl;
    const qrep = cdia / (hsum * 3600);
    const repOk = ent.cisQa == null ? null : ent.cisQa >= qrep - 1e-9;
    const tLlen = ent.cisQa != null && ent.cisQa > 0 ? vcisCons / ent.cisQa / 3600 : null;
    cis = {
      hu,
      hs,
      hbl,
      hsum,
      qa: ent.cisQa,
      nC,
      bC,
      lC,
      An: cAreaN,
      A,
      vuR: A * hu,
      hrci,
      dS,
      vS,
      frS,
      subS,
      hTot,
      vgeo,
      vmuerto,
      zToma,
      zFondo,
      zNAV,
      zLosa,
      qrep,
      repOk,
      tLlen,
    };
  }
  return { cdia, vcisCons, vcisTot, cis };
}
