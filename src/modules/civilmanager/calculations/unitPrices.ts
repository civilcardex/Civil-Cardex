/**
 * Motor de precios unitarios (APU, Análisis de Precios Unitarios) de CivilManager: combina
 * mano de obra, herramienta menor, equipos, insumos, transporte y prestaciones. Ej: MO $120
 * + EQ $10 + INS $300 + TRANS $1000 con herr 0 % y sin FP da totalDirecto $1.430.
 */
import type { Apu, ApuCalculado, CargoCalculado, Equipo, Insumo } from '../types.ts';
import { round2 } from '../../../utils/round.ts';
import { parseNum } from './numberFormat.ts';
import { cargoJornal } from './labor.ts';
import { eqSubtotal, insSubtotal, moSubtotal, transSubtotal } from './resources.ts';

/** Motor de precios unitarios (APU).
 * A diferencia del prototipo original, `herr` (herramienta menor) SÍ se incluye en totalDirecto/costo_unitario — en el prototipo se calculaba y mostraba en pantalla pero no se sumaba al costo real usado en presupuestos. */
export function calcAPU(
  a: Apu,
  cargosCalc: CargoCalculado[],
  equipos: Equipo[],
  insumos: Insumo[],
  apusBasicoCalc: ApuCalculado[] | null,
  herrPct: number,
  factorPrest: number,
  usarFP: boolean,
  esHora: boolean,
  cargoMapIn?: Map<string, CargoCalculado>,
  eqMapIn?: Map<string, Equipo>,
  insMapIn?: Map<string, Insumo>,
): ApuCalculado {
  const cargoMap = cargoMapIn || new Map(cargosCalc.map((c) => [c.id, c]));
  const eqMap = eqMapIn || new Map(equipos.map((e) => [e.id, e]));
  const insMap = insMapIn || new Map(insumos.map((x) => [x.id, x]));
  const abMap = apusBasicoCalc ? new Map(apusBasicoCalc.map((b) => [b.id, b])) : null;

  const subMO = round2(
    (a.recursos_mo || []).reduce((s, r) => {
      const cargo = cargoMap.get(r.cargo_id);
      if (!cargo) return s;
      return s + moSubtotal(cargoJornal(cargo, usarFP, esHora), r);
    }, 0),
  );

  const herr = round2(subMO * (herrPct / 100));

  const subEq = round2(
    (a.recursos_eq || []).reduce((s, r) => {
      const eq = eqMap.get(r.equipo_id);
      return s + (eq ? eqSubtotal(parseNum(eq.costo_hora), r) : 0);
    }, 0),
  );

  const subIns = round2(
    (a.recursos_ins || []).reduce((s, r) => {
      const ins = insMap.get(r.insumo_id);
      return s + insSubtotal(ins, abMap, r);
    }, 0),
  );

  const subTrans = round2((a.recursos_transporte || []).reduce((s, r) => s + transSubtotal(r), 0));

  const vrPrest = usarFP ? round2(subMO * (parseNum(factorPrest) / 100)) : 0;
  const subPers = round2(subMO + vrPrest);
  const totalDirecto = round2(subEq + subIns + subTrans + subPers + herr);

  return {
    id: a.id,
    subMO,
    herr,
    subEq,
    subIns,
    subTrans,
    vrPrest,
    subPers,
    totalDirecto,
    costo_unitario: totalDirecto,
  };
}
