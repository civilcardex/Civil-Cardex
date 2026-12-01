/** Catálogo de tuberías de gas (Gas) por material: K (coeficiente de Rugosidad de Renouard, fórmula de pérdida de carga en gas) y diámetros comerciales con diámetro interior en mm. Ej: cobre rígido K=54.2 con 1/2" de 10.9 mm. */
export const GAS = [
  {
    mat: 'Acero galvanizado',
    K: 57.5,
    rows: [
      { dn: '3/8"', d: 9.5 },
      { dn: '1/2"', d: 12.7 },
      { dn: '3/4"', d: 19.0 },
      { dn: '1"', d: 25.4 },
      { dn: '2"', d: 50.8 },
    ],
  },
  {
    mat: 'Acero al carbono',
    K: 57.5,
    rows: [
      { dn: '3/8"', d: 10.0 },
      { dn: '1/2"', d: 13.4 },
      { dn: '3/4"', d: 19.5 },
      { dn: '1"', d: 26.0 },
      { dn: '2"', d: 52.0 },
    ],
  },
  {
    mat: 'Cobre rígido',
    K: 54.2,
    rows: [
      { dn: '3/8"', d: 8.7 },
      { dn: '1/2"', d: 10.9 },
      { dn: '3/4"', d: 17.4 },
    ],
  },
  {
    mat: 'Cobre flexible',
    K: 54.2,
    rows: [
      { dn: '3/8"', d: 9.0 },
      { dn: '1/2"', d: 11.2 },
    ],
  },
  {
    mat: 'PE al PE',
    K: 49.0,
    rows: [
      { dn: '3/8"', d: 12.0 },
      { dn: '1/2"', d: 16.0 },
      { dn: '3/4"', d: 20.0 },
      { dn: '1"', d: 25.0 },
    ],
  },
  {
    mat: 'Polietileno',
    K: 50.6,
    rows: [
      { dn: '1/2"', d: 14.5 },
      { dn: '3/4"', d: 21.5 },
      { dn: '1"', d: 27.8 },
    ],
  },
];

/** Etiquetas de diámetro nominal únicas (3/8", 1/2"…) presentes en todos los materiales de GAS, en orden de aparición. Ej: llena el dropdown de diámetro del diseño de gas. */
export const GAS_DN_LABELS: string[] = [];
for (const g of GAS)
  for (const r of g.rows) if (!GAS_DN_LABELS.includes(r.dn)) GAS_DN_LABELS.push(r.dn);

// Referencias genéricas, no datos de placa. Para un mismo equipo nominal se conserva la
// potencia térmica de entrada: el mayor poder calorífico por volumen del propano reduce
// el caudal de GLP (Gas Licuado de Petróleo), no multiplica la potencia del aparato.
// Los caudales heredados de GLP son estimados; no se certifican su composición ni su base volumétrica.
/** Entrada del catálogo de gasodomésticos (null = valor pendiente de la tabla completa). */
export interface CatGasItem {
  id: string;
  n: string;
  s: string;
  /** Consumo gas natural (m³/h). */
  q: number;
  /** Potencia según la tabla gas natural (kW); null = pendiente. */
  kw: number | null;
  /** Consumo GLP (m³/h); null = pendiente. */
  qglp: number | null;
  /** Potencia térmica de entrada de referencia en GLP (kW); null = pendiente. */
  kwglp: number | null;
}

/** Consumo (m³/h) y potencia de entrada (kW) de equipos genéricos. Ej.: piscina, 62,93 kW de referencia con ambos combustibles. */
export const CAT_GAS: CatGasItem[] = [
  {
    id: 'pisc',
    n: 'Calentador de piscina',
    s: 'Cpisc',
    q: 6.08,
    kw: 62.93,
    qglp: 2.44,
    kwglp: 62.93,
  },
  {
    id: 'cal6',
    n: 'Calentador P.D. Cap. 6 LPM',
    s: 'Cal 6LPM',
    q: 1.11,
    kw: 11.49,
    qglp: 0.45,
    kwglp: 11.49,
  },
  {
    id: 'cal11',
    n: 'Calentador P.D. Cap. 11 LPM',
    s: 'Cal 11LPM',
    q: 1.88,
    kw: 19.46,
    qglp: 0.75,
    kwglp: 19.46,
  },
  {
    id: 'cal21',
    n: 'Calentador P.D. Cap. 21 LPM',
    s: 'Cal 21LPM',
    q: 4.35,
    kw: 45.02,
    qglp: 1.75,
    kwglp: 45.02,
  },
  { id: 'jac', n: 'Jacuzzi', s: 'Jac', q: 3.38, kw: 34.98, qglp: 1.36, kwglp: 34.98 },
  {
    id: 'est2',
    n: 'Estufa de 2 quemadores',
    s: 'Est 2Q',
    q: 0.68,
    kw: 7.04,
    qglp: 0.27,
    kwglp: 7.04,
  },
  {
    id: 'est4',
    n: 'Estufa de 4 quemadores',
    s: 'EST4',
    q: 1.35,
    kw: 13.97,
    qglp: 0.54,
    kwglp: 13.97,
  },
  { id: 'bt', n: 'Baño turco', s: 'BT', q: 1.35, kw: 13.97, qglp: 0.54, kwglp: 13.97 },
  { id: 'bs', n: 'Baño sauna', s: 'BS', q: 1.08, kw: 11.18, qglp: 0.43, kwglp: 11.18 },
  { id: 'hor_p', n: 'Horno pequeño', s: 'HP', q: 0.54, kw: 5.59, qglp: 0.22, kwglp: 5.59 },
  { id: 'hor_m', n: 'Horno mediano', s: 'HM', q: 0.81, kw: 8.38, qglp: 0.32, kwglp: 8.38 },
  { id: 'hor_g', n: 'Horno grande', s: 'HG', q: 1.15, kw: 11.9, qglp: 0.46, kwglp: 11.9 },
  {
    id: 'srp',
    n: 'Secadora de ropa pequeña',
    s: 'SRP',
    q: 0.54,
    kw: 5.59,
    qglp: 0.22,
    kwglp: 5.59,
  },
  { id: 'srg', n: 'Secadora de ropa grande', s: 'SRG', q: 0.81, kw: 8.38, qglp: 0.32, kwglp: 8.38 },

  // Caldera pequeña — tabla del usuario: consumo 1.76, potencia 18.22 kW, GLP 0.71 / 45.41 kW.
  { id: 'calp', n: 'Caldera pequeña', s: 'CALP', q: 1.76, kw: 18.22, qglp: 0.71, kwglp: 18.22 },
];
