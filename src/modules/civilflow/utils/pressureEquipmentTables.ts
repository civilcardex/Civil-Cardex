import type { MemoriaTable } from './exportReportFinal.ts';
import type { EpcDn } from '../components/ep/epPipeSizing.ts';
import { fmtGuion } from './formatUtils.ts';

/** Formateador de los 4 tramos ADOPTADOS del motor EPC (sin cálculo propio: lo que la
 *  pestaña adoptó —auto o manual— es lo que va a la memoria). Una tabla de adoptados con
 *  origen y velocidad real, sin duplicar la tabla de diámetros de la pantalla. */
export function construirTablasDiametrosEP(calc: {
  qd: number;
  qb: number;
  vsuc: number;
  vimp: number;
  dnSuc: EpcDn;
  dnImp: EpcDn;
  dnBs: EpcDn;
  dnB: EpcDn;
}): [MemoriaTable, MemoriaTable] {
  const fmtMm = fmtGuion(true, 1);
  const fmtMs = fmtGuion();
  const fmtLps = fmtGuion(true, 3);
  const calcMm = (q: number, v: number): number =>
    q > 0 && v > 0 ? Math.sqrt((4 * (q / 1000)) / (Math.PI * v)) * 1000 : 0;
  const tramos: Array<[string, number, number, EpcDn]> = [
    ['Succión colector (Qd)', calc.qd, calc.vsuc, calc.dnSuc],
    ['Impulsión colector (Qd)', calc.qd, calc.vimp, calc.dnImp],
    ['Succión por bomba (Qb)', calc.qb, calc.vsuc, calc.dnBs],
    ['Impulsión por bomba (Qb)', calc.qb, calc.vimp, calc.dnB],
  ];
  const adoptados: MemoriaTable = {
    title: 'Equipo presión — diámetros adoptados de tuberías del equipo',
    headers: [
      'Ramal',
      'Q (L/s)',
      'V diseño (m/s)',
      'D calc (mm)',
      'DN adoptado (mm)',
      'V real (m/s)',
    ],
    rows: tramos.map(([nombre, q, v, d]) => [
      nombre,
      fmtLps(q),
      String(v),
      fmtMm(calcMm(q, v)),
      String(d.dn),
      fmtMs(d.vreal),
    ]),
  };
  const origen: MemoriaTable = {
    title: 'Equipo presión — origen de los diámetros adoptados',
    headers: ['Parámetro', 'Valor', 'Unidad'],
    rows: tramos.flatMap(([nombre, , , d]) => [
      [
        nombre,
        d.manual
          ? `DN ${d.dn} · Manual`
          : d.invalido
            ? `DN ${d.dn} · Auto (manual inválido)`
            : `DN ${d.dn} · Auto`,
        'mm DN',
      ],
      [`Velocidad real ${nombre.toLowerCase()}`, fmtMs(d.vreal), 'm/s'],
    ]),
  };
  return [origen, adoptados];
}
