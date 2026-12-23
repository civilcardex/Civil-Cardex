/**
 * Subtotales por recurso de CivilManager: cuadrillas, mano de obra, equipos, insumos y
 * transporte. Ej: costo de insumo $30.000/bulto × 0.35 bulto × 1.05 (5 % desperdicio) = $11.025.
 */
import type {
  ApuCalculado,
  ApuRecursoEquipo,
  ApuRecursoInsumo,
  ApuRecursoMO,
  ApuRecursoTransporte,
  CargoCalculado,
  Cuadrilla,
  Insumo,
} from '../types.ts';
import { devError } from '../../../utils/devError.ts';
import { round2 } from '../../../utils/round.ts';
import { FALLBACK_JORNADA } from './labor.ts';
import { parseNum } from './numberFormat.ts';

/** Costo de una cuadrilla (equipo de trabajo): suma valorBasico × cantidad de cada integrante y lo baja a día/hora. Ej: 1 oficial ($2.800.000) + 2 ayudantes ($1.400.000 c/u) -> vBase $5.600.000/mes, $186.667/día. Guarda ÷0 con defaults 30 días / 240 horas. */
export function calcCuadrillaCost(
  cuadrilla: Cuadrilla,
  cargoMap: Map<string, CargoCalculado>,
  diasMes: number,
  horasMes: number,
  esHora: boolean,
): { vBase: number; costoDia: number; costoHora: number } {
  const vBase = cuadrilla.integrantes.reduce((s, int) => {
    const cargo = cargoMap.get(int.cargo_id);
    const cant = parseNum(int.cantidad);
    return s + (cargo ? (cargo.valorBasico || 0) * cant : 0);
  }, 0);
  // Guard ÷0 (días/mes=0 daba Infinity/NaN en Costo/día); mismo default que calcCargos.
  const dm = diasMes > 0 ? diasMes : FALLBACK_JORNADA.dias;
  const hm = horasMes > 0 ? horasMes : FALLBACK_JORNADA.horas;
  return {
    vBase: round2(vBase),
    costoDia: round2(vBase / dm),
    costoHora: esHora ? vBase : round2(vBase / hm),
  };
}

// ─── Subtotales por RECURSO (una sola copia: los usan calcAPU y el export Excel/PDF) ───
// Parseo con fallback conservando 0 legítimo (consumo 0 = insumo sin costo; desperdicio
// 0 % = sin merma): el `|| 1`/`|| 5` anterior los inflaba.
function numOk(v: unknown, fallback: number): number {
  const n = parseNum(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Subtotal de una fila de mano de obra: jornal del cargo × personas × rendimiento (jornadas por unidad de obra). Ej: $80.000/día × 2 personas × 0.5 = $80.000. */
export function moSubtotal(jornal: number, r: ApuRecursoMO): number {
  return jornal * parseNum(r.cant_personas) * parseNum(r.rendimiento);
}

/** Subtotal de una fila de equipo: costo por hora × rendimiento (horas de uso por unidad de obra). Ej: $15.000/h × 0.25 = $3.750. */
export function eqSubtotal(costoHora: number, r: ApuRecursoEquipo): number {
  return costoHora * parseNum(r.rendimiento);
}

/** Consumo efectivo de un insumo en el APU: NaN/negativo cae a 1 (unidad por unidad de obra); 0 es legítimo. */
export function consumoEfectivo(r: ApuRecursoInsumo): number {
  return numOk(r.consumo, 1);
}

/** Desperdicio efectivo (%): NaN/negativo cae a 5; 0 % es legítimo. */
export function despEfectivoPct(r: ApuRecursoInsumo): number {
  return numOk(r.desperdicios_pct, 5);
}

/** Costo unitario del insumo del catálogo. 'Preparado en obra' toma el costo del APU básico de referencia; sin básico válido cae al costo propio + aviso en consola dev (antes se subestimaba a 0 en silencio). */
export function insCostoU(
  ins: Insumo | undefined,
  abMap: Map<string, ApuCalculado> | null,
): number {
  if (!ins) return 0;
  if (ins.origen === 'Preparado en obra') {
    const ref = abMap?.get(ins.apu_basico_id);
    if (ref) return ref.costo_unitario;
    devError('APU preparado en obra sin básico válido:', ins.apu_basico_id);
    return ins.costo_unitario || 0;
  }
  return ins.costo_unitario;
}

/** Subtotal de una fila de insumo: costo unitario × consumo × (1 + desperdicio). Ej: $30.000/bulto × 0.35 × 1.05 = $11.025. */
export function insSubtotal(
  ins: Insumo | undefined,
  abMap: Map<string, ApuCalculado> | null,
  r: ApuRecursoInsumo,
): number {
  return insCostoU(ins, abMap) * consumoEfectivo(r) * (1 + despEfectivoPct(r) / 100);
}

/** Subtotal de una fila de transporte: 'Global' cobra tarifa fija; el resto multiplica tarifa × distancia_km. */
export function transSubtotal(r: ApuRecursoTransporte): number {
  return r.unidad === 'Global' ? parseNum(r.tarifa) : parseNum(r.tarifa) * parseNum(r.distancia_km);
}
