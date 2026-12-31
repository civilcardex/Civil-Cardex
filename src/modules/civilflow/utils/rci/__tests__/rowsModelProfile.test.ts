/**
 * Perfil de presiones y siembra inicial del modelo de filas RCI (Red Contra Incendio),
 * contra el «ejemplo de verificación» del motor: si estos números se rompen, el perfil y
 * los amarillos del proyecto nuevo se desviaron. Tolerancias ±0.05 (±0.5 en presiones
 * grandes). Escindido de rowsModel.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { compute, clasificar } from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import { extraerGris } from '../extract.ts';
import { sembrarRci } from '../RCIRowsModel.ts';
import { accionPerfil, filasPerfilPiso } from '../RCIRowsModel2.ts';
import { cerca, ejemploRows } from './rowsModelTestHelpers.ts';

const { R } = ejemploRows();

describe('sembrarRci · amarillos del proyecto nuevo', () => {
  it('estado recién extraído: riesgo VACÍO (ped. usuario 2026-11-20) y húmedo de referencia; numéricos/booleanos VACÍOS y cada piso apuntando a la red de su plano', () => {
    const gris = extraerGris([
      { planId: 'p1', label: 'P1', npt: 0, doc: null },
      { planId: 'p2', label: 'P2', npt: 6.1, doc: null },
    ]);
    const est = sembrarRci(gris.estado, 'Torre Norte');
    expect(est.meta.proyecto).toBe('Torre Norte');
    expect(est.clas.riesgo).toBe('');
    expect(est.clas.sistema).toBe(''); // ped. usuario 2026-11-20: celdas vacías por defecto
    /* Numéricos y booleanos VACÍOS por defecto (ped. usuario) — el motor resuelve sus
       defaults de norma al calcular. */
    expect(est.clas.htecho).toBe('');
    expect(est.roc.K).toBe('');
    expect(est.roc.S).toBe('');
    expect(est.local.exigeRoc).toBe('');
    expect(est.tub.Vmax).toBe('');
    expect(est.mang.duracion).toBe('');
    expect(est.sp.clase).toBe(''); // ped. usuario 2026-11-20: celdas vacías por defecto
    /* El cuarto de bombas nace con el tramo Base→CB de referencia (siempre existe); los
       criterios por piso siguen sin sembrarse (nada fabricado). */
    expect(est.mont.cuarto).toHaveLength(1);
    expect(est.mont.cuarto[0]).toMatchObject({ ni: 'Base', nf: 'CB' });
    expect(est.pisos.rows.map((r) => r.riesgo)).toEqual(['', '']);
    expect(est.pisos.rows.map((r) => r.planta)).toEqual(['p1', 'p2']);
    /* K por piso nace en 5,6 gpm/psi½ (valor inicial editable, ped. usuario 2026-12-03);
       la global del proyecto sigue vacía. */
    expect(est.pisos.rows.map((r) => r.K)).toEqual([5.6, 5.6]);
    /* Salida GRIS del extractor: 'Ninguna' sin gabinetes dibujados. */
    expect(est.pisos.rows.map((r) => r.salida)).toEqual(['Ninguna', 'Ninguna']);
  });

  it('salida sin decidir se propone por clase; la ya definida (incl. Ninguna manual) no se resiembra', () => {
    const est = ejemploVerificacion();
    est.sp.clase = 'Clase II';
    est.pisos.rows[0].salida = '';
    est.pisos.rows[1].salida = 'Ninguna';
    est.pisos.rows[2].salida = '2½"';
    const sembrado = sembrarRci(est, 'X');
    expect(sembrado.pisos.rows.map((r) => r.salida)).toEqual(['1½"', 'Ninguna', '2½"']);
    /* Sin montantes ni gabinetes la propuesta es Ninguna aunque haya clase. */
    const sinMont = ejemploVerificacion();
    sinMont.montantes = [];
    sinMont.gabinetes = [];
    sinMont.sp.clase = 'Clase III';
    sinMont.pisos.rows.forEach((r) => (r.salida = ''));
    expect(sembrarRci(sinMont, 'X').pisos.rows.map((r) => r.salida)).toEqual([
      'Ninguna',
      'Ninguna',
      'Ninguna',
    ]);
  });

  it('es idempotente y jamás pisa lo digitado (ni el riesgo "Sin rociadores")', () => {
    const gris = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc: null }]);
    const est1 = sembrarRci(gris.estado, 'T');
    est1.pisos.rows[0].riesgo = 'Sin rociadores';
    est1.roc.K = 8.0;
    const est2 = sembrarRci(est1, 'T');
    expect(est2).toBe(est1);
    expect(est2.pisos.rows[0].riesgo).toBe('Sin rociadores');
    expect(est2.roc.K).toBe(8.0);
  });

  it('VRP: migra estados legados a L/D 83 una vez; respeta el método y valor elegidos', () => {
    const est = ejemploVerificacion();
    est.esp = est.esp.map((e) => (e.cod === 'VRP' ? { ...e, modo: 'dp', valor: '', qref: '' } : e));
    const migrado = sembrarRci(est, 'X').esp.find((e) => e.cod === 'VRP')!;
    expect([migrado.modo, migrado.valor]).toEqual(['LD', 83]);
    /* Idempotente: la segunda carga no vuelve a cambiar nada. */
    const otra = sembrarRci(sembrarRci(est, 'X'), 'X').esp.find((e) => e.cod === 'VRP')!;
    expect([otra.modo, otra.valor]).toEqual(['LD', 83]);

    const victaulic = ejemploVerificacion();
    victaulic.esp = victaulic.esp.map((e) =>
      e.cod === 'VRP' ? { ...e, modo: 'tablaVictaulic', valor: '' } : e,
    );
    expect(sembrarRci(victaulic, 'X').esp.find((e) => e.cod === 'VRP')!.modo).toBe('LD');

    /* Elección del usuario con valor propio: NO se re-selecciona nada (bug corregido). */
    const propio = ejemploVerificacion();
    propio.esp = propio.esp.map((e) =>
      e.cod === 'VRP' ? { ...e, modo: 'dp', valor: 5, qref: 500 } : e,
    );
    const respetado = sembrarRci(propio, 'X').esp.find((e) => e.cod === 'VRP')!;
    expect([respetado.modo, respetado.valor, respetado.qref]).toEqual(['dp', 5, 500]);
    /* Leq fija vacía: es una elección, no se migra a L/D. */
    const leqVacia = ejemploVerificacion();
    leqVacia.esp = leqVacia.esp.map((e) =>
      e.cod === 'VRP' ? { ...e, modo: 'Leq', valor: '' } : e,
    );
    expect(sembrarRci(leqVacia, 'X').esp.find((e) => e.cod === 'VRP')!.modo).toBe('Leq');
  });

  it('el ejemplo de verificación ya viene sembrado: no cambia', () => {
    const est = sembrarRci(ejemploVerificacion(), 'Otro nombre');
    expect(est.meta.proyecto).toBe('Ejemplo de verificación – edificio de oficinas de 3 pisos');
    expect(est.bomba.altitud).toBe(959);
    expect(est.mont.cuarto).toEqual(ejemploVerificacion().mont.cuarto);
    expect(est.pisos.rows.map((r) => r.planta)).toEqual(['A', 'A', 'A']);
  });
});

describe('rowsModelRci2 · perfil de presiones (perfilTable + perfilSide)', () => {
  it('filas por piso de arriba a abajo: P3 gobierna, P1 tiene la estática más alta (≈170.6)', () => {
    const per = filasPerfilPiso(R.edif);
    expect(per.map((f) => f.nombre)).toEqual(['P3', 'P2', 'P1']);
    expect(per.map((f) => f.gobierna)).toEqual([true, false, false]);
    expect(per.map((f) => f.tId)).toEqual(['T1', 'T1', 'T1']);
    cerca(per[0].Pst!, 153.29, 0.5);
    cerca(per[1].Pst!, 161.95, 0.5);
    cerca(per[2].Pst!, 170.62, 0.5);
    cerca(per[0].zT!, 14.7);
    cerca(per[2].zS!, 1.2);
    cerca(per[0].Q!, 311.17);
    cerca(per[0].Preq!, 45.08, 0.5);
  });

  it('los 3 pisos con salida 2½" + 1½" piden válvula reguladora (residual 1½" > 100) y sin VRP', () => {
    const per = filasPerfilPiso(R.edif);
    for (const f of per) {
      expect(f.reg).toBe(true);
      expect(f.regFalta).toBe(false);
      expect(f.regRes).toBe(true);
      expect(f.regEst).toBe(false);
      expect(f.res15!).toBeGreaterThan(100);
      expect(f.vrp).toBe(false);
      expect(f.vrpFalta).toBe(false);
      expect(f.vrpSet).toBe(51);
      expect(f.okH).toBe(true);
    }
    cerca(per[0].res15!, 152.21, 0.5);
    cerca(per[2].res15!, 169.66, 0.5);
    const chips = accionPerfil(per[2], R.edif.Pc || 175);
    expect(chips.some((c) => c.c === 'OK' && c.txt === 'Válvula reguladora incluida (Auto)')).toBe(
      true,
    );
    expect(chips.some((c) => c.txt === 'Holgura insuficiente')).toBe(false);
    /* «Gobierna» NO es acción (HTML): se marca en la celda del Piso, no en Acción. */
    expect(accionPerfil(per[0]).some((c) => c.txt === 'Gobierna la bomba')).toBe(false);
  });

  it('chip de VRP: incluida con su pérdida y pendiente cuando falta el dato (nunca 0)', () => {
    const sinDato = ejemploVerificacion();
    sinDato.tub.Pcomp = 165;
    sinDato.esp = sinDato.esp.map((e) =>
      e.cod === 'VRP' ? { ...e, modo: 'dp', valor: '', qref: '' } : e,
    );
    const per1 = filasPerfilPiso(compute(sinDato, clasificar(sinDato)).edif);
    const p1 = per1.find((f) => f.nombre === 'P1')!;
    expect(
      accionPerfil(p1, 165).some((c) => c.c === 'PENDIENTE' && c.txt.includes('falta su pérdida')),
    ).toBe(true);

    const conTabla = ejemploVerificacion();
    conTabla.tub.Pcomp = 165;
    conTabla.esp = conTabla.esp.map((e) =>
      e.cod === 'VRP' ? { ...e, modo: 'tablaVictaulic' } : e,
    );
    const per2 = filasPerfilPiso(compute(conTabla, clasificar(conTabla)).edif);
    const p1b = per2.find((f) => f.nombre === 'P1')!;
    const chips = accionPerfil(p1b, 165);
    expect(accionPerfil({ ...p1b, vrpDp: 0.04986 }).some((c) => c.txt.includes('0,050 psi'))).toBe(
      true,
    );
    const velAlta = accionPerfil({ ...p1b, velocidadAlta: true });
    expect(
      velAlta.some(
        (c) =>
          c.c === 'NO' &&
          c.etiqueta === 'VRP incluida - Velocidad alta' &&
          c.txt.includes('Velocidad alta'),
      ),
    ).toBe(true);
    expect(accionPerfil({ ...p1b, vrpMargen: null }).some((c) => c.c === 'PENDIENTE')).toBe(true);
    expect(chips.some((c) => c.c === 'OK' && c.txt.startsWith('VRP incluida'))).toBe(true);
    expect(chips.some((c) => c.c === 'OK' && c.txt.includes('pérdida'))).toBe(true);
  });

  it('succión sin material/diámetro (proyecto viejo): el motor cae al defecto y rellena disponible/holgura/estática', () => {
    /* Ped. usuario: Disp./Holg./Est. en «—» con Q/Req llenos — el diámetro interior NaN
     * quebraba TODA la curva de la bomba. */
    const est = ejemploVerificacion();
    est.bomba.matSuc = '';
    est.bomba.dnSuc = '';
    const R2 = compute(est, clasificar(est));
    const per = filasPerfilPiso(R2.edif);
    for (const f of per) {
      expect(Number.isFinite(f.disp!)).toBe(true);
      expect(Number.isFinite(f.holg!)).toBe(true);
      expect(Number.isFinite(f.Pst!)).toBe(true);
    }
    expect(per[0].gobierna).toBe(true);
  });

  it('sin red la fila queda pendiente: chip PENDIENTE y línea "tipología … sin red"', () => {
    const est2 = ejemploVerificacion();
    delete est2.redes.A;
    const tips2 = clasificar(est2);
    const R2 = compute(est2, tips2);
    const per = filasPerfilPiso(R2.edif);
    expect(per.every((f) => !f.conRes)).toBe(true);
    expect(accionPerfil(per[0])[0]).toEqual({ c: 'PENDIENTE', txt: 'Red pendiente' });
  });
});
