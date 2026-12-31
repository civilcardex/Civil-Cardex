/** Datos compartidos de los modales del EPC (ped. 2026-11-20 — port de SIMB y APAR del HTML
 *  de referencia): la tabla de PRESIONES EN APARATOS (3 niveles, ya viva en epAparatos.ts) y la
 *  SIMBOLOGÍA de términos agrupados filtrable por montaje. Ej: simbDe('red') filtra las
 *  filas de cisterna para el modal Simbología en modo red. */

export type SimbFila = [
  grupo: string,
  simbolo: string,
  significado: string,
  unidad: string,
  montaje: '' | 'red' | 'cis',
];

/** Leyenda de símbolos del módulo EPC: grupo, símbolo, significado y unidad. Incluye las
 *  siglas que permanecen en fórmulas/tooltips y los términos nuevos del proyecto (NPSHr,
 *  margen de NPSH, serie del motor, potencias eje/eléctrica, curva del fabricante, tanque). */
export const EP_SIMB: SimbFila[] = [
  // ── Caudales ──
  [
    'Caudales',
    'Qac',
    'Caudal de diseño de agua fría de la edificación (del Perfil de presiones)',
    'L/s',
    '',
  ],
  [
    'Caudales',
    'Qd',
    'Caudal de diseño que debe entregar el equipo (= Qac; la red de agua caliente es un escenario aparte y no se suma)',
    'L/s',
    '',
  ],
  ['Caudales', 'Qb', 'Caudal por bomba en trabajo: Qd ÷ Nt', 'L/s', ''],
  [
    'Caudales',
    'Qmín',
    'Caudal mínimo de parada: por debajo, el variador detiene la bomba (% de Qb)',
    'L/s',
    '',
  ],

  // ── Presiones y alturas ──
  ['Presiones y alturas', 'Pmin', 'Presión mínima requerida en el aparato crítico', 'm.c.a.', ''],
  [
    'Presiones y alturas',
    'Hg',
    'Altura geométrica: desnivel del aparato crítico sobre la descarga (z_top − z_bomba)',
    'm',
    '',
  ],
  [
    'Presiones y alturas',
    'Hf_ac',
    'Pérdidas en la red de agua fría, de la descarga del equipo al aparato crítico',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'Hf_otros',
    'Pérdidas dentro del cuarto de bombas: válvulas, cheque, filtro y colectores (método K)',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'Hf_suc',
    'Pérdidas en la tubería de succión desde la cisterna',
    'm.c.a.',
    'cis',
  ],
  [
    'Presiones y alturas',
    'P mín. descarga',
    'Presión que el equipo debe entregar en su descarga: Hg + Hf_ac + Pmin',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'HMT',
    'Altura manométrica total: energía que cada bomba entrega al agua en su punto de selección',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'Pmáx',
    'Presión estática máxima admisible en los aparatos',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'P parada máx.',
    'Presión de parada máxima admisible por tubería y aparatos (del Perfil de presiones)',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'Pred',
    'Presión disponible de la red pública en la succión',
    'm.c.a.',
    'red',
  ],
  [
    'Presiones y alturas',
    'Patm',
    'Presión atmosférica según la altitud del proyecto',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'Pv',
    'Presión de vapor del agua a la temperatura de trabajo (Antoine)',
    'm.c.a.',
    '',
  ],
  [
    'Presiones y alturas',
    'NPSHd',
    'NPSH disponible: carga neta positiva en la succión; debe superar el NPSHr más el margen',
    'm',
    '',
  ],
  [
    'Presiones y alturas',
    'NPSHr',
    'NPSH requerido por el fabricante de la bomba al caudal Qb',
    'm',
    '',
  ],
  ['Presiones y alturas', 'Margen NPSH', 'NPSHd − NPSHr; debe ser ≥ 0,5 m', 'm', ''],

  // ── Control y tanque ──
  [
    'Control y tanque',
    'VFD',
    'Variador de frecuencia: ajusta la velocidad de la bomba para sostener la presión objetivo',
    '—',
    '',
  ],
  [
    'Control y tanque',
    'Margen',
    'Holgura sobre la P mín. de descarga para fijar la presión de arranque',
    'm.c.a.',
    '',
  ],
  [
    'Control y tanque',
    'Arranque',
    'Presión a la que arranca la bomba (≥ P mín. descarga + margen)',
    'm.c.a.',
    '',
  ],
  [
    'Control y tanque',
    'P objetivo',
    'Presión objetivo (setpoint) que mantiene el variador: arranque + banda ÷ 2',
    'm.c.a.',
    '',
  ],
  [
    'Control y tanque',
    'Parada',
    'Presión a la que se detiene la bomba: arranque + banda',
    'm.c.a.',
    '',
  ],
  ['Control y tanque', 'Banda', 'Diferencia de presión entre arranque y parada', 'm.c.a.', ''],
  [
    'Control y tanque',
    'Precarga N₂',
    'Presión del nitrógeno del tanque vacío de agua: % × arranque (90 % por defecto)',
    'm.c.a.',
    '',
  ],
  ['Control y tanque', 'Tc', 'Tiempo de ciclo: 3600 ÷ arranques por hora', 's', ''],
  ['Control y tanque', 'Vu', 'Volumen útil requerido del tanque: Qmín × Tc ÷ 4', 'L', ''],
  [
    'Control y tanque',
    'α',
    'Fracción útil del tanque: relación entre volumen útil y volumen total (ley de Boyle)',
    'dec',
    '',
  ],
  [
    'Control y tanque',
    'Vt',
    'Volumen total mínimo del tanque hidroneumático: Vu ÷ α; el adoptado puede ser un tamaño comercial',
    'L',
    '',
  ],
  [
    'Control y tanque',
    'PSV',
    'Válvula de alivio de presión, tarada por encima de la parada',
    'm.c.a.',
    '',
  ],

  // ── Equipo y tuberías ──
  ['Equipo y tuberías', 'Nt, Nr', 'Bombas en trabajo y bombas en reserva', 'ud', ''],
  [
    'Equipo y tuberías',
    'η_b, η_m',
    'Eficiencia de la bomba y eficiencia del conjunto motor + variador',
    'dec',
    '',
  ],
  ['Equipo y tuberías', 'F.S.', 'Factor de seguridad aplicado a la potencia de diseño', 'dec', ''],
  [
    'Equipo y tuberías',
    'Serie motor',
    'Serie comercial de la placa del motor: NEMA (HP) o IEC (kW)',
    '—',
    '',
  ],
  ['Equipo y tuberías', 'P_hid', 'Potencia hidráulica por bomba: ρ · g · Qb · HMT', 'W', ''],
  ['Equipo y tuberías', 'P_eje', 'Potencia al freno por bomba: P_hid ÷ (η_b × η_m)', 'HP', ''],
  [
    'Equipo y tuberías',
    'P_el',
    'Entrada eléctrica del motor por bomba: coincide con la potencia absorbida (sin FS)',
    'kW',
    '',
  ],
  [
    'Equipo y tuberías',
    'Curva fabricante',
    'Potencia máxima absorbida al eje en el intervalo de operación declarado',
    'HP',
    '',
  ],
  [
    'Equipo y tuberías',
    'DN · v',
    'Diámetro nominal de la tubería y velocidad del agua',
    'mm · m/s',
    '',
  ],

  // ── Cotas y cisterna ──
  ['Cotas y cisterna', 'z_bomba', 'Cota de la descarga del equipo', 'm', ''],
  ['Cotas y cisterna', 'z_top', 'Cota del aparato crítico', 'm', ''],
  ['Cotas y cisterna', 'z_cis · NAM', 'Nivel de agua mínimo de la cisterna (cota)', 'm', 'cis'],
  [
    'Cotas y cisterna',
    'NAV',
    'Nivel de agua máximo de la cisterna; allí se ubica el rebose',
    'm',
    'cis',
  ],
  ['Cotas y cisterna', 'Hu', 'Altura útil de la cisterna (entre NAM y NAV)', 'm', 'cis'],
  ['Cotas y cisterna', 'Hs', 'Altura de sedimentos bajo la toma', 'm', 'cis'],
  ['Cotas y cisterna', 'Hbl', 'Borde libre entre el NAV y la losa', 'm', 'cis'],
  ['Cotas y cisterna', 'RCI', 'Reserva contra incendio dentro de la cisterna', 'L', 'cis'],
  ['Cotas y cisterna', 'S', 'Sumergencia mínima de la toma de succión (ANSI/HI 9.8)', 'm', 'cis'],
];

/** Filtra la simbología por montaje. Ej: simbDe('red') excluye las filas exclusivas de cisterna. */
export function simbDe(modo: 'red' | 'cis'): SimbFila[] {
  return EP_SIMB.filter((x) => !x[4] || x[4] === (modo === 'cis' ? 'cis' : 'red'));
}
