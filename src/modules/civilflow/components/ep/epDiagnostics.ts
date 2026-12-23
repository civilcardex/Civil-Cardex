import { estadoTanque, type EpcTanque } from './epTank.ts';
import { bombasValidas, MAX_BOMBAS } from './epHydraulics.ts';
import { apLim } from './epAparatos.ts';
import {
  EP_MATS,
  EP_POT_COM_HP,
  EP_POT_COM_KW_IEC,
  type MatEpc,
  type SeriePot,
} from './epCatalog.ts';
import type { EpcCis } from './epCistern.ts';
import type { EpcAlerta, EpcIn } from './epEngine.ts';
import { selectDn, type EpcDn } from './epPipeSizing.ts';

/** Evaluación ÚNICA de la presión de parada contra su límite admisible: el del Perfil si
 *  existe, si no la P máx. del sistema. La usan pantalla, alertas y memoria para no
 *  discrepar. Ej: parada 61, poffmax 50 → {exceso:true, limite:50, fuente:'perfil'}. */
export interface EpcPmaxEval {
  parada: number;
  limite: number | null;
  fuente: 'perfil' | 'sistema' | 'sin-dato';
  exceso: boolean;
  /** Cuánto supera al límite (m.c.a.); null si no hay límite o no hay exceso. */
  excesoMca: number | null;
}

/** Tolerancia común de la comparación de presión (0,1 mm de columna de agua). */
export const EP_TOL_PMAX = 1e-6;

/** Evalúa la parada contra el límite admisible y distingue cumplimiento, exceso y falta
 *  de información. Ej: evaluarPmax(61, 50, 51).exceso → true (manda el Perfil). */
export function evaluarPmax(parada: number, poffmax: number | null, pmax: number): EpcPmaxEval {
  const limite = poffmax != null ? poffmax : pmax > 0 ? pmax : null;
  const fuente = poffmax != null ? 'perfil' : limite != null ? 'sistema' : 'sin-dato';
  const dif = limite != null ? parada - limite : null;
  return {
    parada,
    limite,
    fuente,
    exceso: dif != null && dif > EP_TOL_PMAX,
    excesoMca: dif != null && dif > 0 ? dif : null,
  };
}

interface EpcDiagnosticValues {
  tanque: Pick<EpcTanque, 'alfa' | 'vu' | 'vuDisp' | 'tanqueSel'>;
  red: boolean;
  mat: MatEpc;
  qd: number;
  qb: number;
  dnSuc: EpcDn;
  dnImp: EpcDn;
  dnB: EpcDn;
  dnBs: EpcDn;
  hg: number;
  poffMca: number;
  hmt: number;
  npshd: number;
  cdia: number;
  cis: EpcCis | null;
  paMin: number | null;
  psv: number;
  /** Requisito y selección del motor calculados UNA vez en el motor (P1: fuente única). */
  pins: number;
  pinkw: number;
  potComHp: number;
  potComKw: number;
  seriePot: SeriePot;
  potFueraCatalogo: boolean;
  potMaxCurvaHp: number | null;
  curvaEstado: 'sin-dato' | 'cumple' | 'no-cumple';
  opPeor: { n: number; pinsHp: number } | null;
  opMin: number | null;
  predimensionamiento: boolean;
  fsJust: string;
  fsAplicado: boolean;
}

/** Genera las alertas en el orden de la memoria de cálculo. Ej: primero indica si faltan entradas. */
export function diagnosticarEpc(ep: EpcIn, datos: EpcDiagnosticValues) {
  const {
    red,
    mat,
    qd,
    qb,
    dnSuc,
    dnImp,
    dnB,
    dnBs,
    hg,
    poffMca,
    hmt,
    npshd,
    cdia,
    cis,
    paMin,
    psv,
    pins,
    pinkw,
    potComHp,
    potComKw,
    seriePot,
    potFueraCatalogo,
    potMaxCurvaHp,
    curvaEstado,
    opPeor,
    opMin,
    fsJust,
    fsAplicado,
  } = datos;
  // ── Alertas [er/wa/in, qué pasa, cómo resolverlo[], campo, fix] — port de las 19 del HTML ──
  const A: EpcAlerta[] = [];
  const ad =
    (k: EpcAlerta['tipo']) =>
    (t: string, h: string[], go?: string, fix?: EpcAlerta['fix']): void => {
      void A.push({
        tipo: k,
        msg: t.replace(/\.\.$/, '.').replace(/\.\.\s/g, '. '),
        h: (h || []).map((x) => x.replace(/\.$/, '')),
        go,
        fix,
      });
    };
  const er = ad('er'),
    wa = ad('wa'),
    inf = ad('in');
  const uS = 'm.c.a.';
  const PU = (x: number): string =>
    `${x.toLocaleString('es-CO', { maximumFractionDigits: 2 })} ${uS}`;
  const F2 = (x: number, d = 2): string => x.toLocaleString('es-CO', { maximumFractionDigits: d });
  const setP = (go: string, val: number, t: string): EpcAlerta['fix'] => ({ go, val, t });

  // Datos obligatorios: sin ellos el EPC no calcula.
  const FAL: string[] = [],
    FALid: string[] = [];
  const vac = (v: number): boolean => !isFinite(v) || v === 0;
  // Cota vacía = NaN (ausente); 0 m es una cota válida.
  const faltaCota = (v: number): boolean => !isFinite(v);
  const oblig: Array<[number, string, boolean, string]> = [
    [ep.qac, 'Caudal de diseño Qac', true, 'qac'],
    [ep.hfac, 'Pérdidas red AC Hf_ac', true, 'hfac'],
    [ep.pmin, 'Presión mínima Pmin', true, 'pmin'],
    [ep.pmax, 'Presión máxima Pmáx', true, 'pmax'],
    [ep.zbomba, 'Cota de la descarga z_bomba', false, 'zbomba'],
    [ep.ztop, 'Cota del punto crítico z_top', false, 'ztop'],
  ];
  for (const [v, l, pos, id] of oblig) {
    if ((pos ? vac(v) : faltaCota(v)) || (pos && !(v > 0))) {
      FAL.push(l + (pos && isFinite(v) ? ' (mayor que 0)' : ''));
      FALid.push(id);
    }
  }
  if (faltaCota(ep.ztop) === false && faltaCota(ep.zbomba) === false && ep.ztop <= ep.zbomba) {
    FAL.push('z_top debe estar por encima de z_bomba');
    FALid.push('ztop');
  }
  if (red) {
    if (!(ep.pred > 0)) {
      FAL.push('Presión en la succión Pred (mayor que 0)');
      FALid.push('pred');
    }
  } else {
    if (faltaCota(ep.zcis)) {
      FAL.push('Nivel mínimo de la cisterna z_cis');
      FALid.push('zcis');
    }
    if (vac(ep.hfcis)) {
      FAL.push('Pérdidas de succión Hf_suc');
      FALid.push('hfcis');
    }
    if (!(cdia > 0)) {
      FAL.push('Consumo diario (tabla de usos)');
      FALid.push('cis-hu');
    }
    if (!(ep.diasauto > 0)) {
      FAL.push('Días de autonomía');
      FALid.push('diasauto');
    }
  }
  if (FAL.length)
    er(
      'Faltan datos para calcular: ' + FAL.join('. ') + '.',
      [
        'Complete los datos indicados, o impórtelos del Perfil de presiones con «Importar datos del Perfil de presiones».',
      ],
      FALid[0],
    );
  if (!Number.isInteger(ep.nt) || ep.nt < 1 || ep.nt > MAX_BOMBAS)
    er(
      `Bombas en trabajo: introduzca un entero entre 1 y ${MAX_BOMBAS}. Vista provisional con una bomba sin reserva.`,
      ['Típico: 2 bombas en trabajo para caudales medianos; 1 en edificaciones pequeñas.'],
      'nt',
      setP('nt', 1, 'Usar 1'),
    );
  else if (!bombasValidas(ep.nt, ep.nr))
    er(
      `Bombas en reserva: indique un entero no negativo. El montaje admite hasta ${MAX_BOMBAS} bombas en total. Vista provisional con una bomba sin reserva.`,
      ['Revise el número de bombas en trabajo y en reserva.'],
      'nr',
    );
  if (ep.tanqueSel != null && (!Number.isFinite(ep.tanqueSel) || ep.tanqueSel < 0))
    er(
      'Volumen comercial inválido.',
      ['Indique litros positivos o deje vacío para calcular el mínimo.'],
      'tanqueSel',
    );
  else if (estadoTanque(datos.tanque) === 'Insuficiente')
    er(
      'Tanque comercial insuficiente: el volumen útil disponible es inferior al requerido.',
      ['Elija un tanque de mayor capacidad o deje vacío el volumen comercial.'],
      'tanqueSel',
    );
  const L = apLim(ep.apsel);
  if (L && ep.pmin < L.confort - 0.05)
    wa(
      `Pmin (${F2(ep.pmin)} ${uS}) por debajo del confort de «${L.nombre}» (${F2(L.confort)} ${uS}).`,
      [
        'Confirme en la ficha del fabricante que la grifería del punto crítico es de baja presión.',
        'Si no lo es, use la presión de confort del aparato.',
      ],
      'pmin',
      setP('pmin', L.confort, 'Usar confort'),
    );
  if (!(Math.round(ep.nr) >= 1))
    wa(
      'Sin bomba de reserva: los parámetros a garantizar exigen al menos 1.',
      ['Agregue al menos 1 bomba de reserva con alternancia y arranque automático por falla.'],
      'nr',
      setP('nr', 1, 'Poner 1 de reserva'),
    );
  if (!(ep.ciclos >= 1))
    er(
      'Arranques por hora debe ser ≥ 1 (se calcula con 1).',
      [
        'Use el máximo que admite el motor según el fabricante; con variador típico hasta 20 arranques/h.',
      ],
      'ciclos',
      setP('ciclos', 20, 'Usar 20'),
    );
  if (ep.ciclos > 20)
    wa(
      'Arranques por hora por encima de 20: verifique el máximo del motor y del variador.',
      ['El dato del fabricante manda; si admite menos, baje los ciclos y el tanque crecerá.'],
      'ciclos',
    );
  if (!(ep.etab > 0 && ep.etab <= 1 && ep.etam > 0 && ep.etam <= 1))
    er(
      'Las eficiencias de bomba y motor deben estar entre 0 y 1.',
      [
        'Típico: bomba η_b 0,60–0,80. motor + variador η_m 0,85–0,92. Tome el valor de la curva del fabricante.',
      ],
      !(ep.etab > 0 && ep.etab <= 1) ? 'etab' : 'etam',
    );
  if (ep.fs < 1 && fsAplicado)
    wa(
      'Factor de seguridad de potencia menor que 1.',
      ['Típico 1,15–1,30 para cubrir desgaste y desviaciones del punto de operación.'],
      'fs',
      setP('fs', 1.25, 'Usar 1,25'),
    );
  // Sin justificación solo se avisa al subir del criterio base (1,25): el caso de
  // referencia I1 ya trae ese valor documentado en el plan y no debe alertar.
  if (fsAplicado && ep.fs > 1.25 && !(fsJust ?? '').trim())
    wa(
      `Factor de seguridad ${F2(ep.fs)} sin justificación registrada.`,
      [
        'Indique por qué se aplica (desgaste, desviación del punto de operación, criterio del fabricante): es un dato de diseño, no un ajuste libre.',
        'Si el fabricante ya incluyó el margen, marque «margen ya incluido» en vez de duplicarlo.',
      ],
      'fs',
    );
  if (!(ep.dif > 0))
    er(
      'La banda de control debe ser mayor que 0: el tanque no se puede calcular.',
      ['Típico 3–10 m.c.a. (0,3–1,0 bar) entre arranque y parada.'],
      'dif',
      setP('dif', 5, 'Usar 5 m.c.a.'),
    );
  if (ep.margen < 0)
    wa(
      'Margen sobre P mín. negativo: el arranque quedaría por debajo de la presión mínima.',
      ['Use un margen de 0 a 3 m.c.a. sobre la P mínima en la descarga.'],
      'margen',
      setP('margen', 2, 'Usar 2 m.c.a.'),
    );
  if (qd > 0 && hmt <= 0)
    inf(
      'La presión disponible en la succión basta para el punto crítico (HMT ≤ 0).',
      [
        `Verifique que Pred (${PU(ep.pred)}) sea la presión mínima garantizada por la empresa de servicios en la hora de mayor consumo.`,
        'Si es así, la red puede alimentar sin equipo de presión; si no, use la Pred mínima real.',
      ],
      'pred',
    );
  // Parada sobre la máxima admisible (misma evaluación que pantalla y memoria): el equipo
  // está bien; la red necesita bajar presión.
  const pEval = evaluarPmax(poffMca, ep.poffmax, ep.pmax);
  if (pEval.exceso) {
    const dl = pEval.excesoMca ?? 0;
    const zl = ep.zbomba + poffMca - (pEval.limite ?? ep.pmax);
    const pFit = (pEval.limite ?? 0) - (hg + ep.hfac) - Math.max(ep.margen, 0) - ep.dif;
    const h = [
      `<b>VRP en las derivaciones de los pisos con aparatos por debajo de la cota ${F2(zl, 1)} m</b>, calibradas para no superar ${PU(ep.pmax)} en el aparato más bajo de cada piso, sin bajar de la presión de confort más las pérdidas del piso.`,
      'Si son varios pisos: zona baja alimentada por una columna con estación reductora (dos VRP en paralelo, una de respaldo).',
      'Alternativa: zonificar con dos equipos de presión (zona alta y zona baja).',
    ];
    if (pFit > 0)
      h.push(
        `O usar en el punto crítico una grifería que funcione con ≤ ${PU(pFit)} (hoy Pmin = ${PU(ep.pmin)}).`,
      );
    h.push(
      `O bajar Hf_ac en ${F2(dl, 1)} m aumentando diámetros en el Perfil.`,
      `Verifique en el Perfil que la clase de las tuberías de las columnas admita la parada (${PU(poffMca)}); si el límite es la tubería, use una clase superior.`,
    );
    inf(
      `Para cumplir la P máx. del sistema (${PU(ep.pmax)}) en los pisos bajos: la parada (${PU(poffMca)}) supera en ${PU(dl)} la máxima admisible ${pEval.fuente === 'perfil' ? 'del Perfil' : 'del sistema'} (${PU(pEval.limite ?? 0)}).`,
      h,
    );
  } else if (pEval.fuente === 'sin-dato') {
    wa(
      'Presión máxima admisible sin dato: no se puede verificar la presión de parada.',
      [
        'Defina la P máx. del sistema o importe el Perfil de presiones.',
        'La parada del equipo es una presión estática que también debe admitir la tubería y los aparatos.',
      ],
      'pmax',
    );
  }
  // Diámetros manuales adoptados: velocidad real por tramo (la seleccionada manda) y validez.
  const tramos: Array<[string, EpcDn, number]> = [
    ['succión colector', dnSuc, ep.vsuc],
    ['impulsión colector', dnImp, ep.vimp],
    ['succión por bomba', dnBs, ep.vsuc],
    ['impulsión por bomba', dnB, ep.vimp],
  ];
  for (const [nombre, d, vObj] of tramos) {
    if (d.invalido)
      er(
        `El DN manual de ${nombre} no existe en el catálogo de ${mat.corto}: se calculó con el automático.`,
        ['Elija un DN de la lista del material o vuelva a «Auto».'],
        'diametros',
      );
    else if (d.manual && d.vreal > vObj * 1.15)
      wa(
        `Velocidad real en ${nombre}: ${F2(d.vreal)} m/s con el DN ${d.dn} manual (objetivo ${F2(vObj)} m/s).`,
        ['Revise pérdidas y golpe de ariete, o suba el DN.'],
        'diametros',
      );
  }
  // Potencia: el requisito (pins/pinkw) y la selección (potCom) llegan del motor ya
  // calculados — aquí solo se verifican (P1: una sola fuente, sin recalcular ni redondear).
  const un = seriePot === 'iec' ? 'kW' : 'HP';
  const reqTxt = seriePot === 'iec' ? `${F2(pinkw)} kW` : `${F2(pins)} HP`;
  const comTxt = seriePot === 'iec' ? `${F2(potComKw)} kW` : `${F2(potComHp)} HP`;
  const maxSerie =
    seriePot === 'iec'
      ? EP_POT_COM_KW_IEC[EP_POT_COM_KW_IEC.length - 1]
      : EP_POT_COM_HP[EP_POT_COM_HP.length - 1];
  if (potFueraCatalogo)
    er(
      `Potencia de diseño (${reqTxt}) fuera de catálogo ${seriePot === 'iec' ? 'IEC' : 'NEMA'}: ni el motor mayor (${F2(maxSerie)} ${un}) la cubre con este reparto.`,
      ['Aumente el número de bombas en trabajo o revise caudal y altura de diseño.'],
      'nt',
    );
  if (pins > 0 && potComHp + 1e-9 < pins)
    er(
      `La potencia comercial ${ep.potSel || ep.potSelKw ? 'manual' : 'seleccionada'} (${comTxt}) no cubre la calculada (${reqTxt}).`,
      ['Suba la potencia comercial o revise eficiencias y factor de seguridad.'],
      seriePot === 'iec' ? 'potSelKw' : 'potSel',
    );
  if (curvaEstado === 'no-cumple')
    er(
      `El motor (${comTxt}) no cubre la máxima potencia absorbida de la curva del fabricante (${F2(potMaxCurvaHp ?? 0)} HP al eje). Aunque cubre el punto de diseño, en otro punto permitido del intervalo quedaría corto.`,
      [
        'Suba la placa del motor o elija una bomba cuya curva exija menos potencia al eje.',
        'Verifique el punto determinante de la ficha (caudal, altura, velocidad e impulsor).',
      ],
      'potMaxCurva',
    );
  // Solo con operación reducida DECLARADA (opMin < nt): sin declarar, el peor caso es
  // el punto de diseño y no genera aviso.
  if (opMin != null && opPeor && opPeor.pinsHp > potComHp + 1e-9 && pins <= potComHp + 1e-9)
    wa(
      `Con ${opPeor.n} bomba(s) en operación la potencia por motor sería ${F2(opPeor.pinsHp)} HP, por encima de la placa (${comTxt}).`,
      [
        'Es un supuesto de predimensionamiento (misma HMT y eficiencia constante): contrástelo con las curvas bomba–sistema del fabricante antes de operar así.',
        'Si la operación con menos bombas es un caso real, suba la placa o limite el variador.',
      ],
      'nt',
    );
  // Sin ficha de curva el resultado se rotula «Predimensionamiento» en pantalla y
  // memoria (flag predimensionamiento), sin generar una alerta: no es un fallo.
  if (ep.npshr != null && qd > 0 && npshd < ep.npshr + 0.5)
    er(
      `NPSH disponible (${F2(npshd, 1)} m) por debajo del NPSHr del fabricante (${F2(ep.npshr, 1)} m) + 0,5 m de margen.`,
      [
        'Compare en la curva de la bomba elegida para Qb; suba la absorción (menor pérdida de succión, mayor diámetro o nivel) o elija otra bomba.',
      ],
      'npshr',
    );
  if (qd > 0 && npshd < 3) {
    const fx = 3 - npshd;
    er(
      `NPSH disponible ${F2(npshd, 1)} m: alto riesgo de cavitación (falta ${F2(fx, 1)} m para llegar a 3 m).`,
      red
        ? [
            `Verifique una Pred mínima mayor (al menos ${PU(ep.pred + fx)}) o reduzca las pérdidas de succión del cuarto (diámetro mayor, menos accesorios).`,
            'Compare con el NPSH requerido de la bomba elegida (curva del fabricante) más 0,5 m.',
          ]
        : [
            `Suba el nivel mínimo de la cisterna o baje el eje de la bomba al menos ${F2(fx, 1)} m (succión positiva).`,
            `Reduzca Hf_suc (${F2(ep.hfcis)} m): diámetro de succión mayor, menos accesorios, válvula de pie de baja pérdida.`,
            'Compare con el NPSH requerido de la bomba elegida más 0,5 m.',
          ],
      red ? 'pred' : 'zcis',
    );
  }
  const matsQue = (p: number): string[] => {
    const ok: string[] = [];
    Object.keys(EP_MATS).forEach((k) => {
      if (k === mat.clave) return;
      const m2 = EP_MATS[k];
      const pa = [
        selectDn(m2, qd, ep.vsuc),
        selectDn(m2, qd, ep.vimp),
        selectDn(m2, qb, ep.vimp),
        selectDn(m2, qb, ep.vsuc),
      ]
        .map((d) => d.pa)
        .filter((x): x is number => x != null);
      if (pa.length && Math.min(...pa) >= p) ok.push(m2.corto);
    });
    return ok;
  };
  if (paMin != null && poffMca <= paMin && psv > paMin) {
    const m = matsQue(psv);
    er(
      `No hay margen para tarar la PSV: se requiere ≈ ${PU(psv)} y la tubería ${mat.corto} admite ${PU(paMin)}.`,
      [
        m.length
          ? `Cambie la tubería del cuarto a: ${m.join(', ')}.`
          : 'Use una tubería de clase superior (ninguna de la lista cubre esta presión).',
        `O baje la parada en ${PU(psv - paMin)} (banda o margen menores) si el diseño lo permite.`,
      ],
      'mat',
    );
  }
  if (paMin != null && poffMca > paMin) {
    const m = matsQue(psv);
    er(
      `La presión de parada (${PU(poffMca)}) supera la admisible de la tubería ${mat.corto} (${PU(paMin)}).`,
      [
        m.length
          ? `Cambie la tubería del cuarto a: ${m.join(', ')}.`
          : 'Ningún material de la lista cubre esta presión: use clase o material de mayor presión nominal.',
        'La PSV se tara por encima de la parada: la tubería debe admitir ambas.',
      ],
      'mat',
    );
  }
  if (dnSuc.fuera || dnImp.fuera || dnB.fuera || dnBs.fuera)
    er(
      `El caudal supera la tabla de diámetros del material (máx. DN ${mat.d[mat.d.length - 1][0]}) a la velocidad de diseño.`,
      [
        'Divida en dos colectores o aumente la velocidad de diseño dentro de lo admisible (succión ≤ 1,5 m/s; impulsión ≤ 2,5 m/s).',
        'O use un material con diámetros mayores en la lista.',
      ],
      dnSuc.fuera || dnBs.fuera ? 'vsuc' : 'vimp',
    );
  if (!red) {
    if (ep.cisHu < 0.3)
      wa(
        'Altura útil de la cisterna menor que 0,3 m: se calcula con 0,3 m.',
        ['Típico 1,5–3,0 m de altura útil entre NAM y NAV.'],
        'cis-hu',
      );
    if (ep.vincendio < 0)
      er(
        'La reserva contra incendio no puede ser negativa.',
        ['Escriba 0 si la cisterna no guarda reserva contra incendio.'],
        'vincendio',
        setP('vincendio', 0, 'Usar 0'),
      );
    if (cis && ep.cisQa != null && cis.repOk === false)
      wa(
        `La acometida (${F2(ep.cisQa)} L/s) no repone el consumo diario en ${F2(cis.hsum, 0)} h: requiere ${F2(cis.qrep)} L/s.`,
        [
          `Amplíe la acometida a ≥ ${F2(cis.qrep)} L/s (medidor y diámetro).`,
          'O aumente las horas de suministro, o los días de autonomía para cubrir el déficit.',
        ],
        'cis-qa',
      );
  }

  return { alertas: A, incompleto: FAL.length ? FAL : null };
}
