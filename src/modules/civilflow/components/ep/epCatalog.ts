/** CATÁLOGOS del motor EPC (equipo de presión): materiales de tubería con su diámetro
 *  interior y presión admisible, potencias comerciales, usos de cisterna. Datos puros, sin
 *  dependencias de cálculo — extraídos de epEngine.ts (ronda 7C del plan de rendimiento) para
 *  que el motor ya no arrastre las tablas. epEngine los re-exporta por compatibilidad. */

// ── Materiales del cuarto de bombas: dInt por DN (12, hasta 300) + presión admisible ──
export const PSI = 0.70307; // psi → m.c.a.
const S40: Array<[number, number]> = [
  [20, 20.93],
  [25, 26.64],
  [32, 35.05],
  [40, 40.89],
  [50, 52.5],
  [65, 62.71],
  [80, 77.93],
  [100, 102.26],
  [150, 154.05],
  [200, 202.72],
  [250, 254.51],
  [300, 303.23],
];
const PA_PVC40 = [480, 450, 370, 330, 280, 300, 260, 220, 180, 160, 140, 130];

/** Material de tubería del cuarto de bombas: velocidades máximas (vs suction/vi impulsión, m/s), referencia normativa y diámetros comerciales con su presión admisible. Ej: EP_MATS.pvc40.d trae los DN Sch 40. */
export interface MatEpc {
  clave: string;
  corto: string;
  nombre: string;
  vs: number;
  vi: number;
  ref: string;
  /** [dn, dInt, presión admisible m.c.a. (null = según la unión)] */
  d: Array<[number, number, number | null]>;
}

export const EP_MATS: Record<string, MatEpc> = {
  pvc40: {
    clave: 'pvc40',
    corto: 'PVC Sch 40',
    nombre: 'PVC Sch 40 (ASTM D1785)',
    vs: 1.2,
    vi: 2.0,
    ref: 'ASTM D1785, 23 °C',
    d: S40.map((x, i) => [x[0], x[1], PA_PVC40[i] * PSI] as [number, number, number]),
  },
  pvc80: {
    clave: 'pvc80',
    corto: 'PVC Sch 80',
    nombre: 'PVC Sch 80 (ASTM D1785)',
    vs: 1.2,
    vi: 2.0,
    ref: 'ASTM D1785, 23 °C',
    d: [
      [20, 18.85],
      [25, 24.31],
      [32, 32.46],
      [40, 38.1],
      [50, 49.25],
      [65, 59.0],
      [80, 73.66],
      [100, 97.18],
      [150, 146.33],
      [200, 193.68],
      [250, 242.93],
      [300, 288.95],
    ].map(
      (x, i) =>
        [x[0], x[1], [690, 630, 520, 470, 400, 420, 370, 320, 280, 250, 230, 230][i] * PSI] as [
          number,
          number,
          number,
        ],
    ),
  },
  ac40: {
    clave: 'ac40',
    corto: 'Acero Sch 40',
    nombre: 'Acero al carbono Sch 40 (ASTM A53/A106)',
    vs: 1.2,
    vi: 2.5,
    ref: 'limitada por bridas y accesorios clase 150 (≈ 19,6 bar)',
    d: S40.map((x) => [x[0], x[1], 200] as [number, number, number]),
  },
  inox: {
    clave: 'inox',
    corto: 'Inox 10S',
    nombre: 'Acero inoxidable Sch 10S (ASTM A312)',
    vs: 1.2,
    vi: 2.5,
    ref: 'limitada por bridas y accesorios clase 150 (≈ 19,6 bar)',
    d: [
      [20, 22.45],
      [25, 27.86],
      [32, 36.63],
      [40, 42.72],
      [50, 54.79],
      [65, 66.93],
      [80, 82.8],
      [100, 108.2],
      [150, 161.47],
      [200, 211.56],
      [250, 264.67],
      [300, 314.71],
    ].map((x) => [x[0], x[1], 200] as [number, number, number]),
  },
  cuL: {
    clave: 'cuL',
    corto: 'Cobre L',
    nombre: 'Cobre tipo L (ASTM B88)',
    vs: 1.2,
    vi: 2.0,
    ref: 'según el tipo de unión (soldadura blanda o fuerte)',
    d: [
      [20, 19.94],
      [25, 26.04],
      [32, 32.13],
      [40, 38.23],
      [50, 50.42],
      [65, 62.61],
      [80, 74.8],
      [100, 99.19],
      [150, 148.46],
      [200, 196.22],
      [250, 244.48],
      [300, 293.75],
    ].map((x) => [x[0], x[1], null] as [number, number, number | null]),
  },
  pe11: {
    clave: 'pe11',
    corto: 'PEAD SDR 11',
    nombre: 'PEAD PE100 SDR 11. PN 16 (ISO 4427, DN = diámetro exterior)',
    vs: 1.2,
    vi: 2.0,
    ref: 'PN 16 a 20 °C',
    d: [25, 32, 40, 50, 63, 75, 90, 110, 160, 200, 250, 315].map(
      (de) => [de, +((de * 9) / 11).toFixed(2), 163] as [number, number, number | null],
    ),
  },
};

/** Potencias comerciales NEMA en HP (port de POT_COM_HP/HP2KW del HTML — serie más completa
 *  que NEMA_HP del motor viejo: 0,25…150; NEMA_HP de calcs.ts solo vive para
 *  utils/equipmentRows.ts). */
export const EP_POT_COM_HP = [
  0.25, 0.33, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 5.5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50,
  60, 75, 100, 125, 150,
];
/** Correspondencia comercial histórica entre series, sin uso en la conversión física. Ej: EP_HP2KW[7.5] → 5.5 kW. */
export const EP_HP2KW: Record<number, number> = {
  0.25: 0.18,
  0.33: 0.25,
  0.5: 0.37,
  0.75: 0.55,
  1: 0.75,
  1.5: 1.1,
  2: 1.5,
  3: 2.2,
  4: 3,
  5: 3.7,
  5.5: 4,
  7.5: 5.5,
  10: 7.5,
  12.5: 9.2,
  15: 11,
  20: 15,
  25: 18.5,
  30: 22,
  40: 30,
  50: 37,
  60: 45,
  75: 55,
  100: 75,
  125: 90,
  150: 110,
};

/** Potencias comerciales IEC en kW (serie normalizada completa hasta 315 kW). Se compara
 *  contra la mecánica de diseño en kW, no contra HP. Ej: requisito 6,05 kW → 7,5 kW. */
export const EP_POT_COM_KW_IEC = [
  0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75,
  90, 110, 132, 160, 200, 250, 315,
];

/** Serie comercial del motor: NEMA (placa en HP) o IEC (placa en kW). */
export type SeriePot = 'nema' | 'iec';

/** Conversión HP↔kW física (1 HP = 0,7457 kW): separa la conversión de la búsqueda
 *  del tamaño comercial. Ej: hpAKw(7.5) ≈ 5,59 kW. */
export const hpAKw = (hp: number): number => hp * 0.7457;
export const kwAHp = (kw: number): number => kw / 0.7457;

/** Primer tamaño comercial que cubre el requisito, en la serie elegida. Sin redondeo
 *  previo: compara el requisito exacto (frontera incluida). `fuera` = ni el mayor cubre.
 *  Ej: sugerirPotencia(7.3, 5.44, 'iec') → { kw: 5.5, fuera: false }. */
export function sugerirPotencia(
  reqHp: number,
  reqKw: number,
  serie: SeriePot,
): { hp: number; kw: number; fuera: boolean } {
  // Como V() del HTML V24: un requisito ausente o no finito vale 0 → catálogo completo desde
  // el tamaño menor. Así el desplegable nunca se queda con una sola opción.
  const reqHpOk = Number.isFinite(reqHp) ? Math.max(0, reqHp) : 0;
  const reqKwOk = Number.isFinite(reqKw) ? Math.max(0, reqKw) : 0;
  if (serie === 'iec') {
    const i = EP_POT_COM_KW_IEC.findIndex((kw) => kw >= reqKwOk - 1e-9);
    const kw = EP_POT_COM_KW_IEC[i < 0 ? EP_POT_COM_KW_IEC.length - 1 : i];
    return { hp: kwAHp(kw), kw, fuera: i < 0 };
  }
  const i = EP_POT_COM_HP.findIndex((hp) => hp >= reqHpOk - 1e-9);
  const hp = EP_POT_COM_HP[i < 0 ? EP_POT_COM_HP.length - 1 : i];
  // Tabla comercial histórica HP→kW (la misma del HTML V24): 7,5 HP → 5,5 kW.
  return { hp, kw: EP_HP2KW[hp] ?? hpAKw(hp), fuera: i < 0 };
}

/** Máximo de cada serie (para el diagnóstico «fuera de catálogo»). */
export const EP_POT_MAX: Record<SeriePot, { hp: number; kw: number; un: string }> = {
  nema: {
    hp: EP_POT_COM_HP[EP_POT_COM_HP.length - 1],
    kw: hpAKw(EP_POT_COM_HP[EP_POT_COM_HP.length - 1]),
    un: 'HP',
  },
  iec: {
    hp: kwAHp(EP_POT_COM_KW_IEC[EP_POT_COM_KW_IEC.length - 1]),
    kw: EP_POT_COM_KW_IEC[EP_POT_COM_KW_IEC.length - 1],
    un: 'kW',
  },
};
export const EP_USO_CAT: Array<[string, string, number]> = [
  ['Vivienda', 'hab', 150],
  ['Oficinas', 'm²', 6],
  ['Comercio / locales', 'm²', 6],
  ['Restaurante / cafetería', 'm²', 40],
  ['Hotel / hospedaje', 'huésped', 300],
  ['Educación', 'alumno', 50],
  ['Salud / consultorio', 'consult.', 500],
  ['Gimnasio / club', 'usuario', 60],
  ['Piscina (reposición)', 'm²', 10],
  ['Riego zonas verdes', 'm²', 2],
  ['Parqueadero cubierto', 'm²', 2],
  ['Otro consumo fijo', 'L/d', 1],
];

/** Una fila de la tabla de usos de la cisterna: k = índice en EP_USO_CAT, c = cantidad y
 *  d = dotación editable (L/unidad·d). Ej: {k:0, c:192, d:150} = 192 hab × 150 L/d. */
export interface EpcUso {
  k: number;
  c: number;
  d: number;
}
