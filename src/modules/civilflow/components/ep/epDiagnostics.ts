import { apLim } from './epAparatos.ts';
import { EP_MATS, type MatEpc } from './epCatalog.ts';
import type { EpcCis } from './epCistern.ts';
import type { EpcAlerta, EpcIn } from './epEngine.ts';
import { selectDn, type EpcDn } from './epPipeSizing.ts';

interface EpcDiagnosticValues {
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
  const oblig: Array<[number, string, boolean, string]> = [
    [ep.qac, 'Caudal de diseño Qac', true, 'qac'],
    [ep.hfac, 'Pérdidas red AC Hf_ac', true, 'hfac'],
    [ep.pmin, 'Presión mínima Pmin', true, 'pmin'],
    [ep.pmax, 'Presión máxima Pmáx', true, 'pmax'],
    [ep.zbomba, 'Cota de la descarga z_bomba', false, 'zbomba'],
    [ep.ztop, 'Cota del punto crítico z_top', false, 'ztop'],
  ];
  for (const [v, l, pos, id] of oblig) {
    if (vac(v) || (pos && !(v > 0))) {
      FAL.push(l + (vac(v) ? '' : ' (mayor que 0)'));
      FALid.push(id);
    }
  }
  if (!vac(ep.ztop) && !vac(ep.zbomba) && ep.ztop <= ep.zbomba) {
    FAL.push('z_top debe estar por encima de z_bomba');
    FALid.push('ztop');
  }
  if (red) {
    if (!(ep.pred > 0)) {
      FAL.push('Presión en la succión Pred (mayor que 0)');
      FALid.push('pred');
    }
  } else {
    if (vac(ep.zcis)) {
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
      'Faltan datos para calcular: ' + FAL.join(' · ') + '.',
      [
        'Complete los datos indicados, o impórtelos del Perfil de presiones con «Importar datos del Perfil de presiones».',
      ],
      FALid[0],
    );
  if (!(Math.round(ep.nt) >= 1))
    er(
      'Bombas en trabajo debe ser ≥ 1 (se calcula con 1).',
      ['Típico: 2 bombas en trabajo para caudales medianos; 1 en edificaciones pequeñas.'],
      'nt',
      setP('nt', 1, 'Usar 1'),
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
        'Use el máximo que admite el motor según el fabricante; típico 10–20 arranques/h con variador.',
      ],
      'ciclos',
      setP('ciclos', 20, 'Usar 20'),
    );
  if (!(ep.etab > 0 && ep.etab <= 1 && ep.etam > 0 && ep.etam <= 1))
    er(
      'Las eficiencias de bomba y motor deben estar entre 0 y 1.',
      [
        'Típico: bomba η_b 0,60–0,80 · motor + variador η_m 0,85–0,92. Tome el valor de la curva del fabricante.',
      ],
      !(ep.etab > 0 && ep.etab <= 1) ? 'etab' : 'etam',
    );
  if (ep.fs < 1)
    wa(
      'Factor de seguridad de potencia menor que 1.',
      ['Típico 1,15–1,30 para cubrir desgaste y desviaciones del punto de operación.'],
      'fs',
      setP('fs', 1.25, 'Usar 1,25'),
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
  // Parada sobre la máxima admisible: el equipo está bien; la red necesita bajar presión.
  if (ep.poffmax != null && poffMca > ep.poffmax + 1e-6) {
    const dl = poffMca - ep.poffmax;
    const zl = ep.zbomba + poffMca - ep.pmax;
    const pFit = ep.poffmax - (hg + ep.hfac) - Math.max(ep.margen, 0) - ep.dif;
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
      `Para cumplir la P máx. del sistema (${PU(ep.pmax)}) en los pisos bajos: la parada (${PU(poffMca)}) supera en ${PU(dl)} la máxima admisible del Perfil (${PU(ep.poffmax)}).`,
      h,
    );
  } else if (ep.poffmax == null && ep.pmax > 0) {
    const zl = ep.zbomba + poffMca - ep.pmax;
    if (zl > ep.zbomba + 0.05)
      inf(
        `Los aparatos por debajo de la cota ${F2(zl, 1)} m quedarían con más de ${PU(ep.pmax)} estáticos con el equipo en parada.`,
        [
          `Si hay aparatos por debajo de esa cota: VRP en sus derivaciones, calibradas para no superar ${PU(ep.pmax)}.`,
          'Importe el Perfil de presiones para verificarlo con la red real.',
        ],
      );
  }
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
