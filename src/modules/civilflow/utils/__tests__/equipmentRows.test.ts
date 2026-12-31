import { describe, it, expect, beforeEach } from 'vitest';
import { computeEpTables, epAlertas, epAvisos } from '../equipmentRows.ts';
import type { EPData } from '../../components/ep/EPShared';

/**
 * La memoria EPC de Informes reproduce las secciones de la memoria de cálculo del HTML V24
 * (datos generales, simbología, alertas, 1–9, cisterna 10, equipo sugerido 10/11 y
 * recomendaciones 11/12) leyendo SIEMPRE el motor único (calcEpc).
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
  bciL: '',
  usos: '[{"k":0,"c":192,"d":150}]',
  cisDc: 'true',
  diasAut: '1',
} as unknown as EPData;

const guardar = (ep: EPData) => localStorage.setItem('civilflow_ep', JSON.stringify(ep));
const tabla = (tabs: { title: string; headers?: unknown[]; rows: unknown[][] }[], titulo: string) =>
  tabs.find((t) => t.title === titulo);
const fila = (t: { rows: unknown[][] }, label: string) =>
  t.rows.find((r) => r[0] === label) as unknown[] | undefined;

const TITULOS_RED = [
  'Memoria EPC · Datos generales',
  'Memoria EPC · Simbología',
  '1. Parámetros de diseño a garantizar',
  '2. Datos de entrada',
  '3. Configuración sugerida del equipo',
  '4. Caudal de diseño',
  '5. Presión en la descarga y ajustes del variador (sugeridos)',
  '6. Altura manométrica (HMT) sugerida',
  '7. Potencia por bomba sugerida',
  '8. Tanque hidroneumático sugerido (equipo con variador)',
  '9. Diámetros sugeridos de las tuberías del equipo',
  '9.1 Diámetros sugeridos · material y presión admisible',
  '10. Equipo sugerido (referencial)',
];

describe('computeEpTables · memoria EPC según el HTML V24', () => {
  it('sin equipo guardado no hay tablas y epAlertas da null', () => {
    expect(computeEpTables()).toEqual([]);
    expect(epAlertas()).toBeNull();
    expect(epAvisos()).toBeNull();
  });

  it('modo red: las 13 tablas en el orden de la memoria del HTML', () => {
    guardar(epBase);
    const tabs = computeEpTables('CO');
    expect(tabs.map((t) => t.title)).toEqual(TITULOS_RED);
  });

  it('simbología: en red no muestra términos exclusivos de cisterna (Hf_suc) y en cisterna sí', () => {
    guardar(epBase);
    const red = tabla(computeEpTables(), 'Memoria EPC · Simbología')!;
    expect(red.rows.some((r) => r[0] === 'Hf_suc')).toBe(false);
    expect(red.rows.some((r) => r[0] === 'Qd')).toBe(true);
    guardar({ ...epBase, modo: 'cisterna', zcis: '-4', hfcis: '0.5' } as EPData);
    const cis = tabla(computeEpTables(), 'Memoria EPC · Simbología')!;
    expect(cis.rows.some((r) => r[0] === 'Hf_suc')).toBe(true);
  });

  it('1 y 2: parámetros a garantizar y datos de entrada con las fórmulas del HTML', () => {
    guardar(epBase);
    const tabs = computeEpTables();
    const p = tabla(tabs, '1. Parámetros de diseño a garantizar')!;
    expect(fila(p, 'Caudal de diseño (Qd)')![1]).toBe('5.000 L/s');
    expect(fila(p, 'Presión mínima en la descarga del equipo, con Qd')![1]).toBe('22.00 m.c.a.');
    expect(fila(p, 'Bombas de reserva')![1]).toBe('≥ 1');
    const datos = tabla(tabs, '2. Datos de entrada')!;
    expect(fila(datos, 'Caudal diseño agua fría')![2]).toBe('5.000');
    expect(fila(datos, 'Presión en la succión (red pública)')![2]).toBe('20.00');
    expect(fila(datos, 'Rango de referencia · Ducha')![2]).toBe('1.02 · 5.62 · 56.25');
  });

  it('4 y 5: caudal de diseño y presiones de control con sustitución', () => {
    guardar(epBase);
    const tabs = computeEpTables();
    const q = tabla(tabs, '4. Caudal de diseño')!;
    expect(q.rows).toEqual([
      ['Qd = Qac = 5.000 L/s = 18.00 m³/h = 79.3 GPM', '5.000 L/s'],
      ['Qb = Qd / Nt = 5.000 / 2 = 2.500 L/s por bomba', '2.500 L/s'],
    ]);
    const ctrl = tabla(tabs, '5. Presión en la descarga y ajustes del variador (sugeridos)')!;
    expect(ctrl.rows[1]).toEqual([
      'P mínima en la descarga = Hg + Hf_ac + Pmin = 10.00 + 2.00 + 10.00',
      '22.00 m.c.a.',
    ]);
    expect(ctrl.rows[2][1]).toContain('24.0 m.c.a.');
    expect(ctrl.rows[3][1]).toBe('26.5 m.c.a.');
    expect(ctrl.rows[4][1]).toContain('29.0 m.c.a.');
  });

  it('6: HMT red = P objetivo + Hf_otros − Pred (8.08 m)', () => {
    guardar(epBase);
    const h = tabla(computeEpTables(), '6. Altura manométrica (HMT) sugerida')!;
    expect(h.rows[0]).toEqual(['HMT = P objetivo + Hf_otros − Pred', '8.08 m']);
    expect(
      h.rows.some((r) => String(r[0]).startsWith('Punto de selección por bomba: Qb = 2.500')),
    ).toBe(true);
  });

  it('7: potencia por bomba como V24 (P_freno con η_b×η_m y P_instalada × FS)', () => {
    guardar(epBase);
    const pot = tabla(computeEpTables(), '7. Potencia por bomba sugerida')!;
    expect(pot.rows[1][1]).toBe('358.6 W = 0.481 HP');
    expect(pot.rows[2][1]).toBe('0.55 HP = 0.41 kW por bomba');
    expect(pot.rows[3][1]).toContain('0.75 HP = 0.55 kW');
  });

  it('8: tanque hidroneumático con Patm, β, Qmín·Tc/Vu y Vt/Precarga', () => {
    guardar(epBase);
    const tank = tabla(
      computeEpTables(),
      '8. Tanque hidroneumático sugerido (equipo con variador)',
    )!;
    expect(tank.rows.map((r) => r[0])).toEqual([
      expect.stringContaining('Patm = 10,33'),
      expect.stringContaining('β = (P₀ + Patm)/(P_arr + Patm)'),
      expect.stringContaining('Qmín = 10 % × Qb = 0.250 L/s · Tc = 3600 / 6 = 600 s'),
      expect.stringContaining('Vt = Vu / β'),
    ]);
    expect(tank.rows[2][1]).toBe('38 L');
    expect(tank.rows[3][1]).toBe('317 L · Precarga N₂ = 90 % × arranque = 2.12 bar');
  });

  it('9: diámetros adoptados de los 4 tramos con DN, Ø interior y V real', () => {
    guardar(epBase);
    const diam = tabla(computeEpTables(), '9. Diámetros sugeridos de las tuberías del equipo')!;
    expect(diam.headers).toEqual([
      'Ramal',
      'Q (L/s)',
      'V diseño (m/s)',
      'Ø int. (mm)',
      'DN comercial (mm)',
      'V real (m/s)',
    ]);
    expect(fila(diam, 'Colector de succión')).toEqual([
      'Colector de succión',
      '5.000',
      '1.50',
      '62.7',
      'DN 65',
      '1.62',
    ]);
    expect(fila(diam, 'Succión por bomba')![4]).toBe('DN 50');
    const mat = tabla(computeEpTables(), '9.1 Diámetros sugeridos · material y presión admisible')!;
    expect(mat.rows[0][4]).toBe('ASTM D1785, 23 °C');
  });

  it('10: equipo sugerido (referencial) con Qd, Bomba, selección, potencia, setpoint y tanque', () => {
    guardar(epBase);
    const eq = tabla(computeEpTables(), '10. Equipo sugerido (referencial)')!;
    expect(fila(eq, 'Bombas')![1]).toContain('3: 2 en trabajo + 1 en reserva');
    expect(fila(eq, 'Potencia por bomba')![1]).toBe('0.75 HP · 0.55 kW (calculada 0.55 HP)');
    expect(fila(eq, 'Variador: arranque · P objetivo · parada')![1]).toContain(
      '24.0 · 26.5 · 29.0',
    );
    expect(fila(eq, 'Colector de succión')![1]).toContain('DN 65 · PVC Sch 40');
    expect(fila(eq, 'Colector de impulsión')![1]).toBe('DN 65');
  });

  it('alertas: los errores del motor aparecen como tabla de alertas de la memoria', () => {
    guardar({ ...epBase, npshr: '30', potSel: '0.25' } as EPData);
    const tabs = computeEpTables();
    const al = tabla(tabs, 'Memoria EPC · Alertas del cálculo')!;
    expect(al).toBeDefined();
    expect(al.rows.length).toBeGreaterThanOrEqual(2);
    expect(al.rows.every((r) => r[0] === '✗ No cumple')).toBe(true);
    expect(al.rows.some((r) => String(r[1]).includes('NPSHr del fabricante'))).toBe(true);
    expect(al.rows.some((r) => String(r[1]).includes('no cubre la calculada'))).toBe(true);
    expect(al.rows.flat().join(' ')).not.toContain('<b>');
  });

  it('recomendaciones: un aviso "in" (VRP por parada > admisible) va al final, sin HTML', () => {
    guardar({ ...epBase, poffmax: '20' } as EPData);
    const tabs = computeEpTables();
    expect(tabs[tabs.length - 1].title).toBe('11. Recomendaciones para la red');
    const rec = tabs[tabs.length - 1];
    expect(rec.rows.some((r) => String(r[0]).includes('supera en'))).toBe(true);
    expect(rec.rows.flat().join(' ')).not.toContain('<b>');
  });

  it('modo cisterna: 10. Cisterna (usos, geometría, válvulas, notas) antes de 11. Equipo sugerido', () => {
    guardar({ ...epBase, modo: 'cisterna', zcis: '-4', hfcis: '0.5', bciL: '10000' } as EPData);
    const tabs = computeEpTables();
    const titulos = tabs.map((t) => t.title);
    expect(titulos).toContain('10. Cisterna · usos y consumo');
    expect(titulos).toContain('10. Cisterna · geometría y reposición');
    expect(titulos).toContain('10. Cisterna · válvulas de operación');
    expect(titulos).toContain('10. Cisterna · notas y recomendaciones');
    expect(titulos).toContain('11. Equipo sugerido (referencial)');
    expect(titulos).not.toContain('10. Equipo sugerido (referencial)');
    expect(titulos.indexOf('10. Cisterna · notas y recomendaciones')).toBeLessThan(
      titulos.indexOf('11. Equipo sugerido (referencial)'),
    );
    const usos = tabla(tabs, '10. Cisterna · usos y consumo')!;
    expect(usos.rows[0]).toEqual(['Vivienda', '192 hab', '150 L/hab·d', '28800', '100']);
    const geom = tabla(tabs, '10. Cisterna · geometría y reposición')!;
    expect(fila(geom, 'Reserva contra incendio')![1]).toBe('10000');
    expect(fila(geom, 'Verificación Q acometida ≥ Q reposición')![1]).toBe('Sin verificar');
    const valv = tabla(tabs, '10. Cisterna · válvulas de operación')!;
    expect(valv.rows).toHaveLength(6);
    expect(valv.rows[0]).toEqual(['VC-1A', 'Llenado de A', 'Abierta', 'Cerrada', 'Abierta']);
  });

  it('epAlertas devuelve SOLO los errores bloqueantes (er) y epAvisos todos los diagnósticos', () => {
    guardar({ ...epBase, npshr: '30' } as EPData);
    const errores = epAlertas() ?? [];
    expect(errores.some((m) => m.includes('NPSHr del fabricante'))).toBe(true);
    const avisos = epAvisos() ?? [];
    expect(avisos.some((m) => m.startsWith('✗ No cumple: '))).toBe(true);

    guardar({ ...epBase, nr: '0' } as EPData); // solo advertencia
    expect(epAlertas()).toEqual([]);
    expect((epAvisos() ?? []).some((m) => m.startsWith('⚠ Advertencia: '))).toBe(true);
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

  it('alertas: NPSHr insuficiente bloquea la memoria', () => {
    guardar({ ...epBase, npshr: '30' } as EPData); // disponible ~29,5 m < 30 + 0,5
    expect(epAlertas()?.some((m) => m.includes('NPSHr del fabricante'))).toBe(true);
  });
});
