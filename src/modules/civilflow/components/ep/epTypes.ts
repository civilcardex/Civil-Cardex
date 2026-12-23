/** Tipos del motor EPC (Equipo de Presión): entradas, alertas y resultado completo, más los
 *  tipos de catálogo, tubería, cisterna y evaluación de P máx. que consume el contrato.
 *  Se separan de la lógica para que cada subdominio importe solo tipos y no arrastre cálculo.
 *  Ej: calcularEpc(ep: EpcIn): EpcR devuelve hmt (m.c.a.), pins (HP) y alertas. */
import type { EpcCis } from './epCistern.ts';
import type { EpcDn } from './epPipeSizing.ts';
import type { EpcPmaxEval } from './epDiagnostics.ts';
import type { EpcUso, MatEpc, SeriePot } from './epCatalog.ts';

export type { EpcCis, EpcDn, EpcPmaxEval, EpcUso, MatEpc, SeriePot };

/** Inputs del motor — todo en m.c.a./m/L/s SIEMPRE (la unidad del proyecto convierte en la UI). */
export interface EpcIn {
  modo: 'red' | 'cis';
  qac: number;
  hfac: number;
  pred: number;
  pmin: number;
  apcrit: string;
  apsel: number; // -1 = otro
  pmax: number;
  zbomba: number;
  ztop: number;
  poffmax: number | null;
  altitud: number;
  temp: number;
  margen: number;
  dif: number;
  qminp: number;
  ciclos: number;
  etab: number;
  etam: number;
  fs: number;
  vsuc: number;
  vimp: number;
  nt: number;
  nr: number;
  mat: string;
  hfauto: boolean;
  hfotros: number;
  // cisterna
  zcis: number;
  hfcis: number;
  diasauto: number;
  vincendio: number;
  usos: EpcUso[];
  cisHu: number;
  cisHs: number;
  cisBl: number;
  cisQa: number | null;
  cisHsum: number;
  cisDc: boolean;
  // potencia comercial elegida (0 = auto)
  potSel: number;
  /** Serie comercial del motor: 'iec' = placa en kW; 'nema'/ausente = placa en HP (legado). */
  seriePot?: SeriePot;
  /** Potencia manual en kW (solo serie IEC; 0/ausente = sin manual IEC). */
  potSelKw?: number;
  /** Justificación del factor de seguridad (P4: criterio configurable documentado). */
  fsJust?: string;
  /** true = el fabricante ya incluyó el margen: el FS no se aplica otra vez (P4). */
  fsIncluido?: boolean;
  /** Modelo de bomba del fabricante (P5; vacío = predimensionamiento). */
  modBomba?: string;
  /** Potencia máxima absorbida al eje en el intervalo operativo de la curva (HP; null = sin curva). */
  potMaxCurvaHp?: number | null;
  /** Velocidad de giro de la bomba (rpm; solo trazabilidad del punto de operación, P6). */
  velBomba?: number | null;
  /** Bombas mínimas en operación (P6; null/vacío = operación normal con nt: el peor caso
   *  solo se evalúa hasta nt y no genera aviso). */
  opMin?: number | null;
  /** DN manual por tramo (0/undefined = automático): colectores y ramales por bomba. */
  dnSucSel?: number;
  dnImpSel?: number;
  dnBsucSel?: number;
  dnBimpSel?: number;
  /** NPSHr del fabricante (m; null = sin verificar contra curva). */
  npshr?: number | null;
  /** Precarga del tanque como % de la presión de arranque (def. 90; criterio del equipo). */
  pn2Pct?: number;
  /** Volumen comercial adoptado del tanque (L; 0 = el calculado mínimo). */
  tanqueSel?: number;
  /** Pérdida de succión manual del cuarto (m; solo con hfauto=false, para el NPSH). */
  hfSucMan?: number | null;
}

/** Alerta del cálculo en 3 niveles: 'er' bloquea la emisión, 'wa' advierte y 'in' es una
 *  recomendación PARA LA RED (el equipo cumple). h = cómo resolverlo (lista numerada);
 *  go = campo a enfocar («Ir al dato»); fix = arreglo directo con un clic. */
export interface EpcAlerta {
  tipo: 'er' | 'wa' | 'in';
  msg: string;
  h: string[];
  /** Campo al que saltar ('Ir al dato'). */
  go?: string;
  /** Arreglo directo: valor sugerido para el campo. */
  fix?: { go: string; val: number; t: string };
}

/** RESULTADO COMPLETO del motor EPC (todo en m.c.a. — la unidad del proyecto convierte en
 *  la UI). Incluye entradas ecoadas (qac/pmin/…), cadena de alturas (hg/pdesc/hsuc/hmt/hcero),
 *  potencias (phid/pb/pbhp/pins/pinkw), control variador (ponMca/pset/poffMca/pn2Mca/vu/vtk/alfa),
 *  diámetros (dnSuc/dnImp/dnB/dnBs), NPSH (npshd/patm/pvMca), presión admisible y PSV (paMin/psv),
 *  potencia comercial (potComHp/potComKw), cisterna (cis), alertas y datos faltantes (incompleto). */
export interface EpcR {
  qac: number;
  hfac: number;
  hfotros: number;
  pred: number;
  pmin: number;
  pmax: number;
  zbomba: number;
  ztop: number;
  zcis: number;
  hfcis: number;
  poffmax: number | null;
  altitud: number;
  temp: number;
  margen: number;
  dif: number;
  qminp: number;
  ciclos: number;
  etab: number;
  etam: number;
  fs: number;
  nt: number;
  nr: number;
  ntot: number;
  vsuc: number;
  vimp: number;
  apcrit: string;
  apIdx: number;
  mat: string;
  hfauto: boolean;
  cdia: number;
  usos: EpcUso[];
  vcisCons: number;
  vcisTot: number;
  vincendio: number;
  diasauto: number;
  qd: number;
  qb: number;
  hg: number;
  pdesc: number;
  hsuc: number;
  hmt: number;
  hcero: number;
  hmtDesc: string;
  phid: number;
  /** Potencia AL EJE por bomba (W) = hidráulica / η_bomba. */
  pb: number;
  pbhp: number;
  /** Potencia mecánica de diseño por bomba (HP) = al eje × FS — contra esto se elige el motor. */
  pins: number;
  /** Potencia mecánica de diseño (kW). */
  pinkw: number;
  /** Entrada ELÉCTRICA del motor por bomba (W / kW) = al eje / η_motor, sin FS. */
  peleW: number;
  peleKw: number;
  pset: number;
  ponMca: number;
  poffMca: number;
  ponBar: number;
  poffBar: number;
  pn2Mca: number;
  pn2Bar: number;
  vu: number;
  /** Volumen total MÍNIMO calculado (L); 0 si la banda no permite calcularlo. */
  vtk: number;
  /** Volumen adoptado (L): tanque manual si se eligió, si no el mínimo calculado. */
  vtkAdoptado: number;
  tanqueSel: number;
  /** Volumen útil disponible del tanque adoptado (L) = α × adoptado. */
  vuDisp: number;
  alfa: number;
  qmin: number;
  tc: number;
  patm: number;
  pvMca: number;
  dnSuc: EpcDn;
  dnImp: EpcDn;
  dnB: EpcDn;
  dnBs: EpcDn;
  npshd: number;
  hfsc: number;
  HC: { tot: number; suc: number; p: Array<[string, number]> };
  paMin: number | null;
  psv: number;
  matNombre: string;
  potComHp: number;
  potComKw: number;
  /** Origen de la potencia comercial: automática (primer motor apto) o elegida a mano.
   *  Se conserva la manual aunque quede corta: la insuficiencia se avisa, nunca se pisa. */
  potOrigen: 'auto' | 'manual';
  /** Serie comercial efectiva y requisito/sugerencia en ambas unidades (P2/P3). */
  seriePot: SeriePot;
  potReqHp: number;
  potReqKw: number;
  potSugHp: number;
  potSugKw: number;
  /** true = ni el mayor motor de la serie cubre el requisito. */
  potFueraCatalogo: boolean;
  /** Margen de la placa sobre el requisito, en la unidad de la serie (%). */
  potMargenPct: number;
  /** Potencia mecánica de diseño del conjunto EN SERVICIO (HP) y placa instalada total (HP). */
  potSvcHpTot: number;
  potInstHpTot: number;
  /** Demanda eléctrica simultánea en servicio e instalada (kW, sin reserva en servicio). */
  peleKwSvcTot: number;
  peleKwInstTot: number;
  /** Factor de seguridad: valor, justificación, si se aplicó y su base (potencia al eje). */
  fsJust: string;
  fsAplicado: boolean;
  /** Ficha del fabricante (P5): modelo, máxima potencia al eje de la curva y su veredicto. */
  modBomba: string;
  potMaxCurvaHp: number | null;
  curvaEstado: 'sin-dato' | 'cumple' | 'no-cumple';
  curvaCaso: string | null;
  /** Puntos de operación por cantidad de bombas activas (paralelo, P6): misma HMT y
   *  eficiencia constante — SUPUESTO de predimensionamiento hasta tener curvas.
   *  `opPeor` solo cubre el rango declarado (opMin..nt; sin declarar, solo nt). */
  opPuntos: Array<{ n: number; qb: number; pbhp: number; pinsHp: number; peleKw: number }>;
  opPeor: { n: number; pinsHp: number } | null;
  /** Bombas mínimas en operación declaradas (null = operación normal con nt). */
  opMin: number | null;
  /** La potencia máxima declarada por sí sola no verifica la operación bomba–sistema. */
  predimensionamiento: boolean;
  /** NPSH requerido por el fabricante (m; null = sin ficha) y su margen disponible. */
  npshReq: number | null;
  npshMargen: number | null;
  npshEstado: 'sin-dato' | 'cumple' | 'no-cumple';
  /** Evaluación única de la parada contra el límite admisible (Perfil o P máx. del sistema). */
  pmaxEval: EpcPmaxEval;
  cis: EpcCis | null;
  alertas: EpcAlerta[];
  incompleto: string[] | null;
}
