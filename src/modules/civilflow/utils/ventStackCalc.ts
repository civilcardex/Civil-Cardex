// Física de la columna de ventilación (Wyly-Eaton + chequeo de descarga del tanque): función
// pura calculateVentStack + tipos + lectura de diámetro del bajante de ventilación. Extraído
// verbatim de DownpipesTable (des-monolitización 2026-10-06).
import { DIAM_BAN, DIAM_BAN_SAN, DIAM_VENT } from '../constants';
import { manning_SAN, caudalHunterLPS } from './calcSanitaryCore.ts';
import { diamPulgFromLabel } from './diamInchesFromLabel.ts';
import { entradaPor } from './diamLookup';

/** Entrada del cálculo de la columna de ventilación: UD (Unidades de Desague) propias/acumuladas, radio de llenado r, Manning (fórmula de flujo en tubería) n y los diámetros propuestos del bajante y su vent (Ventilacion). */
export interface BajanteVentilacionParams {
  bajante?: string;
  pisos?: string;
  UD_propias?: number;
  UD_otros?: number;
  UD_acum?: number;
  r?: number;
  n?: number;
  bajDprop?: number;
  bajLong?: number;
  bajFDarcy?: number;
  ventDprop?: number;
}

/** Salida del cálculo: diámetro calculado vs propuesto (pulg/mm), chequeos de bajante y vent, velocidad y longitud del tramo de aire. */
export interface BajanteVentilacionResult {
  bajante: string;
  pisos: string;
  UD_propias: number;
  UD_otros: number;
  UD_acum: number;
  r: number;
  Q_Ls: number;
  n: number;
  Dcalc_pulg: number;
  Dprop_pulg: number;
  Dprop_nominal: string;
  Dprop_mm: number;
  chequeoDiam: string;
  QmaxBajante: number;
  usoQmax: number;
  chequeoVent: string;
  Vt: number;
  Lt_calc: number;
  Lt_min: number;
  V_aire: number;
  Q_aire_Ls: number;
  fDarcy: number;
  longBajante_m: number;
  D_vent_calc_pulg: number;
  D_vent_prop_pulg: number;
  D_vent_nominal: string;
  cumple: boolean;
}

/** Pulgadas del bajante vent (Ventilacion) (diamPulg vivo, si no parsea dNominal). Ej: {diamPulg: 3} → 3; {dNominal: '4"'} → 4; vacío → 0. */
export function ventBajPulg(b: { diamPulg?: unknown; dNominal?: unknown }): number {
  /* El rótulo dNominal manda: es lo que escriben los selectores de Ø al editarlo, mientras
   * diamPulg puede quedar con el valor viejo hasta el autosave (el desplegable «no cambiaba»).
   * Sin rótulo válido se usa el diamPulg ya sincronizado. */
  const lbl = b.dNominal ? String(b.dNominal) : '';
  const deLbl = lbl ? diamPulgFromLabel(lbl) : 0;
  if (deLbl > 0) return deLbl;
  const n = Number(b.diamPulg);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Columna de bajante san (Sanitaria) + vent (Ventilacion): del Q (Caudal) Hunter (metodo de
 * probabilidad de uso simultaneo) sale el diámetro Wyly-Eaton (formula de ventilacion sanitaria); guarda r <= 0 → 7/24.
 * Ej: `UD_acum = 30`, `r = 7/24`, `n = 0.009`, `bajDprop = 3` → `Q_Ls = 1.2053`, `Dcalc_pulg = 1.88`, `chequeoDiam = 'Ok'`.
 * @param params - UD (Unidades de Desague), razón de llenado `r`, rugosidad Manning (formula de flujo en tuberia) `n` y diámetros propuestos (pulg).
 * @returns Fila completa de la tabla de ventilación con chequeos `'Ok'` / `'No cumple'`.
 */
export function calculateVentStack(params: BajanteVentilacionParams): BajanteVentilacionResult {
  const {
    bajante = '',
    pisos = '2-1',
    UD_propias = 0,
    UD_otros = 0,
    UD_acum = 0,
    r = 7 / 24,
    n = manning_SAN,
    bajDprop = 0,
    bajLong = 3,
    bajFDarcy = 0.025,
    ventDprop = 0,
  } = params;

  const Q = caudalHunterLPS(UD_acum);

  // Radio (r) con guarda: un radio 0 (el usuario escribe 0 en la columna "Radio", o una
  // fila legacy trae baj_r=0) hacía Math.pow(0, 5/3)=0 -> división por cero -> Infinity
  // -> la memoria PDF imprimía "Infinity"" en la columna "D. calc" (entregable firmable).
  const radio = Number.isFinite(r) && r > 0 ? r : 7 / 24;

  // Wyly-Eaton completo (Excel "3. Bajantes AN" col. H): el factor (n_ref/n) entra al
  // cálculo — con n=0.009 equivale al 1.754 anterior (27.8·0.0630902).
  const DcalcPulgBruto =
    Q > 0 ? Math.pow(Q / 0.0630902 / (27.8 * (0.009 / n) * Math.pow(radio, 5 / 3)), 3 / 8) : 0;
  // Última barrera: si el cálculo sale no finito (n=0, caudal enorme), NO se propaga.
  const DcalcPulg = Number.isFinite(DcalcPulgBruto) && DcalcPulgBruto > 0 ? DcalcPulgBruto : 0;
  const DcalcMm = DcalcPulg * 25.4;

  const Dprop =
    bajDprop > 0
      ? entradaPor(DIAM_BAN, 'pulg', Number(bajDprop))
      : DcalcMm > 0
        ? DIAM_BAN_SAN.find((d) => d.mm > DcalcMm) || DIAM_BAN_SAN[DIAM_BAN_SAN.length - 1]
        : null;
  const DpropPulg = Dprop ? Dprop.pulg : 0;
  const DpropMm = Dprop ? Dprop.mm : 0;

  const chequeoDiam =
    bajDprop > 0
      ? DcalcPulg > 0 && DpropPulg > 0
        ? DcalcPulg <= DpropPulg
          ? 'Ok'
          : 'No cumple'
        : 'No cumple'
      : 'No cumple';

  const QmaxBajante =
    DpropPulg > 0
      ? 27.8 * (0.009 / n) * Math.pow(r, 5 / 3) * Math.pow(DpropPulg, 8 / 3) * 0.0630902
      : 0;
  const Vt =
    DpropPulg > 0 && Q > 0 ? Math.round(2.76 * Math.pow(Q / DpropPulg, 0.4) * 100) / 100 : 0;
  const Lt_calc = Vt > 0 ? 0.17 * Vt * Vt : 0;
  const Lt_min = DpropPulg > 0 ? Math.max(Lt_calc, (10 * DpropPulg * 2.54) / 100) : 0;

  const V_aire = Vt;
  const Q_aire =
    DpropPulg > 0
      ? 1000 * V_aire * (1 - r) * (Math.PI / 4) * Math.pow((DpropPulg * 2.54) / 100, 2)
      : 0;
  const fDarcy = Number(bajFDarcy) || 0.025;
  // Storage puede traer bajLong como string — toFixed crasheaba (orig. usuario).
  const Lbajante = Number(bajLong) || 0;

  const D_vent_calc_pulg =
    Lbajante > 0 && Q_aire > 0 ? Math.pow((Lbajante * fDarcy * Q_aire * Q_aire) / 3.25, 1 / 5) : 0;
  const D_vent_calc_mm = D_vent_calc_pulg * 25.4;

  const DventProp =
    ventDprop > 0
      ? entradaPor(DIAM_VENT, 'pulg', Number(ventDprop))
      : D_vent_calc_mm > 0
        ? DIAM_VENT.find((d) => d.mm > D_vent_calc_mm) || DIAM_VENT[DIAM_VENT.length - 1]
        : null;
  const DventPropPulg = DventProp ? DventProp.pulg : 0;
  // Uso de la bajante (Excel K) y chequeo de ventilación (Excel W): capacidad Y diámetro
  // mínimo — D vent propuesto ≥ 0.5·D del bajante.
  const usoQmax = QmaxBajante > 0 ? Q / QmaxBajante : 0;
  const chequeoVent =
    DventPropPulg > 0 && D_vent_calc_pulg > 0
      ? D_vent_calc_pulg <= DventPropPulg && DventPropPulg >= 0.5 * DpropPulg
        ? 'Ok'
        : 'No cumple'
      : 'No cumple';

  return {
    bajante,
    pisos,
    UD_propias,
    UD_otros,
    UD_acum,
    r: parseFloat(r.toFixed(4)),
    Q_Ls: parseFloat(Q.toFixed(4)),
    n,
    Dcalc_pulg: parseFloat(DcalcPulg.toFixed(2)),
    Dprop_pulg: DpropPulg,
    Dprop_nominal: Dprop ? DpropPulg + '"' : '—',
    Dprop_mm: DpropMm,
    chequeoDiam,
    QmaxBajante: parseFloat(QmaxBajante.toFixed(2)),
    Vt: parseFloat(Vt.toFixed(2)),
    Lt_calc: parseFloat(Lt_calc.toFixed(2)),
    Lt_min: parseFloat(Lt_min.toFixed(2)),
    V_aire: parseFloat(V_aire.toFixed(2)),
    Q_aire_Ls: parseFloat(Q_aire.toFixed(2)),
    fDarcy: fDarcy,
    longBajante_m: parseFloat(Lbajante.toFixed(1)),
    D_vent_calc_pulg: parseFloat(D_vent_calc_pulg.toFixed(2)),
    D_vent_prop_pulg: DventPropPulg,
    D_vent_nominal: DventProp ? DventPropPulg + '"' : '—',
    usoQmax: parseFloat(usoQmax.toFixed(4)),
    chequeoVent,
    cumple: chequeoDiam === 'Ok' && chequeoVent === 'Ok',
  };
}
