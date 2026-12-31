/** Paridad del motor EPC contra la PRUEBA DE ACEPTACIÓN de la HU de integración
 *  (docx del 10/11/2026): el EPC integrado debe dar EXACTAMENTE estos valores (verificados
 *  a mano contra el HTML de referencia). Caso red + variante cisterna. */
import { describe, expect, it } from 'vitest';
import { calcularEpc, EP_MATS, type EpcIn } from '../epEngine.ts';
import { EP_POT_MAX, kwAHp, sugerirPotencia } from '../epCatalog.ts';
import { svgSetpoint } from '../epSvgSetpoint.ts';
import { svgMontaje } from '../epSvgMontaje.ts';
import { apMatch } from '../epAparatos.ts';
import { evaluarPmax } from '../epDiagnostics.ts';
import { epEngineIn, calcEpc } from '../epAdapter.ts';
import { EP_DEFAULTS, type EPData } from '../EPShared.tsx';

const base: EpcIn = {
  modo: 'red',
  qac: 12.8,
  hfac: 11.9,
  pred: 10,
  pmin: 7.13,
  apcrit: 'Ducha',
  apsel: apMatch('Ducha'),
  pmax: 50,
  zbomba: -2.5,
  ztop: 31.7,
  poffmax: 63.6,
  altitud: 0,
  temp: 20,
  margen: 2,
  dif: 5,
  qminp: 10,
  ciclos: 20,
  etab: 0.72,
  etam: 0.9,
  fs: 1.25,
  vsuc: 1.2,
  vimp: 2,
  nt: 2,
  nr: 1,
  mat: 'pvc40',
  hfauto: true,
  hfotros: 0,
  zcis: 0,
  hfcis: 0,
  diasauto: 1,
  vincendio: 0,
  usos: [],
  cisHu: 2,
  cisHs: 0.1,
  cisBl: 0.3,
  cisQa: null,
  cisHsum: 24,
  cisDc: false,
  potSel: 0,
};

describe('motor EPC — prueba de aceptación de la HU (caso red)', () => {
  const R = calcularEpc(base);
  const cer = (x: number, esperado: number): void =>
    expect(x).toBeCloseTo(esperado, Math.max(0, 2 - Math.floor(Math.log10(Math.abs(esperado)))));

  it('P mínima en la descarga = 53,23 m.c.a.', () => cer(R.pdesc, 53.23));
  it('Arranque 56,0. P objetivo 58,5. parada 61,0', () => {
    expect(R.ponMca).toBe(56);
    expect(R.pset).toBe(58.5);
    expect(R.poffMca).toBe(61);
  });
  it('Hf_otros calculado = 1,43 m.c.a.', () => expect(R.hfotros).toBeCloseTo(1.43, 2));
  it('HMT de selección 49,93. altura a caudal cero 51,0', () => {
    expect(R.hmt).toBeCloseTo(49.93, 1);
    expect(R.hcero).toBeCloseTo(51, 0);
  });
  it('NPSH disponible 19,82 m (0 msnm, 20 °C)', () => expect(R.npshd).toBeCloseTo(19.82, 1));
  it('Qb 6,40. P al freno 6,49 HP. Potencia sugerida 8,11 HP. motor 10 HP (7,5 kW)', () => {
    expect(R.qb).toBeCloseTo(6.4, 2);
    // Como V24: P al freno = P_hid ÷ (η_b × η_m) y la sugerida = freno × FS.
    expect(R.pins).toBeCloseTo(8.11, 1);
    expect(R.pbhp).toBeCloseTo(8.11 / 1.25, 1);
    // La entrada eléctrica coincide con la potencia absorbida (ya incluye η_m).
    expect(R.peleKw).toBeCloseTo(R.pb / 1000, 6);
    expect(R.potComHp).toBe(10);
    expect(R.potComKw).toBeCloseTo(7.5, 6);
  });
  it('Tanque 449 L. precarga N₂ 50,4 m.c.a.', () => {
    expect(R.vtk).toBeCloseTo(449, 0);
    expect(R.pn2Mca).toBeCloseTo(50.4, 1);
  });
  it('Colectores succión / impulsión DN 150 / DN 100', () => {
    expect(R.dnSuc.dn).toBe(150);
    expect(R.dnImp.dn).toBe(100);
  });
  it('Tarado PSV 67,1 m.c.a.', () => expect(R.psv).toBeCloseTo(67.1, 1));
  it('Sin alertas', () => expect(R.alertas).toEqual([]));
  it('Sin datos incompletos', () => expect(R.incompleto).toBeNull());
});

describe('motor EPC — variante cisterna de la HU', () => {
  const R = calcularEpc({
    ...base,
    modo: 'cis',
    zcis: -4,
    hfcis: 0.5,
    diasauto: 1,
    vincendio: 36000,
    usos: [{ k: 0, c: 192, d: 150 }], // 192 hab × 150 L/d
    cisDc: true, // dos compartimentos
  });

  it('HMT 61,85 m', () => expect(R.hmt).toBeCloseTo(61.85, 1));
  it('NPSH 7,90 m', () => expect(R.npshd).toBeCloseTo(7.9, 1));
  it('Motor 12,5 HP', () => expect(R.potComHp).toBe(12.5));
  it('Cisterna 2 × 3,80 × 1,90 m. H 5,25 m. 75,7 m³ construidos', () => {
    expect(R.cis?.nC).toBe(2);
    expect(R.cis?.lC).toBeCloseTo(3.8, 2);
    expect(R.cis?.bC).toBeCloseTo(1.9, 2);
    expect(R.cis?.hTot).toBeCloseTo(5.25, 2);
    expect(R.cis?.vgeo).toBeCloseTo(75.7, 0);
  });
  it('Sin alertas', () => expect(R.alertas).toEqual([]));
});

/* Caracterización de la cisterna (D-01): fija el resultado ANTES de extraer el bloque a
 * epCistern.ts. Si un valor cambia tras la extracción, la extracción dejó de ser un movimiento. */
describe('cisterna — caracterización para la extracción (D-01)', () => {
  const cisBase: EpcIn = {
    ...base,
    modo: 'cis',
    zcis: -4,
    hfcis: 0.5,
    diasauto: 1,
    vincendio: 36000,
    usos: [{ k: 0, c: 192, d: 150 }], // 192 hab × 150 L/d = 28.800 L/d
  };

  it('modo red: la cisterna no se calcula, pero el consumo diario se ecoa', () => {
    const R = calcularEpc({
      ...base,
      usos: [{ k: 0, c: 10, d: 100 }],
      vincendio: 5000,
      diasauto: 2,
    });
    expect(R.cis).toBeNull();
    expect(R.cdia).toBe(1000);
    expect(R.vcisCons).toBe(2000);
    expect(R.vcisTot).toBe(7000);
  });

  it('un compartimento: nC 1 y geometría 2,70 × 5,35 m (hu 2 m, 28.800 L/d)', () => {
    const R = calcularEpc({ ...cisBase, cisDc: false });
    expect(R.cis?.nC).toBe(1);
    expect(R.cis?.hu).toBe(2);
    expect(R.cis?.An).toBeCloseTo(14.4, 2);
    expect(R.cis?.bC).toBeCloseTo(2.7, 2);
    expect(R.cis?.lC).toBeCloseTo(5.35, 2);
    expect(R.cis?.A).toBeCloseTo(14.445, 2);
    expect(R.cis?.vmuerto).toBeCloseTo(6.53, 1);
    expect(R.cis?.vgeo).toBeCloseTo(75.75, 1);
    expect(R.cis?.zToma).toBeCloseTo(-4.352, 2);
    expect(R.cis?.zFondo).toBeCloseTo(-6.944, 2);
    expect(R.cis?.zNAV).toBe(-2);
    expect(R.cis?.zLosa).toBeCloseTo(-1.7, 6);
  });

  it('dos compartimentos: An es el área total normalizada; A suma los dos', () => {
    const R = calcularEpc({ ...cisBase, cisDc: true });
    expect(R.cis?.nC).toBe(2);
    expect(R.cis?.An).toBeCloseTo(14.4, 2);
    expect(R.cis?.A).toBeCloseTo(2 * (R.cis?.bC ?? 0) * (R.cis?.lC ?? 0), 2);
    expect(R.cdia).toBe(28800);
    expect(R.vcisCons).toBe(28800);
    expect(R.vcisTot).toBe(64800);
  });

  it('reposición ausente (cisQa null): repOk y tLlen null, sin alerta de acometida', () => {
    const R = calcularEpc({ ...cisBase, cisQa: null });
    expect(R.cis?.repOk).toBeNull();
    expect(R.cis?.tLlen).toBeNull();
    expect(R.cis?.qrep).toBeCloseTo(0.3333, 4);
    expect(R.alertas.some((a) => a.msg.includes('no repone'))).toBe(false);
  });

  it('reposición insuficiente: repOk false, tLlen 26,67 h y alerta wa', () => {
    const R = calcularEpc({ ...cisBase, cisQa: 0.3 });
    expect(R.cis?.repOk).toBe(false);
    expect(R.cis?.tLlen).toBeCloseTo(26.6667, 3);
    expect(R.alertas.some((a) => a.tipo === 'wa' && a.msg.includes('no repone'))).toBe(true);
  });

  it('reposición suficiente: repOk true, tLlen 20 h, sin alerta', () => {
    const R = calcularEpc({ ...cisBase, cisQa: 0.4 });
    expect(R.cis?.repOk).toBe(true);
    expect(R.cis?.tLlen).toBeCloseTo(20, 6);
    expect(R.alertas.some((a) => a.msg.includes('no repone'))).toBe(false);
  });

  it('acometida 0: repOk false pero tLlen null (no divide por cero)', () => {
    const R = calcularEpc({ ...cisBase, cisQa: 0 });
    expect(R.cis?.repOk).toBe(false);
    expect(R.cis?.tLlen).toBeNull();
  });

  it('redondeo c05: el lado exacto en 1,90 m se queda; apenas por encima sube a 1,95 m', () => {
    // hu 2 m, un compartimento → Ac = vcisCons/2000 y bC = c05(√(Ac/2)).
    const exacto = calcularEpc({
      ...cisBase,
      cisDc: false,
      vincendio: 0,
      usos: [{ k: 0, c: 14440, d: 1 }], // Ac = 7,22 → bC exacto 1,90
    });
    expect(exacto.cis?.bC).toBeCloseTo(1.9, 6);
    expect(exacto.cis?.lC).toBeCloseTo(3.8, 6);
    const arriba = calcularEpc({
      ...cisBase,
      cisDc: false,
      vincendio: 0,
      usos: [{ k: 0, c: 14440.00152, d: 1 }], // √(Ac/2) = 1,9000001 → siguiente paso 0,05
    });
    expect(arriba.cis?.bC).toBeCloseTo(1.95, 6);
    expect(arriba.cis?.lC).toBeCloseTo(3.75, 6);
  });
});

describe('regresiones de la auditoría (hallazgos cerrados V9→actual)', () => {
  it('β Boyle CON precarga: Vt entrega el volumen pedido (28,8 L útiles por ciclo)', () => {
    const R = calcularEpc(base);
    // Boyle con presiones absolutas: agua entregada = Vt·β = Vu → exacto por construcción.
    expect(R.vu).toBeCloseTo(28.8, 1);
    expect(R.vtk).toBeCloseTo(R.vu / R.alfa, 0);
  });
  it('z_top ≤ z_bomba → dato faltante con la regla explícita', () => {
    const R = calcularEpc({ ...base, ztop: -3 });
    expect(R.incompleto?.some((x) => x.includes('z_top'))).toBe(true);
  });
  it('Banda 0 → el tanque no se calcula (alerta er)', () => {
    const R = calcularEpc({ ...base, dif: 0 });
    expect(R.alertas.some((a) => a.tipo === 'er' && a.msg.includes('banda'))).toBe(true);
  });
  it('Parada sobre la admisible de la tubería → alerta er con material sugerido', () => {
    // PVC40 DN150 admite 126,55 m.c.a.: con banda 75 la parada (131) la supera.
    const R = calcularEpc({ ...base, mat: 'pvc40', poffmax: 999, dif: 75 });
    expect(R.poffMca).toBeGreaterThan(R.paMin ?? 0);
    expect(R.alertas.some((a) => a.msg.includes('supera la admisible'))).toBe(true);
  });
  it('poffmax superada por la parada → recomendación ℹ para la RED (VRP), no error del equipo', () => {
    const R = calcularEpc({ ...base, poffmax: 50 });
    expect(R.alertas.some((a) => a.tipo === 'in' && a.msg.includes('P máx. del sistema'))).toBe(
      true,
    );
  });
  it('Material del cuarto con pa null (cobre) NO dispara la alerta de admisible', () => {
    const R = calcularEpc({ ...base, mat: 'cuL' });
    expect(R.paMin).toBeNull();
    expect(R.alertas.some((a) => a.msg.includes('admisible'))).toBe(false);
  });
  it('nt < 1 se calcula con 1 y alerta er; nr = 0 alerta wa con fix', () => {
    const R = calcularEpc({ ...base, nt: 0, nr: 0 });
    expect(R.alertas.some((a) => a.msg.includes('Bombas en trabajo'))).toBe(true);
    const wa = R.alertas.find((a) => a.msg.includes('bomba de reserva'));
    expect(wa?.fix?.t).toBe('Poner 1 de reserva');
  });
  it('El aparato crítico matchea por regex: «Ducha confort» → Ducha (HU: nombre del Perfil)', () => {
    expect(apMatch('Ducha confort')).toBe(9);
    expect(apMatch('ducha con mezcladora termostática')).toBe(10);
    expect(apMatch('inodoro')).toBe(15);
    expect(apMatch('Xylofagia')).toBe(-1);
  });
  it('MATS: los 6 materiales cargan y el acero admite 200 m.c.a. en todos los DN', () => {
    expect(Object.keys(EP_MATS)).toHaveLength(6);
    expect(EP_MATS.ac40.d.every((x) => x[2] === 200)).toBe(true);
  });
});

/* Plan EPC (fases C/D/E/G): regresiones de la matriz I2 — casos 05,06,08,10,11,12. */
describe('plan EPC — regresiones I2', () => {
  it('06. DN manual de succión cambia velocidad, pérdidas y vuelve con Auto', () => {
    const auto = calcularEpc(base);
    const man = calcularEpc({ ...base, dnSucSel: 80 });
    expect(man.dnSuc.dn).toBe(80);
    expect(man.dnSuc.manual).toBe(true);
    expect(man.dnSuc.vreal).toBeGreaterThan(auto.dnSuc.vreal);
    expect(man.hfotros).not.toBeCloseTo(auto.hfotros, 2);
    expect(man.alertas.some((a) => a.msg.includes('Velocidad real en succión colector'))).toBe(
      true,
    );
    const deVuelta = calcularEpc({ ...base, dnSucSel: 0 });
    expect(deVuelta.dnSuc.dn).toBe(auto.dnSuc.dn);
    expect(deVuelta.hfotros).toBeCloseTo(auto.hfotros, 6);
  });
  it('06b. DN manual inexistente en el catálogo: usa auto y avisa er', () => {
    const R = calcularEpc({ ...base, dnSucSel: 999 });
    expect(R.dnSuc.invalido).toBe(true);
    expect(R.dnSuc.dn).toBe(calcularEpc(base).dnSuc.dn);
    expect(
      R.alertas.some((a) => a.tipo === 'er' && a.msg.includes('no existe en el catálogo')),
    ).toBe(true);
  });
  it('05. cambiar η_motor cambia P al freno, sugerida y eléctrica como V24 (HMT y P hidráulica no)', () => {
    const a = calcularEpc(base);
    const b = calcularEpc({ ...base, etam: 0.8 });
    expect(b.phid).toBeCloseTo(a.phid, 6);
    expect(b.hmt).toBeCloseTo(a.hmt, 6);
    expect(b.pb).toBeCloseTo((a.pb * 0.9) / 0.8, 4);
    expect(b.pins).toBeCloseTo((a.pins * 0.9) / 0.8, 4);
    expect(b.peleKw).toBeCloseTo(b.pb / 1000, 6);
  });
  it('10. parada vs máxima: el aviso muestra parada frente a máximo (nunca HMT)', () => {
    const R = calcularEpc({ ...base, poffmax: 50 });
    const al = R.alertas.find((a) => a.msg.includes('máxima admisible del Perfil'));
    expect(al).toBeDefined();
    expect(al!.msg).toContain('parada (61 m.c.a.)');
    expect(al!.msg).toContain('(50 m.c.a.)');
  });
  it('11. eficiencia 0 → potencias en 0 sin infinito; banda 0 → tanque 0 sin Infinity', () => {
    const R = calcularEpc({ ...base, etab: 0 });
    expect(R.pb).toBe(0);
    expect(Number.isFinite(R.peleKw)).toBe(true);
    const T = calcularEpc({ ...base, dif: 0 });
    expect(T.vtk).toBe(0);
    expect(Number.isFinite(T.vtk)).toBe(true);
  });
  it('12. precarga % y tanque comercial elegido mandan en el volumen adoptado', () => {
    const R = calcularEpc({ ...base, pn2Pct: 80, tanqueSel: 600 });
    expect(R.pn2Mca).toBeCloseTo(56 * 0.8, 4);
    expect(R.vtkAdoptado).toBe(600);
    expect(R.vuDisp).toBeCloseTo(R.alfa * 600, 4);
  });
  it('08. pérdidas manuales: hfsuc alimenta el NPSH sin tocar el total manual', () => {
    const R = calcularEpc({ ...base, hfauto: false, hfotros: 3, hfSucMan: 0.7 });
    expect(R.hfotros).toBe(3);
    expect(R.hfsc).toBe(0.7);
    const sinDato = calcularEpc({ ...base, hfauto: false, hfotros: 3, hfSucMan: null });
    expect(sinDato.hfsc).toBeCloseTo(calcularEpc(base).HC.suc, 6);
  });
  it('NPSHr del fabricante por debajo → er de cavitación en red y en cisterna', () => {
    const red = calcularEpc({ ...base, npshr: 25 });
    expect(red.alertas.some((a) => a.msg.includes('NPSHr del fabricante'))).toBe(true);
    const cis = calcularEpc({ ...base, modo: 'cis', zcis: -4, hfcis: 0.5, npshr: 9 });
    expect(cis.alertas.some((a) => a.msg.includes('NPSHr del fabricante'))).toBe(true);
  });
  it('potencia manual corta se conserva y se avisa (no se pisa en silencio)', () => {
    const R = calcularEpc({ ...base, potSel: 3 });
    expect(R.potComHp).toBe(3);
    expect(R.alertas.some((a) => a.msg.includes('no cubre la calculada'))).toBe(true);
  });
  it('04. reserva no cambia Qb; más bombas en trabajo sí', () => {
    const a = calcularEpc(base);
    expect(calcularEpc({ ...base, nr: 3 }).qb).toBeCloseTo(a.qb, 6);
    expect(calcularEpc({ ...base, nt: 4 }).qb).toBeCloseTo(12.8 / 4, 6);
  });
});

/* Plan EPC (fases 0 y 1): fuente única de verificación y selección manual conservada. */
describe('plan EPC — fase 0/1', () => {
  it('pmax: una sola evaluación con el límite del Perfil, del sistema o sin dato', () => {
    const e = evaluarPmax(61, 50, 51);
    expect(e).toMatchObject({ limite: 50, fuente: 'perfil', exceso: true });
    expect(e.excesoMca).toBeCloseTo(11, 6);
    expect(evaluarPmax(50, 50, 51).exceso).toBe(false); // justo en el límite: no hay exceso
    expect(evaluarPmax(61, null, 60)).toMatchObject({
      limite: 60,
      fuente: 'sistema',
      exceso: true,
    });
    expect(evaluarPmax(61, null, 0)).toMatchObject({
      limite: null,
      fuente: 'sin-dato',
      exceso: false,
    });
  });
  it('la parada usa el mismo límite en el resultado y en la alerta', () => {
    const R = calcularEpc({ ...base, poffmax: null, pmax: 50 });
    expect(R.pmaxEval).toMatchObject({ fuente: 'sistema', limite: 50, exceso: true });
    expect(R.alertas.some((a) => a.msg.includes('máxima admisible del sistema'))).toBe(true);
  });
  it('potencia manual igual a la sugerida sigue siendo manual', () => {
    const auto = calcularEpc(base);
    const man = calcularEpc({ ...base, potSel: auto.potComHp });
    expect(man.potComHp).toBe(auto.potComHp);
    expect(man.potOrigen).toBe('manual');
    expect(auto.potOrigen).toBe('auto');
  });
  it('NPSH: distingue sin dato, cumple y no cumple', () => {
    expect(calcularEpc(base).npshEstado).toBe('sin-dato');
    expect(calcularEpc({ ...base, npshr: 5 }).npshEstado).toBe('cumple');
    expect(calcularEpc({ ...base, npshr: 25 }).npshEstado).toBe('no-cumple');
  });
  it('cota 0 m es dato válido (no «faltante»)', () => {
    const R = calcularEpc({ ...base, zbomba: 0 });
    expect(R.incompleto ?? []).not.toContain('Cota de la descarga z_bomba');
  });
  it('índice 0 del aparato crítico se conserva; vacío deduce; texto inválido → -1', () => {
    expect(epEngineIn({ apsel: '0', apcrit: 'Lavamanos' } as unknown as EPData).apsel).toBe(0);
    expect(epEngineIn({ apsel: '', apcrit: 'Ducha' } as unknown as EPData).apsel).toBe(
      apMatch('Ducha'),
    );
    expect(epEngineIn({ apsel: 'texto' } as unknown as EPData).apsel).toBe(-1);
  });
  it('aparato con índice 0: se aplican SUS límites (no se confunde con «otro»)', () => {
    const R = calcularEpc({ ...base, apsel: 0, pmin: 0.5 });
    expect(R.apIdx).toBe(0);
    expect(R.alertas.some((a) => a.msg.includes('por debajo del confort'))).toBe(true);
  });
  it('aparato personalizado (índice -1): conserva nombre y presión, sin alerta de confort', () => {
    const R = calcularEpc({ ...base, apsel: -1, apcrit: 'Equipo especial', pmin: 3 });
    expect(R.apcrit).toBe('Equipo especial');
    expect(R.pmin).toBe(3);
    expect(R.alertas.some((a) => a.msg.includes('confort'))).toBe(false);
  });
  it('presión máxima excedida: pantalla y memoria leen la MISMA evaluación', () => {
    const c = calcEpc({
      qac: '12,8',
      hfac: '11,9',
      pred: '10',
      pmin: '7,13',
      pmax: '51',
      zbomba: '-2,5',
      ztop: '31,7',
      poffmax: '50',
      dif: '5',
    } as unknown as EPData);
    expect(c.alertaPmax).toBe(true);
    expect(c.pmaxEval).toMatchObject({ exceso: true, limite: 50, fuente: 'perfil' });
  });
});

/* Plan EPC (fases P1-P7): potencia por serie, curva del fabricante y paralelo. */
describe('plan EPC — potencia (P1-P7)', () => {
  it('P7/I1: caso de referencia reproducible (P al freno 6,49 HP, sugerida 8,11 HP, motor 10 HP / 7,50 kW)', () => {
    expect(R_pins()).toBeCloseTo(8.11, 1);
    function R_pins(): number {
      return calcularEpc(base).pins;
    }
    const r = calcularEpc(base);
    expect(r.potReqHp).toBe(r.pins);
    expect(r.potSugHp).toBe(10);
    expect(r.potComKw).toBeCloseTo(7.5, 6);
    expect(r.seriePot).toBe('nema');
    expect(r.fsAplicado).toBe(true);
  });
  it('P3: serie IEC elige por kW (8,11 HP = 6,05 kW → 7,5 kW)', () => {
    const r = calcularEpc({ ...base, seriePot: 'iec' });
    expect(r.seriePot).toBe('iec');
    expect(r.potSugKw).toBe(7.5);
    expect(r.potComKw).toBe(7.5);
    expect(r.potComHp).toBeCloseTo(7.5 / 0.7457, 6);
    expect(r.potMargenPct).toBeCloseTo(((7.5 - r.potReqKw) / r.potReqKw) * 100, 6);
    expect(EP_POT_MAX.iec.kw).toBe(315);
    expect(sugerirPotencia(0, 300, 'iec')).toEqual({
      hp: kwAHp(315),
      kw: 315,
      fuera: false,
    });
  });
  it('P3: IEC justo por debajo/en el límite/por encima de un escalón', () => {
    // Requisito en kW: pins 8,11 HP × 0,7457 ≈ 6,05 kW → 7,5.
    const r = calcularEpc({ ...base, seriePot: 'iec' });
    expect(r.potReqKw).toBeCloseTo(6.05, 1);
    // Con FS 1,5 el requisito sube pero sigue en 7,5 kW.
    expect(calcularEpc({ ...base, seriePot: 'iec', fs: 1.5 }).potSugKw).toBe(7.5);
    // Fuera de catálogo IEC: requisito enorme.
    const big = calcularEpc({ ...base, seriePot: 'iec', qac: 500, fs: 2 });
    expect(big.potFueraCatalogo).toBe(true);
    expect(big.alertas.some((a) => a.tipo === 'er' && a.msg.includes('fuera de catálogo'))).toBe(
      true,
    );
  });
  it('P3: manual IEC en kW se conserva aunque quede corto', () => {
    const r = calcularEpc({ ...base, seriePot: 'iec', potSelKw: 3 });
    expect(r.potOrigen).toBe('manual');
    expect(r.potComKw).toBe(3);
    expect(r.potComHp).toBeCloseTo(3 / 0.7457, 6);
    expect(r.alertas.some((a) => a.tipo === 'er' && a.msg.includes('no cubre la calculada'))).toBe(
      true,
    );
  });
  it('P4: margen ya incluido no duplica el factor', () => {
    const r = calcularEpc({ ...base, fsIncluido: true });
    expect(r.fsAplicado).toBe(false);
    expect(r.pins).toBeCloseTo(r.pbhp, 6);
    expect(r.potSugHp).toBe(7.5);
  });
  it('5,55 kW caben en 7,5 HP pero superan el escalón IEC de 5,5 kW', () => {
    expect(sugerirPotencia(5.55 / 0.7457, 5.55, 'nema').hp).toBe(7.5);
    expect(sugerirPotencia(5.55 / 0.7457, 5.55, 'iec').kw).toBe(7.5);
    expect(calcularEpc({ ...base, potSel: 7.5 }).potComKw).toBeCloseTo(5.5, 6);
  });
  it('P5: motor que cubre el diseño pero no la curva se detecta', () => {
    const ok = calcularEpc({ ...base, modBomba: 'X-100', potMaxCurvaHp: 6 });
    expect(ok.curvaEstado).toBe('cumple');
    expect(ok.predimensionamiento).toBe(false);
    expect(calcularEpc({ ...base, potMaxCurvaHp: 6, opMin: 1 }).predimensionamiento).toBe(false);
    expect(ok.curvaCaso).toContain('X-100');
    const corto = calcularEpc({ ...base, modBomba: 'X-100', potMaxCurvaHp: 12 });
    expect(corto.curvaEstado).toBe('no-cumple');
    expect(
      corto.alertas.some((a) => a.tipo === 'er' && a.msg.includes('máxima potencia absorbida')),
    ).toBe(true);
    expect(calcularEpc(base).predimensionamiento).toBe(true);
  });
  it('P6: sin operación reducida no hay aviso; con opMin=1 sí y se rotula predimensionamiento', () => {
    expect(calcularEpc(base).opPeor?.n).toBe(2);
    expect(calcularEpc(base).alertas.some((a) => a.msg.includes('en operación la potencia'))).toBe(
      false,
    );
    const r = calcularEpc({ ...base, opMin: 1 });
    expect(r.opMin).toBe(1);
    expect(r.opPeor?.n).toBe(1);
    expect(r.opPeor?.pinsHp).toBeCloseTo(16.22, 1);
    expect(
      r.alertas.some((a) => a.tipo === 'wa' && a.msg.includes('en operación la potencia')),
    ).toBe(true);
    expect(r.opPuntos).toHaveLength(2);
  });
  it('P2: totales por servicio e instalado y demanda eléctrica', () => {
    const r = calcularEpc(base);
    expect(r.potSvcHpTot).toBeCloseTo(r.pins * 2, 6);
    expect(r.potInstHpTot).toBeCloseTo(r.potComHp * 3, 6);
    expect(r.peleKwSvcTot).toBeCloseTo(r.peleKw * 2, 6);
    expect(r.peleKwInstTot).toBeCloseTo(r.peleKw * 3, 6);
  });
  it('P1: cambiar solo η_motor cambia P al freno, sugerida y eléctrica como el HTML V24', () => {
    const a = calcularEpc(base);
    const b = calcularEpc({ ...base, etam: 0.8 });
    expect(b.phid).toBeCloseTo(a.phid, 6);
    expect(b.pins).not.toBe(a.pins);
    expect(b.pins).toBeCloseTo((a.pins * 0.9) / 0.8, 4);
    expect(b.peleKw).toBeGreaterThan(a.peleKw);
  });
});

/* Plan EPC (matriz I2 restante + G montaje). */
describe('plan EPC — matriz I2 restante', () => {
  it('02/03. coma decimal y punto dan el mismo valor físico', () => {
    const a = epEngineIn({ qac: '12,8' } as unknown as EPData);
    const b = epEngineIn({ qac: '12.8' } as unknown as EPData);
    expect(a.qac).toBeCloseTo(12.8, 6);
    expect(b.qac).toBe(a.qac);
  });
  it('adaptador como V() del HTML: vacío/0 no se sustituye por default (los defaults van en EP_DEFAULTS)', () => {
    const vacio = epEngineIn({} as unknown as EPData);
    expect(vacio.qminp).toBe(0);
    expect(vacio.ciclos).toBe(0);
    expect(vacio.etab).toBe(0);
    expect(vacio.etam).toBe(0);
    expect(vacio.fs).toBe(0);
    expect(vacio.vsuc).toBe(0);
    expect(vacio.vimp).toBe(0);
    const d = epEngineIn(EP_DEFAULTS);
    expect(d.qminp).toBe(10);
    expect(d.ciclos).toBe(20);
    expect(d.etab).toBeCloseTo(0.72, 6);
    expect(d.vsuc).toBeCloseTo(1.2, 6);
    expect(d.vimp).toBeCloseTo(2, 6);
  });
  it('07. material sin equivalencia comercial: manual inválido cae a auto sin ocultarlo', () => {
    const R = calcularEpc({ ...base, mat: 'pvc40', dnSucSel: 315 });
    expect(R.dnSuc.invalido).toBe(true);
    expect(R.dnSuc.manual).toBeFalsy();
    expect(
      R.alertas.some((a) => a.tipo === 'er' && a.msg.includes('no existe en el catálogo')),
    ).toBe(true);
  });
  it('09. subir altitud o temperatura baja el NPSH disponible', () => {
    const a = calcularEpc(base);
    const alt = calcularEpc({ ...base, altitud: 2000 });
    const temp = calcularEpc({ ...base, temp: 40 });
    expect(alt.npshd).toBeLessThan(a.npshd);
    expect(temp.npshd).toBeLessThan(a.npshd);
  });
  it('13. cambiar red → cisterna conserva caudales y presiones (mismo EpcIn)', () => {
    const red = calcularEpc(base);
    const cis = calcularEpc({
      ...base,
      modo: 'cis',
      zcis: -4,
      hfcis: 0.5,
      usos: [{ k: 0, c: 192, d: 150 }],
    });
    expect(cis.qd).toBe(red.qd);
    expect(cis.pdesc).toBe(red.pdesc);
    expect(cis.cis).not.toBeNull();
  });
  it('G. montaje dibuja exactamente nt+nr bombas y diferencia la reserva', () => {
    const r = calcEpc({ qac: '12,8', nt: '2', nr: '1' } as unknown as EPData);
    const svg = svgMontaje(r);
    expect(svg).toContain('BOMBA 1');
    expect(svg).toContain('BOMBA 2');
    expect(svg).toContain('RESERVA 3');
    expect(svg).toContain('2 en trabajo + 1 en reserva');
    const una = calcEpc({ qac: '5', nt: '1', nr: '0' } as unknown as EPData);
    expect(svgMontaje(una)).not.toContain('BOMBA 2');
  });
});

/* Plan EPC (fase G): esquemas coherentes con el cálculo. */
describe('plan EPC — esquemas', () => {
  it('setpoint: poffmax por debajo del mínimo sigue dentro del dibujo (dominio completo)', () => {
    const R = calcularEpc({ ...base, poffmax: 20 });
    const svg = svgSetpoint(R, 'mca');
    // La marca de 20 no debe quedar recortada: su etiqueta existe y el rect de dominio la precede.
    expect(svg).toContain('máx sin VRP 20');
    const firstTextX = Number(/<text x="([\d.]+)"/.exec(svg)?.[1] ?? -1);
    expect(firstTextX).toBeGreaterThanOrEqual(0);
  });
  it('setpoint: datos ausentes (NaN) se dibujan como 0, sin NaN ni etiquetas fuera', () => {
    const R = calcularEpc({ ...base, zbomba: NaN, ztop: NaN, poffmax: null });
    const svg = svgSetpoint(R, 'mca');
    expect(svg).not.toContain('NaN');
    expect(svg).toContain('mín 0.0');
    expect(svg).toContain('arranque 0.0');
    expect(svg).toContain('parada 0.0');
    expect(svg).toContain('P objetivo 0.0');
  });
  it('geometría ausente (NaN): potencias 0 y motor comercial 0,25 HP sin alertas NaN', () => {
    const R = calcularEpc({ ...base, zbomba: NaN, ztop: NaN });
    expect(R.pins).toBe(0);
    expect(R.pinkw).toBe(0);
    expect(R.potComHp).toBe(0.25);
    expect(R.potComKw).toBe(0.18);
    expect(R.potFueraCatalogo).toBe(false);
    expect(R.alertas.some((a) => a.msg.includes('NaN'))).toBe(false);
    expect(sugerirPotencia(NaN, NaN, 'nema')).toEqual({ hp: 0.25, kw: 0.18, fuera: false });
    expect(sugerirPotencia(NaN, NaN, 'iec')).toMatchObject({ kw: 0.18, fuera: false });
  });
});
