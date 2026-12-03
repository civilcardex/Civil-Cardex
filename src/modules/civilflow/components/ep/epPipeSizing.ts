import type { MatEpc } from './epCatalog.ts';

/** Diámetro nominal elegido para un ramal: dn comercial, di interior (mm), pa presión
 *  admisible del material (null = según la unión), vreal velocidad resultante (m/s);
 *  fuera = true si el caudal supera la tabla completa. Ej: {dn:150, di:154.05, pa:98.4, vreal:0.69}. */
export interface EpcDn {
  dn: number;
  di: number;
  pa: number | null;
  vreal: number;
  fuera?: boolean;
}

/** selectDN: sobre el MATERIAL activo (12 DN hasta 300), primero con vreal ≤ v·1,15;
 *  si ninguno, el mayor con fuera=true. */
export function selectDn(mat: MatEpc, qLps: number, vMs: number): EpcDn {
  const qm3s = qLps / 1000;
  for (const [dn, di, pa] of mat.d) {
    const a = (Math.PI / 4) * Math.pow(di / 1000, 2);
    const vreal = qm3s / a;
    if (vreal <= vMs * 1.15) return { dn, di, pa, vreal };
  }
  const [dn, di, pa] = mat.d[mat.d.length - 1];
  return { dn, di, pa, vreal: qm3s / ((Math.PI / 4) * Math.pow(di / 1000, 2)), fuera: true };
}
