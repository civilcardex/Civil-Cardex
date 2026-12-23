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
  /** DN impuesto por el usuario (0/undefined = automático). */
  manual?: boolean;
  /** DN manual inexistente en el catálogo del material: se resolvió al automático y se avisa. */
  invalido?: boolean;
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

/** Diámetro ADOPTADO de un tramo: DN manual (del catálogo del material) si viene dado,
 *  si no el automático de selectDn. Es ESTE diámetro el que alimenta velocidad, pérdidas,
 *  NPSH y memoria. Ej: dnAdoptado(mat, 12.8, 1.2, 80) → DN 80 manual con su vreal. */
export function dnAdoptado(mat: MatEpc, qLps: number, vMs: number, dnSel?: number): EpcDn {
  if (dnSel && dnSel > 0) {
    const f = mat.d.find(([dn]) => dn === dnSel);
    if (f) {
      const a = (Math.PI / 4) * Math.pow(f[1] / 1000, 2);
      return { dn: f[0], di: f[1], pa: f[2], vreal: qLps / 1000 / a, manual: true };
    }
    return { ...selectDn(mat, qLps, vMs), invalido: true };
  }
  return selectDn(mat, qLps, vMs);
}
