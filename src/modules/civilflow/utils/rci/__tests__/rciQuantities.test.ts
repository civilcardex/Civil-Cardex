// @vitest-environment jsdom
/**
 * Consolidado de cantidades de obra RCI tal como el HTML de referencia: SOLO tres tablas
 * (tubería, accesorios, equipos). Los accesorios especiales del catálogo y los soportes/
 * riostras dibujados van en la MISMA tabla de accesorios; VRP y reguladoras, en equipos.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { compute, clasificar } from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import { saveToStorage } from '../../../services/storageService.ts';
import { HYDRO_DATA_STORAGE_KEY } from '../../../constants/storage-keys.ts';
import { calcularCantidadesRci } from '../rciQuantities.ts';
import type { MemoriaTable } from '../../reportExportShared.ts';

const st = ejemploVerificacion();
const R = compute(st, clasificar(st));
const C = calcularCantidadesRci(st, R, []);
const tabla = (t: string): MemoriaTable => {
  const x = C.tablas.find((y) => y.title === t);
  expect(x, `tabla ${t}`).toBeTruthy();
  return x!;
};

beforeEach(() => localStorage.clear());

describe('rciQuantities · tres tablas iguales al HTML', () => {
  it('solo devuelve las tres tablas del HTML (sin tablas inventadas)', () => {
    expect(C.tablas.map((t) => t.title)).toEqual([
      'Tubería por material y diámetro',
      'Accesorios',
      'Rociadores, válvulas y equipos',
    ]);
  });

  it('tubería: material, Ø, longitud física acumulada y usos (ramales, tramos, montante, cuarto, succión, siamesa)', () => {
    const t = tabla('Tubería por material y diámetro');
    expect(t.headers).toEqual(['Material', 'Ø', 'Longitud (m)', 'Usos']);
    expect(t.rows.length).toBeGreaterThan(0);
    expect(t.rows.some((r) => r[0] === 'Acero SCH 10')).toBe(true);
    const usos = t.rows.flatMap((r) => String(r[3]).split(', '));
    for (const u of ['Ramales', 'Tramos', 'Montante', 'Cuarto de bombas', 'Succión', 'Siamesa'])
      expect(usos, `uso ${u}`).toContain(u);
    for (const r of t.rows) expect(Number(r[2])).toBeGreaterThan(0);
    const suma = t.rows.reduce((s, r) => s + Number(r[2]), 0);
    expect(suma).toBeCloseTo(C.totalTuberia, 1);
  });

  it('accesorios: una sola tabla con estándar, especiales del catálogo y soportes; incluye los del cuarto', () => {
    const t = tabla('Accesorios');
    expect(t.headers).toEqual(['Accesorio', 'Ø', 'Cantidad']);
    expect(t.rows).toContainEqual(['Tee o cruz con giro de 90°', '4"', 7]);
    expect(t.rows).toContainEqual(['Válvula de compuerta', '4"', 2]);
    expect(t.rows).toContainEqual(['Válvula de retención (cheque)', '4"', 2]);
    /* Especiales que viajan en la fila hidráulica (DF) aparecen en la MISMA tabla con su nombre. */
    expect(t.rows.some((r) => String(r[0]).includes('(DF)'))).toBe(true);
  });

  it('accesorio especial creado por el usuario y usado en la red aparece en la misma tabla', () => {
    const st2 = ejemploVerificacion();
    st2.esp = [
      ...st2.esp,
      { cod: 'ZZ7', nombre: 'Filtro especial', modo: 'LD', valor: 10, qref: '' },
    ];
    st2.redes.A.ramales[1].esp = 'ZZ7';
    const R2 = compute(st2, clasificar(st2));
    const C2 = calcularCantidadesRci(st2, R2, []);
    const acc = C2.accesorios;
    const fila = acc.rows.find((r) => String(r[0]).includes('Filtro especial (ZZ7)'));
    expect(fila).toBeTruthy();
    expect(Number(fila![2])).toBeGreaterThan(0);
  });

  it('soportes y riostras dibujados entran en la MISMA tabla de accesorios con su Ø', () => {
    saveToStorage('trazos_1', {
      ramales: [
        {
          id: 'RRCI2-P1',
          net: 'rci',
          tipo: 'ramal',
          label: 'RRCI2-P1',
          diametro: '1"',
          pts: [
            [0, 0],
            [50, 0],
            [50, 50],
          ],
        },
      ],
      bajantes: [],
    });
    saveToStorage(HYDRO_DATA_STORAGE_KEY, {
      'rci_RRCI2-P1_1': { accesorios: { colganteTransversal: 2, riostraLon: 1 } },
    });
    const plans = [{ id: '1', name: 'P1', nivel: 0, npt: 0, status: 'confirmed' }] as never;
    const C2 = calcularCantidadesRci(st, R, plans);
    expect(C2.tablas).toHaveLength(3);
    const acc = C2.accesorios;
    expect(acc.rows).toContainEqual(['Soporte sísmico transversal', '1"', 2]);
    expect(acc.rows).toContainEqual(['Riostra sísmica longitudinal', '1"', 1]);
  });

  it('equipos: bomba, tanque, siamesas, VRP y reguladoras con la X del número de montantes', () => {
    const t = tabla('Rociadores, válvulas y equipos');
    const bomba = t.rows.find((r) => r[0] === 'Bomba principal')!;
    expect(bomba[1]).toBe(1);
    expect(String(bomba[3])).toContain('500 gpm');
    expect(String(bomba[3])).toContain('141 psi');
    const tanque = t.rows.find((r) => r[0] === 'Tanque de almacenamiento')!;
    expect(Number(String(tanque[1]).replace(',', '.'))).toBeCloseTo(56.8, 1);
    expect(t.rows.some((r) => r[0] === 'Siamesas')).toBe(true);
    const vrp = t.rows.find((r) => String(r[0]).startsWith('Válvulas reductoras'))!;
    expect(vrp[1]).toBe(0);
    expect(vrp[3]).toBe('No se requieren');
    const reg = t.rows.find((r) => String(r[0]).startsWith('Válvulas reguladoras'))!;
    expect(reg[1]).toBe(3);
  });

  it('gabinetes dibujados mandan sobre la salida digitada × montantes (y la proyección de otro piso no cuenta)', () => {
    /* Ejemplo: planId 'A' compartido por los 3 pisos (Clase III: salida 2½″ + 1½″ en todos).
     * El doc dibujado trae 2 gabinetes reales + 1 proyección de otro piso (pisoBase ajeno):
     * por piso cuentan los 2 reales → 6 y 6 (la regla digitada daba 3 y 3). */
    saveToStorage('trazos_A', {
      ramales: [],
      bajantes: [
        { id: 'GAB1', net: 'rci', tipo: 'gabinete', code: 'GAB1', x: 0, y: 0 },
        { id: 'GAB2', net: 'rci', tipo: 'gabinete', code: 'GAB2', x: 1, y: 1 },
        { id: 'GAB3', net: 'rci', tipo: 'gabinete', code: 'GAB3', x: 2, y: 2, pisoBase: 'Piso 9' },
      ],
    });
    const plans = [{ id: 'A', name: 'A', nivel: 0, npt: 0, status: 'confirmed' }] as never;
    const C2 = calcularCantidadesRci(st, R, plans);
    const g25 = C2.equipos.rows.find((r) => String(r[0]).startsWith('Válvulas de manguera'))!;
    const g15 = C2.equipos.rows.find((r) => String(r[0]).startsWith('Gabinetes'))!;
    expect(Number(g25[1])).toBe(6);
    expect(Number(g15[1])).toBe(6);
  });

  it('sin soportes dibujados añade la estimación indicativa de colgantes (como el HTML)', () => {
    const acc = tabla('Accesorios');
    const ind = acc.rows.find((r) => String(r[0]).includes('(indicativo)'));
    expect(ind).toBeTruthy();
    expect(Number(ind![2])).toBeGreaterThan(0);
  });

  it('VRP automática aparece en equipos (no como tabla aparte) al superar el límite', () => {
    const st2 = ejemploVerificacion();
    st2.tub.Pcomp = 165;
    const R2 = compute(st2, clasificar(st2));
    const C2 = calcularCantidadesRci(st2, R2, []);
    expect(C2.tablas).toHaveLength(3);
    const vrp = C2.equipos.rows.find((r) => String(r[0]).startsWith('Válvulas reductoras'))!;
    expect(Number(vrp[1])).toBeGreaterThan(0);
  });

  it('CSV: cabecera Grupo;Elemento;Diámetro;Cantidad;Unidad;Nota y filas de los tres grupos', () => {
    expect(C.csv.startsWith('Grupo;Elemento;Diámetro;Cantidad;Unidad;Nota')).toBe(true);
    expect(C.csv).toContain('Tubería;');
    expect(C.csv).toContain('Accesorio;');
    expect(C.csv).toContain('Equipo;Bomba principal');
    expect(C.csv).toContain('Accesorio especial;');
    expect(C.csv).toContain('Soporte (estimado);');
  });
});
