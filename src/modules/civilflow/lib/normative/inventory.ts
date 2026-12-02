/** Inventario regla por regla del plan normativo: fuente → requisito → red y tabla → campo →
 *  entradas → verificación → prueba. Si una regla decide en varias tablas, todas consumen el
 *  MISMO resultado de `evaluarRegla` (no se re-evalúa por tabla). */
import { REGLAS_NORMATIVAS } from './rules.ts';

export interface FilaInventario {
  reglaId: string;
  /** País + fuente/jurisdicción que gobierna el requisito. */
  fuente: string;
  requisito: string;
  tablas: string[];
  campo: string;
  entradas: string[];
  verificacion: string;
  prueba: string;
}

export const INVENTARIO_NORMATIVO: FilaInventario[] = [
  {
    reglaId: 'PE-AF-VMAX',
    fuente: 'PE · IS.010 DS 017-2012 2.3.f',
    requisito: 'Velocidad máxima de red interior por diámetro nominal',
    tablas: ['Diseño de redes · Agua fría', 'Resumen · Agua fría', 'Memoria · Diseño de redes'],
    campo: 'celda de velocidad del tramo',
    entradas: ['caudal', 'diámetro interior', 'red interior/exterior'],
    verificacion: 'evaluarRegla(PE-AF-VMAX, {valor, dn})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'PE-AF-PRED',
    fuente: 'PE · OS.050 4.8',
    requisito: 'Presión disponible de red pública',
    tablas: ['Diseño de redes · Agua fría', 'Resumen · Comprobación general'],
    campo: 'comprobación general de presión de entrada',
    entradas: ['presión garantizada del prestador'],
    verificacion: 'evaluarRegla(PE-AF-PRED, {valor})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'PE-AF-PAPARATO',
    fuente: 'PE · IS.010 2.3.d',
    requisito: 'Residual dinámica en aparato',
    tablas: ['Diseño de redes · Agua fría', 'Memoria · Presiones'],
    campo: 'celda de presión del aparato crítico',
    entradas: ['presión residual calculada', 'aparato crítico'],
    verificacion: 'evaluarRegla(PE-AF-PAPARATO, {valor})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'PE-SAN-PEND',
    fuente: 'PE · IS.010 6.2.c',
    requisito: 'Pendiente mínima de ramal de descarga',
    tablas: ['Diseño de redes · Sanitaria', 'Resumen · Sanitaria', 'Memoria · Sanitaria'],
    campo: 'celda de pendiente del tramo',
    entradas: ['diámetro interior', 'pendiente', 'tipo de tramo'],
    verificacion: 'evaluarRegla(PE-SAN-PEND, {valor, dn})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'BO-AF-VMAX',
    fuente: 'BO · RENISDA 1.10 Tab. 1.5',
    requisito: 'Velocidad máxima por diámetro interior',
    tablas: ['Diseño de redes · Agua fría', 'Resumen · Agua fría'],
    campo: 'celda de velocidad del tramo',
    entradas: ['caudal', 'diámetro interior'],
    verificacion: 'evaluarRegla(BO-AF-VMAX, {valor, dn})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'BO-SAN-PEND',
    fuente: 'BO · RENISDA cap. desagüe',
    requisito: 'Pendiente mínima de ramal de descarga',
    tablas: ['Diseño de redes · Sanitaria', 'Resumen · Sanitaria'],
    campo: 'celda de pendiente del tramo',
    entradas: ['pendiente', 'tipo de tramo'],
    verificacion: 'evaluarRegla(BO-SAN-PEND, {valor})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'BO-LL-PEND',
    fuente: 'BO · RENISDA cap. pluviales',
    requisito: 'Pendiente mínima pluvial',
    tablas: ['Diseño de redes · Lluvias', 'Resumen · Lluvias'],
    campo: 'celda de pendiente del tramo pluvial',
    entradas: ['pendiente', 'tipo de tramo'],
    verificacion: 'evaluarRegla(BO-LL-PEND, {valor})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'CL-AF-PMAX-PEND',
    fuente: 'CL · RIDAA art. 52, cifra pendiente',
    requisito: 'Presión máxima estática sin respaldo local',
    tablas: ['Diseño de redes · Agua fría', 'Resumen · Comprobación general'],
    campo: 'comprobación general de presión máxima',
    entradas: ['presión estática'],
    verificacion: 'evaluarRegla(CL-AF-PMAX-PEND, {valor}) → PENDIENTE',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'CO-GAS-VIGENCIA',
    fuente: 'CO · Res. 90902/2013 + 40348/2026',
    requisito: 'Vigencia del reglamento técnico de gas',
    tablas: ['Diseño de redes · Gas', 'Memoria · Gas'],
    campo: 'comprobación general de vigencia',
    entradas: ['fecha del proyecto'],
    verificacion: 'evaluarRegla(CO-GAS-VIGENCIA, {valor})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'AR-GAS-NAG201',
    fuente: 'AR · NAG-201:2026 Res. 468/2026',
    requisito: 'Norma según tipo de instalación',
    tablas: ['Diseño de redes · Gas', 'Memoria · Gas'],
    campo: 'comprobación general de norma aplicable',
    entradas: ['tipo de instalación'],
    verificacion: 'evaluarRegla(AR-GAS-NAG201, {aplica})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'EC-RCI-VISTO',
    fuente: 'EC · Ordenanza 124-2026 (Quito)',
    requisito: 'Visto bueno de planos',
    tablas: ['Diseño de redes · Incendios', 'Resumen · Incendios', 'Memoria · Incendios'],
    campo: 'comprobación general de obligación local',
    entradas: ['jurisdicción', 'evidencia del visto bueno'],
    verificacion: 'evaluarRegla(EC-RCI-VISTO, {evidencia})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'PE-RCI-OBLIG',
    fuente: 'PE · A.130 art. 162',
    requisito: 'Obligación local de rociadores y edición NFPA',
    tablas: ['Diseño de redes · Incendios', 'Resumen · Incendios', 'Memoria · Incendios'],
    campo: 'comprobación general de obligación local',
    entradas: ['ocupación', 'riesgo', 'edición NFPA'],
    verificacion: 'evaluarRegla(PE-RCI-OBLIG, {evidencia})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'CL-LL-INTENSIDAD',
    fuente: 'CL · IPC 2027 cap. 11 (referencia)',
    requisito: 'Intensidad de lluvia del sitio',
    tablas: ['Diseño de redes · Lluvias', 'Memoria · Lluvias'],
    campo: 'celda de intensidad de diseño',
    entradas: ['localidad', 'estación', 'duración', 'periodo de retorno', 'intensidad'],
    verificacion: 'evaluarRegla(CL-LL-INTENSIDAD, {valor})',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
  {
    reglaId: 'INT-NFPA13',
    fuente: 'Internacional · NFPA 13:2025',
    requisito: 'Predimensionamiento de rociadores',
    tablas: ['Diseño de redes · Incendios', 'Memoria · Incendios'],
    campo: 'celda de hidráulica de rociadores',
    entradas: ['área de operación', 'densidad', 'presión'],
    verificacion: 'evaluarRegla(INT-NFPA13, {valor}) → REFERENCIAL',
    prueba: 'src/modules/civilflow/lib/normative/__tests__/evaluate.test.ts',
  },
];

/** Verifica que el inventario cubre TODAS las reglas del catálogo, sin huérfanas. */
export function reglasSinInventario(): string[] {
  const ids = new Set(INVENTARIO_NORMATIVO.map((f) => f.reglaId));
  return REGLAS_NORMATIVAS.filter((r) => !ids.has(r.id)).map((r) => r.id);
}
