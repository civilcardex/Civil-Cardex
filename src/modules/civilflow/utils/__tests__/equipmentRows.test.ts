import { describe, it, expect, beforeEach } from 'vitest';
import { computeEpTables, epAlertas } from '../equipmentRows.ts';
import { AGUA_DENSIDAD, GRAVEDAD } from '../calcSanitaryCore.ts';
import { NEMA_HP } from '../../components/ep/calcs.ts';
import type { EPData } from '../../components/ep/EPShared';

/**
 * Las 12 tablas de memoria del Equipo de Presión (ep) SIEMPRE salen del motor único
 * (calcEpc — el de la pestaña): pantalla, resumen y memoria coinciden campo por campo.
 * Ej: con ztop 10, zbomba 0, hfac 2, pmin 10 y pred 20 → pdesc 22, arranque 24,
 * objetivo 26,5 y HMT 8,08 m.c.a.
 */

beforeEach(() => {
  localStorage.clear();
});

const epBase: EPData = {
  qac: '5',
  qasc: '3',
  hfac: '2',
  hfacs: '1',
  hfotros: '0.5',
  pred: '20',
  pmin: '10',
  pmax: '60',
  zbomba: '0',
  ztop: '10',
  zcis: '0',
  hfcis: '0',
  nt: '2',
  nr: '1',
  etab: '0.65',
  etam: '0.85',
  fs: '1.15',
  ciclos: '6',
  alfa: '0.3',
  vsuc: '1.5',
  vimp: '2.0',
  dnsuc: '',
  dnimp: '',
  modo: 'red',
  pcomercial: '',
  dotL: '',
  nUsuarios: '',
  diasAut: '',
  bciL: '',
} as unknown as EPData;

const guardar = (ep: EPData) => localStorage.setItem('civilflow_ep', JSON.stringify(ep));
const fila = (t: { title: string; rows: unknown[][] }, label: string) =>
  t.rows.find((r) => r[0] === label) as unknown[] | undefined;

describe('computeEpTables · memoria Equipo de Presión', () => {
  it('sin equipo guardado no hay tablas y epAlertas da null', () => {
    expect(computeEpTables()).toEqual([]);
    expect(epAlertas()).toBeNull();
  });

  it('modo red: exactamente 12 tablas y la de presiones incluye la acometida', () => {
    guardar(epBase);
    const tabs = computeEpTables();
    expect(tabs).toHaveLength(12);
    const presiones = tabs[1];
    expect(fila(presiones, 'Presión acometida (red pública en entrega)')).toBeDefined();
    const manometrica = tabs[5];
    expect(manometrica.title).toContain('succión directa');
    // en modo red no hay filas de cisterna
    expect(fila(manometrica, 'Desnivel total')).toBeUndefined();
  });

  it('física de caudales del motor: Qd = Qac, Qm3h ×3.6, Qgpm ×15.85, Qb = Qd/nt', () => {
    guardar(epBase);
    const caudales = computeEpTables()[7];
    expect(fila(caudales, 'Qd = Qac')![1]).toBe('5.000');
    expect(fila(caudales, 'Qd en m³/h')![1]).toBe('18.00');
    expect(fila(caudales, 'Qd en GPM')![1]).toBe('79.3');
    expect(fila(caudales, 'Qb = Qd / Nt')![1]).toBe('2.500');
  });

  it('HMT en modo red (motor): objetivo 26,5 + cuarto K − Pred 20 = 8,08', () => {
    guardar(epBase);
    const manometrica = computeEpTables()[5];
    expect(fila(manometrica, 'Altura manométrica total HMT')![1]).toBe('✓ 8.08');
    expect(fila(manometrica, 'Verificación presión máxima del sistema')![1]).toBe(
      '✓ parada dentro del límite',
    );
  });

  it('potencias separadas: hidráulica → al eje (÷ηb) → eléctrica (÷ηm); diseño = eje × FS', () => {
    guardar(epBase);
    const potencia = computeEpTables()[6];
    const HMT = 8.07944;
    const Phid = AGUA_DENSIDAD * GRAVEDAD * (2.5 / 1000) * HMT; // Qb, no Qd
    const Peje = Phid / 0.65;
    expect(fila(potencia, 'Potencia hidráulica por bomba')![1]).toBe(String(Math.round(Phid)));
    const eje = potencia.rows.filter((r) => r[0] === 'Potencia al eje por bomba') as unknown[][];
    expect(eje[0][1]).toBe(String(Math.round(Peje)));
    expect(eje[1][1]).toBe((Peje / 745.7).toFixed(3));
    expect(fila(potencia, 'Potencia comercial seleccionada')![1]).toContain('0.5 HP');
    expect(NEMA_HP[0]).toBe(0.5);
    expect(fila(potencia, 'Margen de la placa sobre el requisito')![1]).toContain('%');
    expect(fila(potencia, 'Verificación potencia comercial')![1]).toBe('✓ Adecuada');
  });

  it('setpoint del motor: arranque 24, parada 29 (banda 5), N₂ 90 % en bar, Vu/Vt Boyle', () => {
    guardar(epBase);
    const setpoint = computeEpTables()[8];
    expect(fila(setpoint, 'Presión de arranque')![1]).toBe('24.00');
    expect(fila(setpoint, 'Presión de paro')![1]).toBe('29.00');
    expect(fila(setpoint, 'Precarga de nitrógeno N₂')![1]).toBe('2.12'); // 21,6 m.c.a. en bar
    expect(fila(setpoint, 'Volumen útil Vu')![1]).toBe('37.5'); // Qmín 0,25 × Tc 600 / 4
    expect(fila(setpoint, 'Volumen total tanque Vt')![1]).toBe('317.1'); // Vu / α Boyle
    expect(fila(setpoint, 'Volumen adoptado')![2]).toBe('L');
  });

  it('potSel manual (campo vigente de la pestaña) pisa la sugerida', () => {
    guardar({ ...epBase, potSel: '3' } as unknown as EPData);
    const potencia = computeEpTables()[6];
    expect(fila(potencia, 'Potencia comercial seleccionada')![1]).toContain('3 HP');
  });

  it('modo cisterna: el desnivel usa zcis y HMT NO descuenta pred (sin fila de acometida)', () => {
    guardar({ ...epBase, modo: 'cisterna', hfcis: '0.5', pred: '' } as EPData);
    const tabs = computeEpTables();
    const manometrica = tabs[5];
    expect(manometrica.title).toContain('cisterna');
    expect(fila(manometrica, 'Presión acometida (red pública en entrega)')).toBeUndefined();
    expect(fila(manometrica, 'Desnivel geométrico')![1]).toBe('✓ 10.00');
    // HMT (motor) = objetivo 26,5 + cuarto K 1,14 + Hf_suc 0,5 = 28,14
    expect(fila(manometrica, 'Altura manométrica total HMT')![1]).toBe('✓ 28.14');
  });

  it('diámetros adoptados: el DN manual sale en la memoria con su velocidad real (motor)', () => {
    guardar({ ...epBase, dnsuc: '50', dnimp: '' } as EPData);
    const origen = computeEpTables()[9];
    expect(fila(origen, 'Succión colector (Qd)')![1]).toBe('DN 50 · Manual');
    // DN 50 → dInt 52.5 mm: Vreal = Qd/1000/A
    const A = (Math.PI * Math.pow(52.5 / 1000, 2)) / 4;
    expect(fila(origen, 'Velocidad real succión colector (qd)')![1]).toBe(
      (5 / 1000 / A).toFixed(2),
    );
    // impulsión sin DN del usuario → automático con V imp 2.0
    const nominales = computeEpTables()[10];
    expect(String(fila(nominales, 'Impulsión colector (Qd)')![4])).toMatch(/^\d+$/);
    expect(String(fila(nominales, 'Succión colector (Qd)')![4])).toBe('50');
  });

  it('las alertas ep replican los marcadores de la tabla (todos ok → [])', () => {
    guardar(epBase);
    expect(epAlertas()).toEqual([]);
  });

  it('alertas: los errores BLOQUEANTES del motor gatean la memoria (datos faltantes en una sola fuente)', () => {
    guardar({
      ...epBase,
      zbomba: '30', // Hg negativo
      hfac: '0',
      hfacs: '0',
      hfotros: '0',
      pmin: '0',
      pred: '',
    } as EPData);
    const a = epAlertas();
    expect(a).toHaveLength(1);
    expect(a![0]).toContain('Faltan datos para calcular');
    expect(a![0]).toContain('Hf_ac');
    expect(a![0]).toContain('Pmin');
    expect(a![0]).toContain('z_top');
    expect(a![0]).toContain('Pred');
  });

  it('alertas: un error que las banderas antiguas no miraban (NPSHr) sí bloquea', () => {
    guardar({ ...epBase, npshr: '30' } as EPData); // disponible ~19,8 m < 30 + 0,5
    expect(epAlertas()?.some((m) => m.includes('NPSHr del fabricante'))).toBe(true);
  });

  it('memoria: serie, predimensionamiento y tanque adoptado (P7)', () => {
    guardar(epBase);
    const potencia = computeEpTables()[6];
    expect(fila(potencia, 'Potencia comercial seleccionada')![1]).toContain('HP');
    expect(String(fila(potencia, 'Selección')![1])).toContain('Predimensionamiento');
    const tanque = computeEpTables()[8];
    expect(fila(tanque, 'Volumen útil disponible del adoptado')).toBeTruthy();
  });

  it('memoria: una máxima declarada no valida la operación y conserva la conversión mecánica', () => {
    guardar({ ...epBase, potSel: '7.5', potMaxCurva: '6', modBomba: '', tanqueSel: '1' } as EPData);
    const tablas = computeEpTables();
    expect(fila(tablas[6], 'Selección')![1]).toContain('operación pendiente');
    expect(fila(tablas[6], 'Potencia comercial seleccionada')![1]).toMatch(/5[.,]59 kW/);
    expect(fila(tablas[8], 'Verificación del tanque')![1]).toBe('Insuficiente');
  });

  it('memoria: IEC muestra la placa en kW (P3)', () => {
    guardar({ ...epBase, seriePot: 'iec' } as EPData);
    const potencia = computeEpTables()[6];
    expect(String(fila(potencia, 'Potencia comercial seleccionada')![1])).toContain('kW');
  });

  it('alertas: una potencia manual insuficiente se conserva y bloquea la memoria', () => {
    guardar({ ...epBase, potSel: '0.25' } as EPData);
    expect(epAlertas()?.some((m) => m.includes('no cubre la calculada'))).toBe(true);
  });

  it('el perfil del país alimenta los comentarios de presión (Colombia por defecto)', () => {
    guardar(epBase);
    const presiones = computeEpTables()[1];
    expect(String(fila(presiones, 'Presión mínima punto crítico')![3])).toMatch(/NTC|RAS/i);
  });
});
