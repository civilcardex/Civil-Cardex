import type { MemoriaTable } from './exportReportFinal.ts';
import type { EpcDn } from '../components/ep/epPipeSizing.ts';

const F = (n: number, d = 2): string => (Number.isFinite(n) ? n.toFixed(d) : '—');

/** Tabla «9. Diámetros sugeridos de las tuberías del equipo» de la memoria EPC (HTML V24):
 *  los 4 tramos con caudal, velocidad de diseño, diámetro interior, DN comercial adoptado
 *  (auto o manual) y velocidad real. Ej: Qd 12,80 L/s, V diseño 1,20 → DN 150 · Øint 154,1 mm · 0,69 m/s. */
export function tablaDiametrosSugeridos(c: {
  qd: number;
  qb: number;
  vsuc: number;
  vimp: number;
  dnSuc: EpcDn;
  dnImp: EpcDn;
  dnBs: EpcDn;
  dnB: EpcDn;
}): MemoriaTable {
  const tramos: Array<[string, number, number, EpcDn]> = [
    ['Colector de succión', c.qd, c.vsuc, c.dnSuc],
    ['Colector de impulsión', c.qd, c.vimp, c.dnImp],
    ['Succión por bomba', c.qb, c.vsuc, c.dnBs],
    ['Impulsión por bomba', c.qb, c.vimp, c.dnB],
  ];
  return {
    title: '9. Diámetros sugeridos de las tuberías del equipo',
    headers: [
      'Ramal',
      'Q (L/s)',
      'V diseño (m/s)',
      'Ø int. (mm)',
      'DN comercial (mm)',
      'V real (m/s)',
    ],
    rows: tramos.map(([n, q, v, d]) => [
      n,
      F(q, 3),
      F(v, 2),
      F(d.di, 1),
      `DN ${d.dn}`,
      F(d.vreal, 2),
    ]),
  };
}
