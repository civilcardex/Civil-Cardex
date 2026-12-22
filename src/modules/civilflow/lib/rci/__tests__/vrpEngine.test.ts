/**
 * Integración de la VRP (Válvula Reductora de Presión) de derivación con el motor completo:
 * la pieza se decide por piso, se cuenta UNA vez en la ruta del piso, no entra en la demanda
 * de montantes (D2) y desaparece al volver bajo el límite sin acumularse entre cálculos.
 * Se apoya en el «ejemplo de verificación» del HTML (Pst de P1 ≈ 170,62 psi con límite 175).
 */
import { describe, expect, it } from 'vitest';
import { compute, clasificar, type PipeCalc } from '../index';
import { ejemploVerificacion } from '../example';
import { ESP_DEF } from '../tables';

/** Estado del ejemplo con el límite de componentes (Pc) y, opcionalmente, el modo de la VRP. */
function estado(Pc: number, modoVrp?: string) {
  const st = ejemploVerificacion();
  st.tub.Pcomp = Pc;
  if (modoVrp) st.esp = ESP_DEF().map((e) => (e.cod === 'VRP' ? { ...e, modo: modoVrp } : e));
  return st;
}

const corre = (st: ReturnType<typeof estado>) => compute(st, clasificar(st));

/** Piso por nombre en el perfil. */
const piso = (R: ReturnType<typeof corre>, nombre: string) =>
  R.edif.pf.find((o) => o.f.nombre === nombre)!;

describe('VRP de derivación · decisión por piso', () => {
  it('el límite es estricto: igual a la estática no añade VRP; 0,01 psi menos sí', () => {
    const Pst = piso(corre(ejemploVerificacion()), 'P1').Pst!;
    const igual = corre(estado(Pst));
    expect(igual.edif.pf.every((o) => !o.vrp)).toBe(true);
    const menor = corre(estado(Pst - 0.01));
    expect(menor.edif.pf.some((o) => o.vrp)).toBe(true);
  });

  it('dos pisos de la misma tipología y solo uno sobre el límite → UNA VRP', () => {
    /* P2 ≈ 161,95 psi y P1 ≈ 170,62: el límite 165 solo lo supera P1. Sin ficha (dp vacío)
     * para que la VRP no altere la selección de la bomba y el caso quede determinista. */
    const st = estado(165);
    st.esp = ESP_DEF().map((e) =>
      e.cod === 'VRP' ? { ...e, modo: 'dp', valor: '', qref: '' } : e,
    );
    const R = corre(st);
    expect(R.edif.pf.filter((o) => o.vrp).map((o) => o.f.nombre)).toEqual(['P1']);
  });

  it('marcada «No» cuando se requiere: incumplimiento, no silencio', () => {
    const st = estado(165);
    st.pisos.rows.find((r) => r.nombre === 'P1')!.vrp = 'No';
    const R = corre(st);
    expect(piso(R, 'P1').vrpFalta).toBe(true);
    expect(piso(R, 'P1').vrp).toBe(false);
    const chk = R.checks.find((c) => c.lab.includes('Presión estática en las derivaciones'))!;
    expect(chk.st).toBe('NO CUMPLE');
  });

  it('sin datos de pérdida: pendiente, nunca pérdida 0', () => {
    const st = estado(165);
    st.esp = ESP_DEF().map((e) =>
      e.cod === 'VRP' ? { ...e, modo: 'dp', valor: '', qref: '' } : e,
    );
    const R = corre(st);
    const o = piso(R, 'P1');
    expect(o.vrp).toBe(true);
    expect(o.vrpLeq).toBeNull();
    expect(o.vrpPendiente).toBeTruthy();
    expect(o.rows![0].leqVrp).toBeUndefined();
    const chk = R.checks.find((c) => c.lab.includes('Presión estática en las derivaciones'))!;
    expect(chk.st).toBe('PENDIENTE');
  });

  it('piso solo de mangueras (sin rociadores): no crea derivación ficticia', () => {
    const st = estado(165);
    st.pisos.rows.find((r) => r.nombre === 'P1')!.riesgo = 'Sin rociadores';
    const R = corre(st);
    expect(piso(R, 'P1').vrp).toBe(false);
    expect(piso(R, 'P1').vrpFalta).toBe(false);
  });
});

describe('VRP de derivación · pérdida Victaulic y no duplicación', () => {
  it('L/D por defecto (83) resuelve la pérdida: no queda pendiente', () => {
    const R = corre(estado(165));
    const o = piso(R, 'P1');
    expect(o.vrp).toBe(true);
    expect(o.vrpPendiente).toBeNull();
    expect(o.vrpLeq).toBeGreaterThan(0);
    expect(o.vrpDp).toBeGreaterThan(0);
    expect(o.rows![0].leqVrp).toBeCloseTo(o.vrpLeq!, 9);
  });

  it('4" en acero: Leq 9 m sumados una vez; D2 (montantes) no la atraviesa', () => {
    const base = corre(estado(400));
    const R = corre(estado(165, 'tablaVictaulic'));
    const o = piso(R, 'P1');
    expect(o.vrpLeq).toBe(9);
    const fila = o.res!.rows[0] as PipeCalc;
    expect(fila.leqVrp).toBe(9);
    expect(fila.leq).toBeCloseTo(fila.leqAuto, 9);
    const baseFila = piso(base, 'P1').res!.rows[0] as PipeCalc;
    /* Una sola vez: el automático sube exactamente 9 m, no 18. */
    expect(fila.leqAuto - baseFila.leqAuto).toBeCloseTo(9, 9);
    expect(o.vrpDp).toBeGreaterThan(0);
    expect(o.vrpMargen).not.toBeNull();
    /* D2 nace del montante, no de la derivación del piso: su presión pedida no cambia. */
    expect(R.bomba.D2!.Pdes).toBeCloseTo(base.bomba.D2!.Pdes, 9);
  });

  it('volver bajo el límite retira el aporte automático; tres cálculos seguidos no acumulan', () => {
    const st = estado(165, 'tablaVictaulic');
    const leqs: (number | null)[] = [];
    for (let i = 0; i < 3; i++) leqs.push(piso(corre(st), 'P1').vrpLeq ?? null);
    expect(leqs).toEqual([9, 9, 9]);
    st.tub.Pcomp = 400;
    const sin = corre(st);
    expect(sin.edif.pf.every((o) => !o.vrp && o.rows![0].leqVrp === undefined)).toBe(true);
    st.tub.Pcomp = 165;
    expect(piso(corre(st), 'P1').vrpLeq).toBe(9);
  });
});

describe('Válvula reguladora de manguera · salida efectiva del piso', () => {
  it('Clase I con salida de 2½": no exige reguladora; con 1½" manual sí la evalúa', () => {
    const st = ejemploVerificacion();
    st.sp.clase = 'Clase I';
    st.pisos.rows.forEach((r) => (r.salida = '2½"'));
    const R = corre(st);
    expect(R.edif.pf.every((o) => !o.regRes)).toBe(true);
    expect(R.edif.pf.every((o) => !o.reg)).toBe(true);

    const st2 = ejemploVerificacion();
    st2.sp.clase = 'Clase I';
    st2.pisos.rows.forEach((r) => (r.salida = '2½"'));
    st2.pisos.rows.find((r) => r.nombre === 'P1')!.salida = '1½"';
    const R2 = corre(st2);
    expect(piso(R2, 'P1').regRes).toBe(true);
  });
});
