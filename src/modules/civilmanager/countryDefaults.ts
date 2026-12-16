/**
 * Semillas por país (CO/PE/EC/CL/AR/BO) extraídas de seedData.ts: FP
 * (Factores Prestacionales) por país y perfiles laborales (moneda, salario
 * mínimo, IVA, días/horas). CO comparte la referencia de PREST_DEFAULTS a
 * propósito: FP_POR_PAIS.CO === PREST_DEFAULTS (contrato de seedData).
 */
import type { FactorPrestacional, PerfilPais } from './types.ts';

/** FP (Factores Prestacionales) de la liquidación colombiana: prestaciones 37.06 %, seguridad social 27.46 %, parafiscales 11.5 %, otros 3 % — total ≈ 79 % sobre el salario. */
export const PREST_DEFAULTS: Omit<FactorPrestacional, 'id'>[] = [
  { codigo: 'FP-001', nombre: 'Subsidio de transporte', factor: 14.23, tipo: 'prestaciones' },
  {
    codigo: 'FP-002',
    nombre: 'Cesantías / Indemnización anual',
    factor: 8.33,
    tipo: 'prestaciones',
  },
  { codigo: 'FP-003', nombre: 'Intereses sobre cesantías', factor: 1, tipo: 'prestaciones' },
  { codigo: 'FP-004', nombre: 'Prima / Aguinaldo', factor: 8.33, tipo: 'prestaciones' },
  { codigo: 'FP-005', nombre: 'Vacaciones', factor: 4.17, tipo: 'prestaciones' },
  { codigo: 'FP-006', nombre: 'Dotación / Implementos', factor: 1, tipo: 'prestaciones' },
  { codigo: 'FP-007', nombre: 'Salud (aporte empleador)', factor: 8.5, tipo: 'seguridad_social' },
  { codigo: 'FP-008', nombre: 'Pensión (aporte empleador)', factor: 12, tipo: 'seguridad_social' },
  { codigo: 'FP-009', nombre: 'Riesgos laborales', factor: 6.96, tipo: 'seguridad_social' },
  { codigo: 'FP-010', nombre: 'Caja / Bienestar', factor: 4, tipo: 'parafiscales' },
  { codigo: 'FP-011', nombre: 'Formación profesional', factor: 2, tipo: 'parafiscales' },
  { codigo: 'FP-012', nombre: 'Protección a la infancia', factor: 3, tipo: 'parafiscales' },
  {
    codigo: 'FP-013',
    nombre: 'FIC (industria de la construcción)',
    factor: 2.5,
    tipo: 'parafiscales',
  },
  { codigo: 'FP-014', nombre: 'Horas extras (provisión)', factor: 2, tipo: 'otros' },
  { codigo: 'FP-015', nombre: 'Permisos / Ausentismo (provisión)', factor: 1, tipo: 'otros' },
  { codigo: 'FP-016', nombre: 'Otros auxilios', factor: 0, tipo: 'otros' },
];

/** Descripción que el panel muestra al desplegar cada categoría de FP (prestaciones / seguridad social / parafiscales / otros). */
export const FP_CAT_DESC_DEFAULTS: Record<FactorPrestacional['tipo'], string> = {
  prestaciones:
    'Beneficios económicos obligatorios derivados del contrato laboral: cesantías, intereses, prima, vacaciones, dotación, subsidio de transporte.',
  seguridad_social:
    'Aportes obligatorios al sistema de salud, pensión y riesgos laborales (ARL). Compartidos entre empleador y trabajador.',
  parafiscales:
    'Aportes a fondos de bienestar social: Caja de Compensación Familiar, SENA, ICBF. Solo a cargo del empleador.',
  otros:
    'Componentes adicionales específicos de cada empresa o sector: horas extras, recargos nocturnos, dominicales, beneficios extralegales.',
};

/**
 * FP (Factores Prestacionales) semilla POR PAÍS — solo los 6 del selector. Cada fila lleva
 * la fuente de su % en el nombre (verificación 2026-11); lo no verificable no se inventa.
 * CO = PREST_DEFAULTS (liquidación colombiana). Los otros 5 son aportes patronales +
 * provisiones mensualizadas (beneficio anual ÷ 12), la misma doctrina de las filas CO.
 */
export const FP_POR_PAIS: Record<string, Omit<FactorPrestacional, 'id'>[]> = {
  CO: PREST_DEFAULTS,
  // Perú (régimen general, planilla): EsSalud 9 % (Ley 26790); gratificaciones jul+dic
  // = 2 sueldos/año → 16.67 %/mes; bonificación extraordinaria del 9 % sobre gratificación
  // (DS 005-97-TR) ≈ 1.5 %; CTS ≈ 1 sueldo/año → 8.33 %; vacaciones 30 días → 8.33 %.
  PE: [
    {
      codigo: 'FP-101',
      nombre: 'EsSalud (aporte empleador, Ley 26790)',
      factor: 9,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-102',
      nombre: 'Gratificaciones julio + diciembre (provisión 2/12)',
      factor: 16.67,
      tipo: 'prestaciones',
    },
    {
      codigo: 'FP-103',
      nombre: 'Bonificación extraordinaria 9 % s/ gratificación (DS 005-97-TR)',
      factor: 1.5,
      tipo: 'prestaciones',
    },
    {
      codigo: 'FP-104',
      nombre: 'CTS (compensación por tiempo de servicios, provisión 1/12)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
    {
      codigo: 'FP-105',
      nombre: 'Vacaciones 30 días (provisión 1/12)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
  ],
  // Ecuador (régimen general, IESS): aporte patronal 11.15 % (Ley de Seguridad Social,
  // tabla 2026); décimo tercero y décimo cuarto = 8.33 % c/u (provisión 1/12); fondos de
  // reserva 8.33 % (desde el 3.er año — ajustar si el operario es nuevo); provisión de
  // vacaciones 8.33 %.
  EC: [
    {
      codigo: 'FP-201',
      nombre: 'IESS aporte patronal (11.15 %)',
      factor: 11.15,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-202',
      nombre: 'IESS riesgos del trabajo (0.5 %)',
      factor: 0.5,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-203',
      nombre: 'Décimo tercer sueldo (provisión 1/12)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
    {
      codigo: 'FP-204',
      nombre: 'Décimo cuarto sueldo (provisión 1/12)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
    {
      codigo: 'FP-205',
      nombre: 'Fondos de reserva (provisión 1/12, desde 3.er año)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
    { codigo: 'FP-206', nombre: 'Vacaciones (provisión 1/12)', factor: 8.33, tipo: 'prestaciones' },
  ],
  // Chile: cargo del EMPLEADOR — cotización SSP (reforma previsional) 3.5 % desde ago-2026
  // (Ley 21.735, escala hasta 7 % en 2033); seguro de cesantía AFC contrato indefinido
  // 2.4 %; SIS invalidez y sobrevivencia 1.78 % (2026); Ley 16.744 accidentes 0.95 % base.
  // El 10 % AFP + salud los paga el trabajador (no son carga patronal).
  CL: [
    {
      codigo: 'FP-301',
      nombre: 'SSP cotización empleador (reforma previsional, 3.5 % desde ago-2026)',
      factor: 3.5,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-302',
      nombre: 'Seguro de cesantía AFC, contrato indefinido (2.4 %)',
      factor: 2.4,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-303',
      nombre: 'SIS invalidez y sobrevivencia (1.78 %, 2026)',
      factor: 1.78,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-304',
      nombre: 'Ley 16.744 accidentes del trabajo (prima base 0.95 %)',
      factor: 0.95,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-305',
      nombre: 'Feriado legal 15 días (provisión práctica 1/12)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
  ],
  // Argentina (construcción, convenio UOCRA 130/75): jubilación 16 % (régimen construcción),
  // asignaciones familiares 4.5 %, FNE 1 %, INSSJP 2.5 %, obra social 6 %, contribución
  // adicional 0 % (construcción), Fondo de Cese Laboral ≈ 8.33 %. Excluye aportes
  // sindicales del trabajador y escalones de altos salarios (+19.5 % sobre excedente).
  AR: [
    {
      codigo: 'FP-401',
      nombre: 'Jubilación SIPA régimen construcción (16 %)',
      factor: 16,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-402',
      nombre: 'Asignaciones familiares (4.5 %)',
      factor: 4.5,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-403',
      nombre: 'Fondo Nacional de Empleo (1 %)',
      factor: 1,
      tipo: 'seguridad_social',
    },
    { codigo: 'FP-404', nombre: 'INSSJP (2.5 %)', factor: 2.5, tipo: 'seguridad_social' },
    { codigo: 'FP-405', nombre: 'Obra social (6 %)', factor: 6, tipo: 'seguridad_social' },
    {
      codigo: 'FP-406',
      nombre: 'Fondo de Cese Laboral (provisión ≈ 1/12)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
    {
      codigo: 'FP-407',
      nombre: 'Otros (ajustar según CCT y aportes sindicales)',
      factor: 0,
      tipo: 'otros',
    },
  ],
  // Bolivia: CNS 10 %, AFP empresario (riesgo profesional) 1.71 %, aporte patronal
  // solidario 3 % (Ley 154 art. 4), pro-vivienda FOVIESS 2 % (exclusivamente patronal);
  // aguinaldo = 1 sueldo/año → provisión 8.33 %.
  BO: [
    {
      codigo: 'FP-501',
      nombre: 'CNS Caja Nacional de Salud (10 %)',
      factor: 10,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-502',
      nombre: 'AFP empresario, riesgo profesional (1.71 %)',
      factor: 1.71,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-503',
      nombre: 'Aporte patronal solidario (Ley 154, 3 %)',
      factor: 3,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-504',
      nombre: 'Pro-vivienda FOVIESS (2 %, solo empleador)',
      factor: 2,
      tipo: 'seguridad_social',
    },
    {
      codigo: 'FP-505',
      nombre: 'Aguinaldo diciembre (provisión 1/12)',
      factor: 8.33,
      tipo: 'prestaciones',
    },
  ],
};

/** Perfiles de país semilla: los MISMOS 6 del selector de civilflow. Vigencia = año de referencia de smmlv/iva (verificados 2026-11: Decreto 1469 de 2025 CO; DS 015-2026-TR PE; Min. Trabajo EC 2026; Ley 21.830 CL desde may-2026; resolución SMVM AR nov-2026; DS 5516 BO). iva_pct = tasa general vigente (Art. 468 ET CO; SUNAT PE; SRI EC; SII CL; AFIP AR; Ley 843 BO). */
export const PAISES: Record<string, Omit<PerfilPais, 'codigo'>> = {
  CO: {
    nombre: 'Colombia',
    moneda: 'COP',
    smmlv: 1750905,
    vigencia: 2026,
    iva_pct: 19,
    dias_mes: 25,
    horas_mes: 182,
    unidad: 'mes',
  },
  PE: {
    nombre: 'Perú',
    moneda: 'PEN',
    smmlv: 1230,
    vigencia: 2026,
    iva_pct: 18,
    dias_mes: 30,
    horas_mes: 240,
    unidad: 'mes',
  },
  EC: {
    nombre: 'Ecuador',
    moneda: 'USD',
    smmlv: 482,
    vigencia: 2026,
    iva_pct: 15,
    dias_mes: 30,
    horas_mes: 240,
    unidad: 'mes',
  },
  CL: {
    nombre: 'Chile',
    moneda: 'CLP',
    smmlv: 553553,
    vigencia: 2026,
    iva_pct: 19,
    dias_mes: 30,
    horas_mes: 225,
    unidad: 'mes',
  },
  AR: {
    nombre: 'Argentina',
    moneda: 'ARS',
    smmlv: 398800,
    vigencia: 2026,
    iva_pct: 21,
    dias_mes: 30,
    horas_mes: 240,
    unidad: 'mes',
  },
  BO: {
    nombre: 'Bolivia',
    moneda: 'BOB',
    smmlv: 3300,
    vigencia: 2026,
    iva_pct: 13,
    dias_mes: 30,
    horas_mes: 240,
    unidad: 'mes',
  },
};
