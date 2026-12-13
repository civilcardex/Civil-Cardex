import type { MemoriaTable } from './exportReportFinal.ts';
import { PVC_SCH40, selectDN } from '../components/ep/calcs.ts';
import { entradaPor } from './diamLookup';
import { dec } from './parseDecimal.ts';
import { fmtGuion } from './formatUtils.ts';

const or = (v: string | number | undefined | null): string =>
  v === '' || v == null ? '—' : String(v);

/** Diámetro calculado de un ramal del equipo de presión (ep, Equipo de Presión) para un caudal y una velocidad de
 * diseño. Ej: Q = 5 L/s (litros por segundo) a 1,5 m/s → diámetro calculado ≈ 65 mm. */
export function ramalCol(
  qLps: number,
  vDiseno: number,
): { diamCalcMm: number; dn: number; vReal: number } {
  const Qm3s = qLps / 1000;
  const diamCalcM = Math.sqrt((4 * Qm3s) / (Math.PI * vDiseno));
  const diamCalcMm = diamCalcM * 1000;
  const entry = selectDN(qLps, vDiseno);
  return { diamCalcMm, dn: entry.dn, vReal: entry.Vreal };
}

/** Arma las dos tablas de diámetros del equipo de presión (ep, Equipo de Presión) para la memoria, desde la física
 * compartida (epBase en equipmentRows). Ej: con Qd = 5 L/s y velocidad de diseño 1,5 m/s, el diámetro calculado
 * sale ≈ 65 mm. */
export function construirTablasDiametrosEP(args: {
  base: { Qd: number; Qb: number; vsuc: number; vimp: number };
  dnsuc: string;
  dnimp: string;
}): [MemoriaTable, MemoriaTable] {
  const { Qd, Qb, vsuc, vimp } = args.base;
  const rSucColector = ramalCol(Qd, vsuc);
  const rImpColector = ramalCol(Qd, vimp);
  const rSucBomba = ramalCol(Qb, vsuc);
  const rImpBomba = ramalCol(Qb, vimp);

  const fmtMm = fmtGuion(true, 1);
  const fmtMs = fmtGuion();
  const fmtLps = fmtGuion(true, 3);

  const resolveDiam = (userDN: number, v: number) => {
    if (userDN > 0) {
      const entry = entradaPor(PVC_SCH40, 'dn', userDN);
      if (entry) {
        const A = (Math.PI * Math.pow(entry.dInt / 1000, 2)) / 4;
        return { dn: entry.dn, Vreal: Qd > 0 ? Qd / 1000 / A : 0 };
      }
    }
    return selectDN(Qd, v);
  };
  const sucDiam = resolveDiam(dec(args.dnsuc), vsuc);
  const impDiam = resolveDiam(dec(args.dnimp), vimp);

  const diametrosUsuario: MemoriaTable = {
    title: 'Equipo presión — diámetros seleccionados por el usuario',
    headers: ['Parámetro', 'Valor', 'Unidad'],
    rows: [
      ['Tubería de succión', or(args.dnsuc), 'mm DN'],
      ['Velocidad real en succión', fmtMs(sucDiam.Vreal), 'm/s'],
      ['Tubería de impulsión', or(args.dnimp), 'mm DN'],
      ['Velocidad real en impulsión', fmtMs(impDiam.Vreal), 'm/s'],
    ],
  };

  const diametrosNominales: MemoriaTable = {
    title: 'Equipo presión — diámetros nominales de tuberías del equipo',
    headers: ['Ramal', 'Q (L/s)', 'V diseño (m/s)', 'D calc (mm)', 'DN (mm)', 'V real (m/s)'],
    rows: [
      [
        'Succión colector (Qd)',
        fmtLps(Qd),
        String(vsuc),
        fmtMm(rSucColector.diamCalcMm),
        String(rSucColector.dn),
        fmtMs(rSucColector.vReal),
      ],
      [
        'Impulsión colector (Qd)',
        fmtLps(Qd),
        String(vimp),
        fmtMm(rImpColector.diamCalcMm),
        String(rImpColector.dn),
        fmtMs(rImpColector.vReal),
      ],
      [
        'Succión por bomba (Qb)',
        fmtLps(Qb),
        String(vsuc),
        fmtMm(rSucBomba.diamCalcMm),
        String(rSucBomba.dn),
        fmtMs(rSucBomba.vReal),
      ],
      [
        'Impulsión por bomba (Qb)',
        fmtLps(Qb),
        String(vimp),
        fmtMm(rImpBomba.diamCalcMm),
        String(rImpBomba.dn),
        fmtMs(rImpBomba.vReal),
      ],
    ],
  };

  return [diametrosUsuario, diametrosNominales];
}
