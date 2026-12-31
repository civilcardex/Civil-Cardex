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
  filasCuartoBomba,
  filasDemandasBrida,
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
    /* §2.8 completo: presiones intermedias de la ruta vertical. */
    cerca(gab[0].Pfin!, 108.97, 0.05);
    cerca(gab[1].Pfin!, 118.73, 0.05);
    cerca(gab[2].Pfin!, 120.64, 0.05);
    cerca(gab[0].Q!, 250, 0.01);
    cerca(gab[1].Q!, 500, 0.01);
    cerca(gab[2].Leq!, 0, 0.01);
    expect(gab[0].LeqAuto).toBe(0);
    expect(gab[0].LeqManual).toBeNull();
    cerca(gab[3].Leq!, 34.53, 0.05);
    cerca(gab[3].Ltotal!, 37.53, 0.05);
    expect(gab[3].dnUsado).toBe('4"');
    /* Estado del HTML: OK / REGULAR. Con la reguladora ya incluida (Auto) el chip es OK. */
    expect(gab[0].estado).toBe('OK');
    expect(gab[1].estado).toBe('OK');
    expect(gab[0].acc).toBe('');
    expect(gab[3].acc).toBe('3 tee · 2 comp · 1 ret');
  });

  it('Ø por piso: P3 4″, P2/P1 6″ — cada fila de gabinete usa la sección de su nudo inicial', () => {
    const base = ejemploCalculado();
    const gabBase = filasGabinete(base.R.edif, base.R.gab);

    const st = crearEstadoEjemplo();
    st.seccionesMontante = (['P3', 'P2', 'P1'] as const).map((piso, i) => ({
      planId: 'A',
      piso,
      material: 'Acero SCH 10',
      dnNominal: i === 0 ? '4"' : '6"',
      modo: 'manual' as const,
      dnResuelto: i === 0 ? '4"' : '6"',
    }));
    const R = compute(st, clasificar(st));
    const gab = filasGabinete(R.edif, R.gab);
    expect(gab.slice(0, 3).map((g) => g.dnUsado)).toEqual(['4"', '6"', '6"']);
    expect(gab.slice(0, 3).map((g) => g.dnNominal)).toEqual(['4"', '6"', '6"']);
    expect(gab[3].dnUsado).toBe('4"'); /* el cuarto conserva su propio Ø */
    expect(gab[3].dnNominal).toBe('4"');
    /* J/V por fila: con 6″ la segunda fila pierde menos y va más lenta que con el 4″ global. */
    expect(gab[1].Pf!).toBeLessThan(gabBase[1].Pf!);
    expect(gab[1].V!).toBeLessThan(gabBase[1].V!);
    expect(gab[0].Pf!).toBeCloseTo(gabBase[0].Pf!, 6);
  });

  it('dnNominal en auto: el desplegable muestra «auto» aunque el Ø efectivo sea el global', () => {
    const st = crearEstadoEjemplo();
    st.mont.dn = 'auto';
    const R = compute(st, clasificar(st));
    const gab = filasGabinete(R.edif, R.gab);
    expect(gab.slice(0, 3).map((g) => g.dnNominal)).toEqual(['auto', 'auto', 'auto']);
    /* El Ø efectivo del cálculo no cambia: sigue resuelto (≥4″ por norma/mínimo). */
    expect(gab.slice(0, 3).every((g) => g.dnUsado && g.dnUsado !== 'auto')).toBe(true);
  });

  it('cambio de sección sin salida intermedia: descompone solo en el cambio real, sin salida ficticia', () => {
    const st = crearEstadoEjemplo();
    st.pisos.rows.find((r) => r.nombre === 'P2')!.salida = 'Ninguna';
    st.seccionesMontante = [
      { planId: 'A', piso: 'P3', material: 'Acero SCH 10', dnNominal: '4"', modo: 'manual' },
      { planId: 'A', piso: 'P2', material: 'Acero SCH 10', dnNominal: '6"', modo: 'manual' },
      { planId: 'A', piso: 'P1', material: 'Acero SCH 10', dnNominal: '6"', modo: 'manual' },
    ];
    const R = compute(st, clasificar(st));
    const gab = filasGabinete(R.edif, R.gab);
    expect(gab.map((g) => `${g.desde}->${g.hasta}`)).toEqual([
      'Gab P3->Cambio P2',
      'Cambio P2->Gab P1',
      'Gab P1->Base',
      'Base->CB',
    ]);
    expect(gab.slice(0, 3).map((g) => g.dnUsado)).toEqual(['4"', '6"', '6"']);
    expect(gab[0].salida).toBe(true);
    expect(gab[1].salida).toBe(false); /* el nudo de cambio no descarga */
    cerca(gab[1].Q!, 250, 0.01); /* el caudal se conserva a través del cambio */
    cerca(gab[0].L! + gab[1].L!, 12.2, 0.01);
  });

  it('Leq manual por identidad física: aplica al tramo, sobrevive reordenar pisos y restaura a auto', () => {
    const st = crearEstadoEjemplo();
    const R0 = compute(st, clasificar(st));
    const clave = R0.edif.gabRows[0].rutaId!;
    expect(clave).toBeTruthy();
    st.ajustesLeqRuta = { [clave]: 10 };
    const gab = filasGabinete(R0.edif, R0.gab);
    const R = compute(st, clasificar(st));
    const conManual = filasGabinete(R.edif, R.gab);
    expect(conManual[0].rutaId).toBe(clave);
    expect(conManual[0].LeqManual).toBe(10);
    expect(conManual[0].LeqAuto).toBe(0);
    cerca(conManual[0].Leq!, 10, 0.01);
    cerca(conManual[0].Ltotal!, 16.1, 0.01);
    expect(conManual[0].Pf!).toBeGreaterThan(gab[0].Pf!);
    expect(conManual[3].Pfin!).toBeGreaterThan(gab[3].Pfin!);
    expect(conManual[1].LeqManual).toBeNull();

    /* Reordenar las filas de pisos NO mueve el ajuste a otro tramo. */
    st.pisos.rows.reverse();
    const R2 = compute(st, clasificar(st));
    const reorden = filasGabinete(R2.edif, R2.gab);
    expect(reorden.find((g) => g.rutaId === clave)?.LeqManual).toBe(10);
    expect(reorden.filter((g) => g.LeqManual !== null)).toHaveLength(1);

    /* Una clave sin tramo vivo queda desvinculada: no salta a ningún tramo. */
    st.pisos.rows.reverse();
    st.ajustesLeqRuta = { 'M1|gab:NOPE->gab:P2': 10 };
    const R3 = compute(st, clasificar(st));
    expect(filasGabinete(R3.edif, R3.gab).every((g) => g.LeqManual === null)).toBe(true);

    /* Restaurar auto = quitar la clave. */
    delete st.ajustesLeqRuta['M1|gab:NOPE->gab:P2'];
    const R4 = compute(st, clasificar(st));
    cerca(filasGabinete(R4.edif, R4.gab)[0].Leq!, 0, 0.01);
  });

  it('Leq manual 0 en Base→CB (fila persistida del cuarto): sustituye los 34,53 m y conserva la auto', () => {
    const st = crearEstadoEjemplo();
    st.mont.cuarto[0].leqManual = 0;
    const R = compute(st, clasificar(st));
    const gab = filasGabinete(R.edif, R.gab);
    expect(gab[3].LeqManual).toBe(0);
    cerca(gab[3].Leq!, 0, 0.01);
    cerca(gab[3].LeqAuto!, 34.53, 0.05);
    /* Queda solo la fricción de los 3 m físicos: 120,64 (fin previo) + ≈0,54. */
    cerca(gab[3].Pfin!, 121.18, 0.05);
  });

  it('piso con salida pero sin NPT: fila incompleta visible, no desaparece', () => {
    const st = crearEstadoEjemplo();
    st.pisos.rows.find((r) => r.nombre === 'P2')!.npt = '';
    const R = compute(st, clasificar(st));
    const gab = filasGabinete(R.edif, R.gab);
    const sinCota = gab.find((g) => g.desde === 'Gab P2');
    expect(sinCota).toBeTruthy();
    expect(sinCota!.hasta).toBe('Sin cota');
    expect(sinCota!.estado).toBe('Incompleto');
    expect(sinCota!.err).toContain('longitud');
    expect(R.gab?.valid).toBe(false);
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
  it('filasDemandasBrida: D1 411,2 gpm y D2 500,0 gpm con sus presiones en columnas', () => {
    const { R } = ejemploCalculado();
    const [d1, d2] = filasDemandasBrida(R.bomba);
    expect(d1.l).toBe('D1 rociadores + mangueras');
    expect(d1.Q).toBe('411,2');
    expect(d1.P).toBe('70,2');
    expect(d2.l).toBe('D2 montantes');
    expect(d2.Q).toBe('500,0');
    expect(d2.aplica).toBe(true);
  });

  it('filasDemandasBrida: sin D2 la fila es «No aplica»', () => {
    const { R } = ejemploCalculado();
    const b = { ...R.bomba, D2: null };
    expect(filasDemandasBrida(b)[1].aplica).toBe(false);
    expect(filasDemandasBrida(b)[1].Q).toBe('No aplica');
  });

  it('kvSeleccion: 500 gpm @ 141 psi, motor 75 HP y filas destacadas del HTML', () => {
    const { st, R } = ejemploCalculado();
    const sel = kvSeleccion(R.bomba, st.bomba.qrManual, st.bomba.margen);
    const m = new Map(sel.map((k) => [k.l, k]));
    expect(m.get('Caudal nominal')!.v).toBe('500');
    expect(m.get('Caudal nominal')!.nota).toBe('Tamaño estándar NFPA 20');
    expect(m.get('Presión neta nominal')!.v).toBe('141');
    expect(m.get('Presión neta nominal')!.nota).toContain('10 %');
    expect(m.get('Motor comercial mínimo')!.v).toBe('75,0');
    expect(m.get('Presión a caudal cero (churn)')!.v).toBe('169,2');
    expect(m.get('Succión / descarga mínimas')!.v).toBe('5" / 5"');
    /* selTable del HTML: sin fila «Piso que gobierna»; caudal, presión neta y motor en hl. */
    expect(m.has('Piso que gobierna')).toBe(false);
    expect(m.get('Caudal nominal')!.hl).toBe(true);
    expect(m.get('Presión neta nominal')!.hl).toBe(true);
    expect(m.get('Motor comercial mínimo')!.hl).toBe(true);
  });

  it('filasCuartoBomba: la brida exige 69,8 psi (D1) y 127,4 psi (D2)', () => {
    const { R } = ejemploCalculado();
    const cb = filasCuartoBomba(R.edif, R.gab);
    const m = new Map(cb.map((k) => [k.l, k]));
    expect(m.get('Presión exigida en la brida (CB)')!.d1).toBe('69,8');
    expect(m.get('Presión exigida en la brida (CB)')!.d2).toBe('127,4');
    expect(m.get('Presión exigida en la brida (CB)')!.hl).toBe(true);
    expect(m.get('Caudal')!.d1).toBe('311,2');
    expect(m.get('Caudal')!.d2).toBe('500,0');
    /* El cuarto trae accesorios: Leq 34,53 m en D2. */
    expect(m.get('Ø usado · Leq accesorios')!.d2).toContain('34,53');
    expect(m.get('Ø usado · Leq accesorios')!.u).toBe('');
  });

  it('kvSuccion / kvJockey / kvTanque: NPSH 7.2, jockey 170/160/155 y tanque 56.8 m³', () => {
    const { st, R } = ejemploCalculado();
    const suc = kvSuccion(R.bomba, st.bomba.npshr, st.bomba.margenNpsh);
    const m = new Map(suc.map((k) => [k.l, k]));
    cerca(parseFloat(m.get('NPSH disponible')!.v.replace(',', '.')), 7.2, 0.05);
    expect(m.get('NPSH disponible')!.nota).toContain('3,5');
    expect(m.get('NPSH disponible')!.hl).toBe(true);
    expect(m.get('Velocidad en succión al 150 %')!.nota).toBe('≤ 4,57 m/s');
    const jk = kvJockey(R.bomba);
    expect(jk.map((k) => k.v)).toEqual(['170', '160', '155']);
    expect(jk[2].hl).toBe(true);
    const tq = kvTanque(R.tanque);
    /* tqTable del HTML: 3 filas exactas (rociadores, montantes y útil destacado). */
    expect(tq.map((k) => k.l)).toEqual([
      'Volumen rociadores + mangueras',
      'Volumen montantes',
      'Volumen útil del tanque',
    ]);
    expect(tq[2].v).toBe('56,8');
    expect(tq[2].nota).toBe('Mayor de los dos + reserva');
    expect(tq[2].hl).toBe(true);
    expect(tq[1].nota).toBe('30 min');
  });
});
