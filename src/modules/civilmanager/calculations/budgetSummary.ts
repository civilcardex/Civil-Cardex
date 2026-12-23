/**
 * Valor de ítems y resumen del presupuesto de CivilManager con AIU (Administración,
 * Imprevistos, Utilidad) e IVA solo sobre la utilidad. Ej: APU de $10.000 × cantidad 2 con
 * AIU 10/5/10 e IVA 19 % da IVA $380 y valor total $25.380.
 */
import type { AiuOverride, ApuCalculado, CivilManagerConfig, PresupuestoItem } from '../types.ts';
import { round2 } from '../../../utils/round.ts';
import { parseNum } from './numberFormat.ts';

interface AiuResult {
  cdUnit: number;
  cdTotal: number;
  aiuPct: number;
  admTotal: number;
  impTotal: number;
  utiTotal: number;
  ivaUtilidad: number;
  vrUnitario: number;
  valorTotal: number;
  aiuWarn: boolean;
}

/** Calcula el valor de un ítem de presupuesto aplicando AIU (Administración/Imprevistos/Utilidad), estilo colombiano: IVA solo sobre utilidad. Ej: APU de $10.000 × cantidad 2 = $20.000 directos; con AIU 10/5/10 e IVA 19 % sobre la utilidad ($2.000) → $380 de IVA y total $25.380. */
export function calcItemValue(
  item: PresupuestoItem,
  apuCalc: ApuCalculado | undefined,
  aiu: AiuOverride | null,
  config: CivilManagerConfig,
): AiuResult {
  const cdUnit = apuCalc?.costo_unitario || 0;
  const cantidad = parseNum(item.cantidad);
  const cdTotal = round2(cdUnit * cantidad);
  const pctA = aiu?.activo ? aiu.pct_a : config.pct_administracion;
  const pctI = aiu?.activo ? aiu.pct_i : config.pct_imprevistos;
  const pctU = aiu?.activo ? aiu.pct_u : config.pct_utilidad;
  // IVA por país (config.iva_pct se fija al activar el perfil de país: CO 19, PE 18,
  // EC 15, CL 19, AR 21, BO 13); estados viejos sin el campo caen al 19 % colombiano.
  const ivaPct = aiu?.activo ? aiu.iva_pct : (config.iva_pct ?? 19);
  const aiuPct = pctA + pctI + pctU;
  const admTotal = round2(cdTotal * (pctA / 100));
  const impTotal = round2(cdTotal * (pctI / 100));
  const utiTotal = round2(cdTotal * (pctU / 100));
  const ivaUtilidad = round2(utiTotal * (ivaPct / 100));
  const vrUnitario = round2(cdUnit * (1 + aiuPct / 100));
  const valorTotal = round2(cdTotal + admTotal + impTotal + utiTotal + ivaUtilidad);
  return {
    cdUnit,
    cdTotal,
    aiuPct,
    admTotal,
    impTotal,
    utiTotal,
    ivaUtilidad,
    vrUnitario,
    valorTotal,
    aiuWarn: aiuPct < 5 || aiuPct > 50,
  };
}

interface ResumenPresupuesto {
  costoDirecto: number;
  administracion: number;
  imprevistos: number;
  utilidad: number;
  ivaUtilidad: number;
  valorTotal: number;
}

/** Totales de todo el presupuesto —costo directo, AIU (Administración, Imprevistos, Utilidad), IVA sobre la utilidad y valor total— sumando ítem por ítem; las filas de capítulo final solo agrupan y no suman. Ej: el único ítem del ejemplo de calcItemValue deja valorTotal $25.380 para todo el presupuesto. */
export function calcResumenPresupuesto(
  items: PresupuestoItem[],
  apuCalcMap: Map<string, ApuCalculado>,
  aiu: AiuOverride | null,
  config: CivilManagerConfig,
): ResumenPresupuesto {
  const itemsReales = items.filter((it) => !esCapituloFinal(it));
  let costoDirecto = 0;
  let administracion = 0;
  let imprevistos = 0;
  let utilidad = 0;
  let ivaUtilidad = 0;
  let valorTotal = 0;
  for (const it of itemsReales) {
    const r = calcItemValue(it, apuCalcMap.get(it.apu_id), aiu, config);
    costoDirecto += r.cdTotal;
    administracion += r.admTotal;
    imprevistos += r.impTotal;
    utilidad += r.utiTotal;
    ivaUtilidad += r.ivaUtilidad;
    valorTotal += r.valorTotal;
  }
  return {
    costoDirecto: round2(costoDirecto),
    administracion: round2(administracion),
    imprevistos: round2(imprevistos),
    utilidad: round2(utilidad),
    ivaUtilidad: round2(ivaUtilidad),
    valorTotal: round2(valorTotal),
  };
}

/** ¿La fila es un capítulo (título que agrupa ítems, sin cantidad ni precio)? es_capitulo_manual (decisión del usuario en la grilla) gana sobre es_capitulo (autodetección al importar el formulario). */
export function esCapituloFinal(item: PresupuestoItem): boolean {
  if (item.es_capitulo_manual !== null && item.es_capitulo_manual !== undefined)
    return item.es_capitulo_manual;
  return item.es_capitulo;
}
