/**
 * Áreas tributarias y caudal propio de bajantes de aguas lluvias (ll (Lluvias)): override manual
 * del bajante, área parcial, material común de cubierta y reparto del "Área Otras" del canal.
 * Ej: dos bajantes con "Otras" 10 m² reparten 10 → 5 y 5 m² sin perder centavos.
 */
import { cDeCubierta } from '../../constants/engineeringDataMaterials.ts';
import { chequeoBajanteLluvia } from '../calcRainwater.ts';

/** Override manual (tabla Diseño de lluvias) de un bajante de aguas lluvias: áreas, intensidad
 *  (mm/h), material de cubierta — lo escrito a mano manda sobre lo del dibujo. */
export interface BajanteLl {
  bajante?: string;
  id?: string;
  areaAcumulada?: number;
  /** Área de "Otras" superficies (m²) que también le llueven encima al bajante, editable a mano; arranca en 0. */
  areaOtras?: number;
  areaParcial?: number;
  intensidad?: number;
  coeficienteC?: number;
  /** Material de cubierta (nombre completo) — C efectivo derivado del catálogo. */
  materialCubierta?: string;
}

/** Caudal (Q (Caudal), L/s) de un bajante de lluvias (ll (Lluvias)): manda el valor escrito a mano; si no, el cálculo con el área; sin material de cubierta elegido da 0 (no se inventa). */
export function qBajanteLl(
  bajante: { id?: string; code?: string; area_m2?: number; caudal?: number },
  manual?: BajanteLl | null,
  areaPisoFallback = 0,
): number {
  // Requisito ABSOLUTO del material de cubierta (decisión del usuario): sin material elegido
  // no hay Q — ni con caudal manual del dibujo ni con override de áreas (antes C=1 implícito).
  const C = cDeCubierta(manual?.materialCubierta ?? '');
  if (!C) return 0;
  if (bajante.caudal != null && bajante.caudal > 0) return bajante.caudal;
  if (manual) {
    const areaParcial = manual.areaParcial ?? bajante.area_m2 ?? 0;
    const areaTotal = areaParcial + (manual.areaOtras ?? 0);
    if (areaTotal > 0) {
      return chequeoBajanteLluvia({
        areaAcumulada: areaTotal,
        intensidad: manual.intensidad ?? 100,
        coeficienteC: C,
      }).Q;
    }
  }
  const area = bajante.area_m2 || areaPisoFallback || 0;
  if (area <= 0) return 0;
  return chequeoBajanteLluvia({ areaAcumulada: area, intensidad: 100, coeficienteC: C }).Q;
}

/** Área que aporta un bajante de lluvias (ll (Lluvias)) (m²): la del dibujo; si no, la del glifo; si no, la escrita a mano. */
export function areaParcialBajanteLl(
  areaDibujo: number | undefined,
  areaGlifo: number | undefined,
  manual?: { areaParcial?: number } | null,
): number {
  return areaDibujo || areaGlifo || manual?.areaParcial || 0;
}

/** Material de cubierta que comparten TODOS los bajantes que alimentan a un canal: si mezclan materiales (o ninguno lo tiene) devuelve '' — sin material no hay coeficiente de escorrentía y el cálculo no arranca. */
export function materialComun(materiales: Array<string | undefined>): string {
  const primero = materiales[0];
  if (!primero) return '';
  return materiales.every((m) => m === primero) ? primero : '';
}

/** Suma del área "Otras" (m²) de los bajantes que alimentan a un canal (los que no tengan nada cuentan 0). */
export function sumaOtrasAsociados(overrides: Array<{ areaOtras?: number } | undefined>): number {
  return overrides.reduce((s, o) => s + (o?.areaOtras ?? 0), 0);
}

/** Reparte el "Área Otras" del canal entre los N bajantes que lo alimentan (en centavos de m² para que la suma sea exacta; se puede repetir sin duplicar). */
export function repartirOtrasCanal(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor((total * 100) / n) / 100; // centavos de m² para evitar flotantes
  const vals = Array.from({ length: n }, () => base);
  const residuo = Math.round((total - base * n) * 100) / 100;
  vals[0] = Math.round((vals[0] + residuo) * 100) / 100;
  return vals;
}
