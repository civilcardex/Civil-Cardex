/**
 * Criterios geométricos de soportes y riostras RCI (Red Contra Incendio), compartidos por la
 * página de Soportes, el chequeo de cierre del dibujo, Verificaciones y el informe: una sola
 * tabla de separaciones para no divergir. Ej: separacionMaxColgante('Acero SCH 40', '1"') = 3,66.
 */
import { PIPES } from '../tables';

/** Separación máxima entre colgantes en montantes (m): base, pisos alternos y parte superior. */
export const COLG_MONT = 7.6;

/** NFPA 13 cap. 18: separación máxima (m) de las restricciones sísmicas y distancia al extremo. */
export const SIS_LIMITES = {
  transversal: 12.2,
  longitudinal: 24.4,
  cuatroVias: 7.6,
  extremoTransversal: 1.8,
  extremoLongitudinal: 12.2,
} as const;

/** Tabla 17.4.2.2.1(a) (a confirmar en la edición vigente): [tope pulgadas, sep. máx. m]. */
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

/**
 * Diámetro en pulgadas de una tubería comercial: catálogo PIPES del material o, si no está,
 * el parseo de la cadena de pulgadas ('2 1/2"' → 2.5). Ej: inchTuberia('Acero SCH 10', '4"') = 4.
 */
export function inchTuberia(mat: string, dn: unknown): number | null {
  const s = String(dn ?? '')
    .replace(/[″”]/g, '"')
    .trim();
  if (!s) return null;
  const directo = PIPES[mat]?.[s]?.inch;
  if (directo) return directo;
  const m = s.match(/^(\d+(?:\.\d+)?)(?:\s+(\d+)\s*\/\s*(\d+))?/);
  if (!m) return null;
  const v = Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
  return v > 0 ? v : null;
}

/**
 * Separación máxima entre colgantes de gravedad (m) para material/Ø dados; null = sin criterio
 * (PVC C900 enterrado o diámetro no resoluble). Ej: separacionMaxColgante('Acero SCH 40', '1"') = 3.66.
 */
export function separacionMaxColgante(mat: unknown, dn: unknown): number | null {
  const m = String(mat ?? '').trim() || 'Acero SCH 40';
  if (/C900/.test(m)) return null;
  const i = inchTuberia(m, dn);
  if (!i) return null;
  const T = /CPVC/.test(m) ? COLG_T.cpvc : COLG_T.acero;
  return (T.find(([d]) => i <= d + 1e-9) || T[T.length - 1])[1];
}

/**
 * Distancia máxima (m) del último colgante de gravedad al rociador extremo: 0,90 para 1″ y
 * 1,20 para 1¼″ o más. Null si el Ø no se resuelve.
 */
export function extremoMaxColgante(mat: unknown, dn: unknown): number | null {
  const i = inchTuberia(String(mat ?? '').trim() || 'Acero SCH 40', dn);
  if (!i) return null;
  return i <= 1 ? 0.9 : 1.2;
}

/**
 * Límite de separación (m) de una restricción sísmica por tipo; null si no hay criterio.
 * Ej: limiteSismico('transversal') = 12,20.
 */
export function limiteSismico(tipo: 'transversal' | 'longitudinal' | 'cuatroVias'): number | null {
  return SIS_LIMITES[tipo];
}

/**
 * Distancia máxima (m) al extremo remoto de una restricción sísmica; null si no aplica.
 * Ej: extremoSismico('longitudinal') = 12,20.
 */
export function extremoSismico(tipo: 'transversal' | 'longitudinal' | 'cuatroVias'): number | null {
  if (tipo === 'transversal') return SIS_LIMITES.extremoTransversal;
  if (tipo === 'longitudinal') return SIS_LIMITES.extremoLongitudinal;
  return null;
}
