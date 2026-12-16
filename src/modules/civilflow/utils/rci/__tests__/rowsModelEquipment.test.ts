/**
 * Equipos del modelo de filas RCI (Red Contra Incendio): ruta de gabinetes y
 * cards (tarjetas) de bomba y tanque contra el «ejemplo de verificación».
 * Cada prueba crea su entrada desde rowsModelFixtures.ts y calcula su propio
 * resultado: sin estado compartido por mutación entre casos.
 */
import { describe, expect, it } from 'vitest';
import { compute, clasificar } from '../../../lib/rci/index.ts';
import { filasGabinete } from '../RCIRowsModel2.ts';
import {
  kvCuarto,
  kvDemandas,
  kvJockey,
  kvSeleccion,
  kvSuccion,
  kvTanque,
} from '../RCIRowsModelExtras.ts';
import { cerca } from './rowsModelTestHelpers.ts';
import { crearEstadoEjemplo } from './rowsModelFixtures.ts';

/** Ejemplo de verificación (entrada literal) ya clasificado y calculado, nuevo por prueba. */
function ejemploCalculado() {
  const st = crearEstadoEjemplo();
  const tips = clasificar(st);
  const R = compute(st, tips);
  return { st, tips, R };
}

describe('rowsModelRci2 · gabinetes', () => {
  it('filasGabinete: 4 tramos, salidas de 250 gpm arriba y 500 gpm @ 127.36 psi en la brida', () => {
    const { R } = ejemploCalculado();
    const gab = filasGabinete(R.edif, R.gab);
    expect(gab).toHaveLength(4);
    expect(gab[0].desde).toBe('Gab P3');
    expect(gab[0].hasta).toBe('Gab P2');
    expect(gab[0].salida).toBe(true);
    cerca(gab[0].qSalida!, 250, 0.01);
    expect(gab[2].salida).toBe(false);
    expect(gab[3].desde).toBe('Base');
    expect(gab[3].hasta).toBe('CB');
    cerca(gab[3].Q!, 500, 0.01);
    cerca(gab[3].Pfin!, 127.36, 0.5);
    cerca(gab[3].Leq!, 34.53, 0.05);
    cerca(gab[3].Ltotal!, 37.53, 0.05);
    expect(gab[3].dnUsado).toBe('4"');
    /* Estado del HTML: OK / REGULAR → "Válv. reguladora". */
    expect(gab[0].estado).toBe('OK');
    expect(gab[1].estado).toBe('Válv. reguladora');
    expect(gab[0].acc).toBe('');
    expect(gab[3].acc).toBe('3 tee · 2 comp · 1 ret');
  });

  it('sin ruta de gabinetes (exigeSP No) devuelve []', () => {
    const est2 = crearEstadoEjemplo();
    est2.local.exigeSP = 'No';
    const tips2 = clasificar(est2);
    const R2 = compute(est2, tips2);
    expect(R2.gab).toBeNull();
    expect(filasGabinete(R2.edif, R2.gab)).toEqual([]);
  });
});

describe('rowsModelRci2 · cards de bomba y tanque (renderBomba)', () => {
  it('kvDemandas: D1 411.2 gpm y D2 500 gpm @ 128.16 psi netos', () => {
    const { R } = ejemploCalculado();
    const dem = kvDemandas(R.bomba);
    const m = new Map(dem.map((k) => [k.l, k]));
    expect(m.get('D1 · Rociadores + mangueras')!.v).toBe('411,2');
    expect(m.get('D1 · Rociadores + mangueras')!.nota).toContain('69,84');
    expect(m.get('D2 · Montantes (gabinetes)')!.v).toBe('500,0');
    expect(m.get('D2 · Montantes (gabinetes)')!.nota).toContain('128,16');
  });

  it('kvSeleccion: 500 gpm @ 141 psi, motor 75 HP y piso que gobierna P3 (T1)', () => {
    const { st, R } = ejemploCalculado();
    const sel = kvSeleccion(R.bomba, R.edif, st.bomba.qrManual, st.bomba.margen);
    const m = new Map(sel.map((k) => [k.l, k]));
    expect(m.get('Caudal nominal')!.v).toBe('500');
    expect(m.get('Caudal nominal')!.nota).toBe('Tamaño estándar NFPA 20');
    expect(m.get('Presión neta nominal')!.v).toBe('141');
    expect(m.get('Presión neta nominal')!.nota).toContain('10 %');
    expect(m.get('Motor comercial mínimo')!.v).toBe('75,0');
    expect(m.get('Presión a caudal cero (churn)')!.v).toBe('169,2');
    expect(m.get('Piso que gobierna')!.v).toBe('P3 (T1)');
    expect(m.get('Succión / descarga mínimas')!.v).toBe('5" / 5"');
  });

  it('kvCuarto: la brida exige 69.84 psi (D1) y 127.36 psi (D2)', () => {
    const { R } = ejemploCalculado();
    const cb = kvCuarto(R.edif, R.gab);
    const m = new Map(cb.map((k) => [k.l, k]));
    expect(m.get('Presión exigida en la brida (CB) D1 / D2')!.v).toBe('69,8 / 127,4');
    expect(m.get('Caudal D1 / D2')!.v).toBe('311,2 / 500,0');
    /* El cuarto trae accesorios: Leq 34.53 m en D2. */
    expect(m.get('Ø usado · Leq D1 / D2')!.v).toContain('34,53');
  });

  it('kvSuccion / kvJockey / kvTanque: NPSH 7.2, jockey 170/160/155 y tanque 56.8 m³', () => {
    const { st, R } = ejemploCalculado();
    const suc = kvSuccion(R.bomba, st.bomba.npshr, st.bomba.margenNpsh);
    const m = new Map(suc.map((k) => [k.l, k]));
    cerca(parseFloat(m.get('NPSH disponible')!.v.replace(',', '.')), 7.2, 0.05);
    expect(m.get('NPSH disponible')!.nota).toContain('3,5');
    expect(m.get('Velocidad en succión al 150 %')!.nota).toBe('≤ 4,57 m/s');
    const jk = kvJockey(R.bomba);
    expect(jk.map((k) => k.v)).toEqual(['170', '160', '155']);
    const tq = kvTanque(R.bomba, R.tanque);
    expect(tq[2].v).toBe('56,8');
    expect(tq[2].nota).toContain('T1');
    expect(tq[1].nota).toBe('30 min');
  });
});
