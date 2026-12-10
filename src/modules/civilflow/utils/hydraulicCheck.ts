import {
  relacionesHidraulicas,
  caudalTuboLleno,
  velocidadTuboLleno,
  tipoRegimen,
  numeroFroude,
  fuerzaTractiva as fuerzaTractivaCore,
  tiranteCritico,
  tiranteHidraulico,
} from './calcSanitaryCore.ts';
import { V_MIN, V_MAX, Y_D_MAX, FUERZA_TRACTIVA_MIN } from '../constants';
import { round2 } from '../../../utils/round.ts';

/** Límites de chequeo sanitario. `ref` cuando el país solo aporta un criterio de la app. */
export interface LimitesSan {
  vMin: number;
  vMax: number;
  ydMax: number;
  ftMin: number;
  ftRec: number;
}

interface HydraulicResult {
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
  /** Nivel FT: 'O.K.' (> recomendado), 'RECOMENDADO' (entre mínimo inclusive y recomendado) o 'NO CUMPLE' (< mínimo). */
  nivelFT: string;
  /** Pendiente mínima exigida (%) para el diámetro del tramo, o null si no hay tabla para el país. */
  pendMinima: number | null;
  chequeoS: string;
}

interface HydraulicParams {
  Q: number;
  S: number;
  n: number;
  DintMm: number;
}

/**
 * Chequeo hidráulico completo de un tramo san (Sanitaria): calcula Qo (L/s), Vo (m/s), Yc/Yn (mm),
 * Froude (numero adimensional de regimen) y fuerza tractiva (kg/m²). Evalúa todos los límites sobre
 * valores sin redondear (salida a 2 decimales); si `sinPerfil` es true o falta `lim`, todos los
 * chequeos quedan en `'PENDIENTE'`.
 * Ej: Q = 1.5 L/s, S = 0.01 m/m, n = 0.009, DintMm = 101.6 → Qo = 7.78 L/s, Vreal = 0.62 m/s, Yn = 35.1 mm.
 * @param params.Q - Q (Caudal) de diseño en L/s.
 * @param params.S - Pendiente en m/m (1 % = 0.01).
 * @param params.n - Rugosidad Manning (formula de flujo en tuberia).
 * @param params.DintMm - Diámetro interno en mm.
 * @returns Magnitudes redondeadas a 2 decimales y banderas `'O.K.'` / `'RECOMENDADO'` / `'NO CUMPLE'` / `'PENDIENTE'`.
 */
export function calcHydraulicCheck({
  Q,
  S,
  n,
  DintMm,
  dnNominal,
  lim,
  pendMin,
  sinPerfil,
}: HydraulicParams & {
  /** Diámetro NOMINAL (pulgadas, del catálogo) para buscar tablas normativas. Nunca se infiere
   *  dividiendo el diámetro interior entre 25,4: dos materiales con el mismo DN tienen distinto
   *  diámetro interior. */
  dnNominal?: string;
  lim?: Partial<LimitesSan>;
  pendMin?: Record<string, number>;
  /** País sin perfil verificado: los chequeos quedan PENDIENTE, no «Cumple». */
  sinPerfil?: boolean;
}): HydraulicResult {
  const V_MINp = lim?.vMin ?? V_MIN;
  const V_MAXp = lim?.vMax ?? V_MAX;
  const Y_Dp = lim?.ydMax ?? Y_D_MAX;
  const FTp = lim?.ftMin ?? FUERZA_TRACTIVA_MIN;
  const FTr = lim?.ftRec ?? FUERZA_TRACTIVA_MIN;
  const D_m = DintMm / 1000;
  /* Cálculo SIN redondear: el chequeo compara valores reales; el redondeo es solo de muestra. */
  const QoRaw = caudalTuboLleno(D_m, n, S) * 1000;
  const VoRaw = velocidadTuboLleno(D_m, n, S);
  const q = QoRaw > 0 ? Q / QoRaw : 0;
  const rel = relacionesHidraulicas(q);
  const VrealRaw = rel.v_V0 * VoRaw;
  const Qo = round2(QoRaw);
  const Vo = round2(VoRaw);
  const qqo = QoRaw > 0 ? round2((Q / QoRaw) * 100) : 0;
  const Vreal = round2(VrealRaw);
  /* Tirante crítico resuelto del caudal y la geometría real (A/T), no una fracción fija de D. */
  const YcRaw = tiranteCritico(Q / 1000, D_m, n, S) * 1000;
  const YnRaw = rel.h_D * DintMm;
  const Yc = round2(YcRaw);
  const Yn = round2(YnRaw);
  const Ymax = round2(DintMm * Y_Dp);
  const Rh = rel.Rh_D * DintMm;
  const DH = tiranteHidraulico(D_m, rel.h_D * D_m);
  const FroudeRaw = numeroFroude(VrealRaw, DH);
  const Froude = round2(FroudeRaw);
  const fuerzaRaw = fuerzaTractivaCore(Rh / 1000, S);
  const fuerzaTractiva = round2(fuerzaRaw);

  const pendMinima = dnNominal && pendMin ? buscaPendMin(pendMin, dnNominal) : null;
  const sPct = S * 100;
  const sinChequeo = sinPerfil || !lim;

  /* Límites INCLUSIVOS (≥ mínimo y ≤ máximo). Sin perfil verificado, nadie dice «O.K.». */
  const chequeoV = sinChequeo
    ? 'PENDIENTE'
    : VrealRaw >= V_MINp && VrealRaw <= V_MAXp
      ? 'O.K.'
      : 'NO CUMPLE';
  const chequeoYn = sinChequeo
    ? 'PENDIENTE'
    : Math.max(YcRaw, YnRaw) <= Ymax
      ? 'O.K.'
      : 'NO CUMPLE';
  const chequeoFT = sinChequeo
    ? 'PENDIENTE'
    : fuerzaRaw > FTr
      ? 'O.K.'
      : fuerzaRaw >= FTp
        ? 'RECOMENDADO'
        : 'NO CUMPLE';
  const nivelFT = chequeoFT;
  const chequeoS = sinChequeo
    ? 'PENDIENTE'
    : pendMinima == null
      ? 'PENDIENTE'
      : sPct >= pendMinima
        ? 'O.K.'
        : `NO CUMPLE (pendiente mínima ${String(pendMinima).replace('.', ',')} %)`;
  return {
    Qo,
    Vo,
    qqo,
    Vreal,
    chequeoV,
    Yc,
    Yn,
    Froude,
    tipoFlujo: tipoRegimen(FroudeRaw),
    Ymax,
    chequeoYn,
    fuerzaTractiva,
    chequeoFT,
    nivelFT,
    pendMinima,
    chequeoS,
  };
}

/** Redondeo a 2 decimales SOLO para mostrar. */

/** Busca la pendiente mínima (%) por DIÁMETRO NOMINAL (pulgadas). El catálogo lo entrega
 *  explícitamente; no se deduce del diámetro interior. Ej: '3"' con tabla
 *  {'2':2.0,'3':1.0,'4':1.0} → 1.0. */
function buscaPendMin(tabla: Record<string, number>, dnNominal: string): number | null {
  const pulg = parseFloat(dnNominal.replace(',', '.').replace('"', '').trim());
  if (!isFinite(pulg)) return null;
  const orden = Object.entries(tabla)
    .map(([d, pct]) => ({ d: parseFloat(d), pct }))
    .sort((a, b) => a.d - b.d);
  let hit: number | null = null;
  for (const { d, pct } of orden) {
    if (pulg >= d - 0.25) hit = pct;
  }
  return hit;
}
