/** Potencia y selección comercial del motor EPC: potencia hidráulica (W), potencia al freno
 *  (W/HP), potencia mecánica de diseño con factor de seguridad (FS), entrada eléctrica,
 *  selección NEMA/IEC, margen, totales, curva del fabricante y puntos de operación en
 *  paralelo. Ej: Qb 6,4 L/s y HMT 49,93 m → 8,11 HP de diseño, motor 10 HP (7,5 kW). */
import { EP_HP2KW, kwAHp, sugerirPotencia, type SeriePot } from './epCatalog.ts';
import type { EpcIn, EpcR } from './epTypes.ts';

/** Potencias por bomba del motor: hidráulica (W), P al freno (W y HP), mecánica de diseño
 *  (HP y kW) y entrada eléctrica (W y kW), más FS efectivo y si se aplicó. */
export interface EpcPotencias {
  fsAplicado: boolean;
  fsEfectivo: number;
  phid: number;
  pb: number;
  pbhp: number;
  pins: number;
  pinkw: number;
  peleW: number;
  peleKw: number;
}

/** Potencia al freno = hidráulica ÷ (η_bomba × η_motor); la de diseño es al freno × FS salvo
 *  que el fabricante ya haya incluido el margen (fsIncluido). La entrada eléctrica coincide
 *  con la potencia absorbida. Ej: Qb 6,4 L/s, HMT 49,93 m, ηb 0,72, ηm 0,90 y FS 1,25 →
 *  pins 8,11 HP. */
export function calcularPotencias(ep: EpcIn, qb: number, hmt: number): EpcPotencias {
  const fsAplicado = !(ep.fsIncluido === true);
  const fsValido = Number.isFinite(ep.fs) ? ep.fs : 0;
  const fsEfectivo = fsAplicado ? fsValido : 1;
  // Como V() del HTML: si falta la geometría (HMT no finita) se calcula con 0 y el motor
  // informa los datos faltantes; nunca se propaga NaN a potencias ni al motor comercial.
  const altura = Number.isFinite(hmt) ? Math.max(hmt, 0) : 0;
  const phid = 1000 * 9.81 * (qb / 1000) * altura;
  // Como el HTML V24: P al freno = P_hid ÷ (η_bomba × η_motor), y la potencia sugerida
  // del motor = P al freno × FS. La entrada eléctrica coincide con esa potencia absorbida.
  const pb = ep.etab > 0 && ep.etam > 0 ? phid / (ep.etab * ep.etam) : 0;
  const pbhp = pb / 745.7;
  const pins = pbhp * fsEfectivo;
  const pinkw = (pb * fsEfectivo) / 1000;
  const peleW = pb;
  const peleKw = peleW / 1000;
  return { fsAplicado, fsEfectivo, phid, pb, pbhp, pins, pinkw, peleW, peleKw };
}

/** Selección comercial del motor: serie efectiva, sugerencia del catálogo, placa elegida
 *  (manual se respeta aunque quede corta) y margen de la placa sobre el requisito. */
export interface EpcPotenciaComercial {
  seriePot: SeriePot;
  sug: { hp: number; kw: number; fuera: boolean };
  potManual: boolean;
  potComHp: number;
  potComKw: number;
  potOrigen: EpcR['potOrigen'];
  potMargenPct: number;
}

/** Elige la potencia comercial en la serie NEMA (HP) o IEC (kW) y calcula el margen de la placa
 *  sobre el requisito. Ej: 8,11 HP de diseño en NEMA → potComHp 10 y potComKw 7,5. */
export function seleccionarPotenciaComercial(
  ep: EpcIn,
  pins: number,
  pinkw: number,
): EpcPotenciaComercial {
  const seriePot: SeriePot = ep.seriePot === 'iec' ? 'iec' : 'nema';
  const sug = sugerirPotencia(pins, pinkw, seriePot);
  const potManual =
    seriePot === 'iec' ? !!(ep.potSelKw && ep.potSelKw > 0) : !!(ep.potSel && ep.potSel > 0);
  const potComHp = potManual
    ? seriePot === 'iec'
      ? kwAHp(ep.potSelKw ?? 0)
      : (ep.potSel ?? 0)
    : sug.hp;
  // Manual NEMA usa la tabla comercial HP→kW (como V24): 7,5 HP → 5,5 kW.
  const potComKw = potManual
    ? seriePot === 'iec'
      ? (ep.potSelKw ?? 0)
      : (EP_HP2KW[potComHp] ?? potComHp * 0.7457)
    : sug.kw;
  const potOrigen: EpcR['potOrigen'] = potManual ? 'manual' : 'auto';
  const potMargenPct =
    seriePot === 'iec'
      ? pinkw > 0
        ? ((potComKw - pinkw) / pinkw) * 100
        : 0
      : pins > 0
        ? ((potComHp - pins) / pins) * 100
        : 0;
  return { seriePot, sug, potManual, potComHp, potComKw, potOrigen, potMargenPct };
}

/** Ficha del fabricante (P5): modelo, máxima potencia al eje de la curva y veredicto de la
 *  placa; sin curva la selección queda marcada como predimensionamiento. */
export interface EpcCurvaFabricante {
  modBomba: string;
  potMaxCurvaHp: number | null;
  curvaEstado: EpcR['curvaEstado'];
  curvaCaso: string | null;
  predimensionamiento: boolean;
}

/** Evalúa si la placa cubre la máxima potencia al eje del intervalo operativo de la curva.
 *  Ej: modBomba 'B-32', potMaxCurvaHp 6,0 y placa 7,5 HP → curvaEstado 'cumple'. */
export function evaluarCurvaFabricante(
  ep: EpcIn,
  qb: number,
  hmt: number,
  nt: number,
  potComHp: number,
): EpcCurvaFabricante {
  const modBomba = (ep.modBomba ?? '').trim();
  const potMaxCurvaHp = ep.potMaxCurvaHp != null && ep.potMaxCurvaHp > 0 ? ep.potMaxCurvaHp : null;
  const curvaEstado: EpcR['curvaEstado'] =
    potMaxCurvaHp == null ? 'sin-dato' : potComHp + 1e-9 >= potMaxCurvaHp ? 'cumple' : 'no-cumple';
  const curvaCaso =
    potMaxCurvaHp != null
      ? `Punto de diseño de ${modBomba || 'del fabricante'}: Qb ${qb.toFixed(2)} L/s, HMT ${hmt.toFixed(1)} m, ${nt} bomba(s) en servicio`
      : null;
  // Sin ficha de curva la selección es predimensionamiento (como V24/374).
  const predimensionamiento = potMaxCurvaHp == null;
  return { modBomba, potMaxCurvaHp, curvaEstado, curvaCaso, predimensionamiento };
}

/** Puntos de operación en paralelo (P6): por cada combinación 1..nt, caudal y potencia con la
 *  misma HMT y eficiencia constante, más el peor caso del rango declarado opMin..nt. */
export interface EpcOperacionParalelo {
  opPuntos: EpcR['opPuntos'];
  opPeor: EpcR['opPeor'];
  opMin: number | null;
}

/** Calcula los puntos de operación con 1..nt bombas activas y el peor caso del rango declarado;
 *  la reserva no opera. Ej: qd 12,8 L/s, nt 2 y HMT 49,93 m → 2 puntos y peor n=2. */
export function calcularOperacionParalelo(
  ep: EpcIn,
  qd: number,
  nt: number,
  hmt: number,
  fsEfectivo: number,
): EpcOperacionParalelo {
  const opMin = ep.opMin != null && ep.opMin >= 1 && ep.opMin < nt ? Math.floor(ep.opMin) : null;
  const altura = Number.isFinite(hmt) ? Math.max(hmt, 0) : 0;
  const opPuntos = Array.from({ length: nt }, (_, i) => {
    const n = i + 1;
    const qn = qd / n;
    const phidN = 1000 * 9.81 * (qn / 1000) * altura;
    // Mismo modelo que calcularPotencias: P al freno = P_hid ÷ (η_bomba × η_motor).
    const pbN = ep.etab > 0 && ep.etam > 0 ? phidN / (ep.etab * ep.etam) : 0;
    return {
      n,
      qb: qn,
      pbhp: pbN / 745.7,
      pinsHp: (pbN / 745.7) * fsEfectivo,
      peleKw: pbN / 1000,
    };
  });
  // Peor caso solo sobre el rango declarado: sin opMin, el punto de diseño (nt).
  const rangoOp = opPuntos.filter((p) => p.n >= (opMin ?? nt));
  const peor = rangoOp.reduce((a, b) => (b.pinsHp > a.pinsHp ? b : a), rangoOp[0]);
  const opPeor = peor ? { n: peor.n, pinsHp: peor.pinsHp } : null;
  return { opPuntos, opPeor, opMin };
}

/** Totales del conjunto: potencia de diseño en servicio (HP), placa instalada (HP) y demanda
 *  eléctrica simultánea en servicio e instalada (kW). Ej: pins 8,11 HP con nt 2 → 16,22 HP. */
export function totalesPotencia(
  pins: number,
  potComHp: number,
  peleKw: number,
  nt: number,
  ntot: number,
): {
  potSvcHpTot: number;
  potInstHpTot: number;
  peleKwSvcTot: number;
  peleKwInstTot: number;
} {
  return {
    potSvcHpTot: pins * nt,
    potInstHpTot: potComHp * ntot,
    peleKwSvcTot: peleKw * nt,
    peleKwInstTot: peleKw * ntot,
  };
}

/** Resultado completo del bloque de potencia del motor EPC (potencias, selección, curva,
 *  paralelo y totales) listo para volcar en EpcR. */
export interface EpcPotencia
  extends EpcPotencias, EpcPotenciaComercial, EpcCurvaFabricante, EpcOperacionParalelo {
  potSvcHpTot: number;
  potInstHpTot: number;
  peleKwSvcTot: number;
  peleKwInstTot: number;
}

/** Orquesta el bloque de potencia del motor: potencias → selección comercial → curva del
 *  fabricante → puntos en paralelo → totales.
 *  Ej: cálculo con Qb 6,4 L/s y HMT 49,93 m → pins 8,11 HP, potComHp 10 y potComKw 7,5. */
export function calcularPotencia(
  ep: EpcIn,
  datos: { qd: number; qb: number; nt: number; ntot: number; hmt: number },
): EpcPotencia {
  const { qd, qb, nt, ntot, hmt } = datos;
  const potencias = calcularPotencias(ep, qb, hmt);
  const comercial = seleccionarPotenciaComercial(ep, potencias.pins, potencias.pinkw);
  const curva = evaluarCurvaFabricante(ep, qb, hmt, nt, comercial.potComHp);
  const operacion = calcularOperacionParalelo(ep, qd, nt, hmt, potencias.fsEfectivo);
  const totales = totalesPotencia(potencias.pins, comercial.potComHp, potencias.peleKw, nt, ntot);
  return { ...potencias, ...comercial, ...curva, ...operacion, ...totales };
}
