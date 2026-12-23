/**
 * Filas de diseño hidráulico de aguas lluvias (ll (Lluvias)): por tramo calcula diámetro de
 * Manning, velocidad, tirantes (Yc/Yn), Froude (numero adimensional de regimen) y fuerza tractiva.
 * Ej: ramal con Q = 2 L/s, S = 1 % y n = 0.013 obtiene su Dcalc en pulgadas y chequeo 'Ok'/'No cumple'.
 */
import type { Tramo } from '../../context/tramosReducer';
import { diametroManning } from '../calcSanitaryCore.ts';
import { calcHydraulicCheck } from '../hydraulicCheck.ts';
import { compareTramosPisoDesc } from '../componentHelpers.tsx';
import { DIAM_OPTIONS } from '../../constants';
import { perfilDe } from '../../constants/countryStandards.ts';

/** Fila de la tabla de diseño de aguas lluvias: Q, diámetros (calculado/disponible/interno
 *  mm), velocidad y tirantes (crítico/normal, Froude (numero adimensional de regimen)) + chequeos. */
export interface LlRow {
  tKey: string;
  id: string;
  piso: number;
  desde?: string;
  hasta?: string;
  bajantesAsociadas: string[];
  Q: number;
  n: number;
  sVal: number;
  DcalcPulg: number;
  DdisPulg: number;
  chequeoD: string;
  DintMm: number;
  Qo: number;
  Vo: number;
  qqo: number;
  Vreal: number;
  chequeoV: string;
  Yc: number;
  Yn: number;
  Froude: number;
  tipoFlujo: string;
  Ymax: number;
  chequeoYn: string;
  fuerzaTractiva: number;
  chequeoFT: string;
}

/**
 * Fila de diseño hidráulico por tramo para aguas lluvias — mismas fórmulas que DisenoLluvias
 * (Manning (formula de flujo en tuberia) + Froude (numero adimensional de regimen) + fuerza tractiva),
 * ordenadas piso descendente.
 */
export function computeLlRows(
  displayTramos: Tramo[],
  qMap: Record<string, number>,
  associations: Record<string, string[]>,
  pais?: string,
): LlRow[] {
  return displayTramos.toSorted(compareTramosPisoDesc).map((t) => {
    const tKey = t._key ?? '';
    const n = t.nmaning ?? 0;
    const sVal = t.sPercent ?? 0;
    const S = sVal != null && sVal > 0 ? sVal / 100 : null;
    const Q = qMap[tKey] || 0;
    const dSel = DIAM_OPTIONS.find((d) => d.pulg === (t.diamDisPulg || 0)) || null;
    let DcalcPulg = 0;
    const DdisPulg = dSel ? dSel.pulg : 0;
    const DintMm = dSel ? dSel.mm : 0;
    let Qo = 0,
      Vo = 0,
      qqo = 0;
    let Vreal = 0,
      chequeoV = '—';
    let Yc = 0,
      Yn = 0,
      Froude = 0,
      tipoFlujo = '—',
      Ymax = 0,
      chequeoYn = '—';
    let fuerzaTractiva = 0,
      chequeoFT = '—';
    if (Q > 0 && S != null && S > 0 && n != null && n > 0) {
      DcalcPulg = Math.round(((diametroManning(Q / 1000, n, S) * 1000) / 25.4) * 100) / 100;
    }
    if (Q > 0 && S != null && S > 0 && n != null && n > 0 && DintMm > 0) {
      const perfil = perfilDe(pais);
      const hc = calcHydraulicCheck({
        Q,
        S,
        n,
        DintMm,
        dnNominal: dSel ? String(dSel.pulg) : undefined,
        lim: perfil?.san,
        sinPerfil: !perfil,
      });
      Qo = hc.Qo;
      Vo = hc.Vo;
      qqo = hc.qqo;
      Vreal = hc.Vreal;
      chequeoV = hc.chequeoV;
      Yc = hc.Yc;
      Yn = hc.Yn;
      Froude = hc.Froude;
      tipoFlujo = hc.tipoFlujo;
      Ymax = hc.Ymax;
      chequeoYn = hc.chequeoYn;
      fuerzaTractiva = hc.fuerzaTractiva;
      chequeoFT = hc.chequeoFT;
    }
    return {
      tKey,
      id: t.id || tKey,
      piso: t.piso,
      desde: t.desde,
      hasta: t.hasta,
      bajantesAsociadas: associations[tKey] || [],
      Q,
      n,
      sVal,
      DcalcPulg,
      DdisPulg,
      // Chequeo de diámetro (como red sanitaria): D diseño >= D calculado; REQ: incompleto
      // (sin D diseño o sin D calculado) = 'No cumple' — fuera el '—'.
      chequeoD:
        DdisPulg > 0 && DcalcPulg > 0 ? (DdisPulg >= DcalcPulg ? 'Ok' : 'No cumple') : 'No cumple',
      DintMm,
      Qo,
      Vo,
      qqo,
      Vreal,
      chequeoV,
      Yc,
      Yn,
      Froude,
      tipoFlujo,
      Ymax,
      chequeoYn,
      fuerzaTractiva,
      chequeoFT,
    };
  });
}
