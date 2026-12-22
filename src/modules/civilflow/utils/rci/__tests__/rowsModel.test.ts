/**
 * Test del modelo de filas de la UI RCI (Red Contra Incendio) contra el «ejemplo de
 * verificación» del motor (mismo contrato que rciEngine.test): si estos números se rompen, la
 * tabla que ve el diseñador se desvió del motor. Tolerancias ±0.05 (±0.5 en presiones grandes).
 * Los escenarios de nudos y de perfil/siembra viven en rowsModelNodes.test.ts y
 * rowsModelProfile.test.ts. Gabinetes y bomba/tanque viven en rowsModelEquipment.test.ts.
 * Cada prueba crea su entrada desde rowsModelFixtures.ts: sin estado compartido por mutación.
 */
import { describe, expect, it } from 'vitest';
import { compute, clasificar } from '../../../lib/rci/index.ts';
import { extraerGris } from '../extract.ts';
import {
  desgloseDeTramo,
  filasRamales,
  filasTipologias,
  filasTramos,
  filasVerificaciones,
  grupoDeCheck,
  kvRociadorCobertura,
  kvRociadorDiseno,
  kvSiamesa,
  resumenTipologias,
  sembrarRci,
} from '../RCIRowsModel.ts';
import {
  datosRectangulo,
  inchOf,
  RUTA_DE,
  rangoTipologia,
  sismoConteo,
  stripDerivacion,
  SUBS_POR_TAB,
} from '../RCIRowsModelExtras.ts';
import { cerca } from './rowsModelTestHelpers.ts';
import { crearDocumentoPlantaRci, crearEstadoEjemplo } from './rowsModelFixtures.ts';

/** Ejemplo de verificación (entrada literal) ya clasificado y calculado, nuevo por prueba. */
function ejemploCalculado() {
  const st = crearEstadoEjemplo();
  const tips = clasificar(st);
  const R = compute(st, tips);
  return { st, tips, R };
}

describe('rowsModel · tablas del piso activo contra el ejemplo de verificación', () => {
  it('ramales: R1 cierra con 87.87 gpm @ 19.70 psi y R2 se equilibra a la presión del nudo A', () => {
    const { st, R } = ejemploCalculado();
    /* Doctrine: fluyen todos los dibujados (16), no solo los del área de diseño (7). */
    const filas = filasRamales(st.redes.A, R.red);
    expect(filas.map((f) => f.nombre)).toEqual(['R2', 'R1', 'R3']);
    const porNombre = new Map(filas.map((f) => [f.nombre, f]));
    const r1 = porNombre.get('R1')!;
    cerca(r1.Q, 87.87);
    cerca(r1.P, 19.7);
    cerca(r1.brazo, 5);
    expect(r1.ok).toBe(true);
    expect(r1.dnUsado).toBe('1 1/2"');
    const r2 = porNombre.get('R2')!;
    cerca(r2.Q, 87.87);
    cerca(r2.P, 13.84);
    cerca(r2.Peq, 19.7);
    expect(r2.auto).toBe(true);
  });

  it('tramos: T2 con desglose 1.92 planta + 2.80 bajada; la derivación C queda en 311.17 @ 45.08', () => {
    const { st, R } = ejemploCalculado();
    const filas = filasTramos(st.redes.A, R.red, 5.3, 2.5);
    expect(filas.map((f) => f.nombre)).toEqual(['T1', 'T2']);
    const t1 = filas[0];
    cerca(t1.L, 3.87);
    expect(t1.iniDibujo).toBe(''); // sin texto definido por el usuario → la tabla pinta '—'
    cerca(t1.desgPlanta!, 3.87);
    expect(t1.desgBajada).toBeNull();
    const t2 = filas[1];
    cerca(t2.L, 4.72);
    cerca(t2.desgPlanta!, 1.92);
    cerca(t2.desgBajada!, 2.8);
    cerca(t2.Q, 311.17);
    cerca(t2.Pfin, 45.08, 0.5);
    cerca(t2.Pe, 3.98);
    expect(t2.dnUsado).toBe('2 1/2"');
    cerca(t2.V, 5.58);
    expect(t2.ok).toBe(true);
  });

  it('desgloseDeTramo: manda lo que el extractor escribió (desgPlanta/desgBajada) si viene', () => {
    const d = desgloseDeTramo({ L: 9.99, desgPlanta: 7.19, desgBajada: 2.8 }, true, 5.3, 2.5);
    expect(d).toEqual({ planta: 7.19, bajada: 2.8 });
    const fuera = desgloseDeTramo({ L: 3.5 }, false, 5.3, 2.5);
    expect(fuera).toEqual({ planta: 3.5, bajada: null });
  });

  it('criterios de rociadores: área de diseño 1066.24 ft², 7 rociadores y remoto 16.34 @ 8.51', () => {
    const { R } = ejemploCalculado();
    const diseno = kvRociadorDiseno(R.roc, R.roc.hz.qr ? 'Sí' : 'No', 'Húmedo');
    const porL = new Map(diseno.map((k) => [k.l, k]));
    expect(porL.get('Área de diseño adoptada')!.v).toContain('1.066,2');
    expect(porL.get('Reducción por rociadores QR')!.v).toContain('28,9');
    const cob = kvRociadorCobertura(R.roc, R.Nop);
    const porC = new Map(cob.map((k) => [k.l, k]));
    expect(cob).toHaveLength(9); // sin «Distancia máxima a muro»: se verifica en el dibujo
    expect(porC.has('Distancia máxima a muro')).toBe(false);
    expect(porC.get('Rociadores requeridos en el área')!.v).toBe('7');
    expect(porC.get('Rociadores requeridos en el área')!.nota).toContain('16 con flujo');
    expect(porC.get('Caudal mínimo del rociador más remoto')!.v).toBe('16,34');
    expect(porC.get('Presión del rociador más remoto')!.v).toBe('8,5');
  });

  it('tipologías: una T1 con los 3 pisos, representativo P3 y derivación 45.08 psi / 311.17 gpm', () => {
    const { st, tips, R } = ejemploCalculado();
    const filas = filasTipologias(st, tips);
    expect(filas.map((f) => f.nombre)).toEqual(['P3', 'P2', 'P1']);
    expect(filas.map((f) => f.esRep)).toEqual([true, false, false]);
    expect(filas.map((f) => f.tipId)).toEqual(['T1', 'T1', 'T1']);
    const res = resumenTipologias(tips, R.edif);
    expect(res).toHaveLength(1);
    /* tips.groups[0].pisos va en orden de NPT ascendente: índices [2,1,0] → P1 + P2 + P3. */
    expect(res[0].pisos).toBe('P1 + P2 + P3');
    expect(res[0].representativo).toBe('P3');
    expect(res[0].conRed).toBe(true);
    cerca(res[0].P, 45.08, 0.5);
    cerca(res[0].Q, 311.17);
  });

  it('montante y siamesa: ruta 500 gpm @ 127.36 psi y siamesa 125.1 psi', () => {
    const { R } = ejemploCalculado();
    const sia = kvSiamesa(R.sia, R.sp.Preq);
    expect(sia[0].v).toBe('125,1');
    /* Las seis filas de renderSiamesa del HTML (con unidad y referencia). */
    expect(sia.map((k) => k.l)).toEqual([
      'Presión requerida en las entradas',
      'Caudal de diseño',
      'Pérdidas por fricción',
      'Cota de la siamesa',
      'Siamesas × entradas de 2½"',
      'Letrero',
    ]);
    expect(sia[1].v).toBe('500');
    expect(sia[1].nota).toContain('psi en la salida más remota');
    expect(sia[5].v).toContain('MONTANTE');
  });
});

describe('rowsModel · verificaciones agrupadas', () => {
  it('las verificaciones del ejemplo quedan repartidas entre los grupos y todas CUMPLE', () => {
    const { R } = ejemploCalculado();
    const grupos = filasVerificaciones(R.checks);
    const total = grupos.reduce((a, g) => a + g.items.length, 0);
    expect(total).toBe(43);
    const noCumplen = grupos.flatMap((g) => g.items).filter((v) => v.st !== 'CUMPLE');
    expect(noCumplen).toEqual([]);
    /* Sin huérfanas: toda verificación cayó en un grupo del catálogo. */
    const idsGrupos = new Set(grupos.map((g) => g.id));
    for (const v of R.checks) expect(idsGrupos.has(grupoDeCheck(v))).toBe(true);
  });

  it('grupoDeCheck manda el "go" del motor: local → normativa, bomba/tanque → bomba, sia/sp → montantes', () => {
    expect(
      grupoDeCheck({
        lab: '',
        st: '',
        val: '',
        nor: '',
        guide: '',
        go: ['entradas', 'local.codLocal'],
      }),
    ).toBe('normativa');
    expect(
      grupoDeCheck({
        lab: '',
        st: '',
        val: '',
        nor: '',
        guide: '',
        go: ['entradas', 'clas.riesgo'],
      }),
    ).toBe('tipologias');
    expect(
      grupoDeCheck({ lab: '', st: '', val: '', nor: '', guide: '', go: ['pisos', 'piso:0:vrp'] }),
    ).toBe('tipologias');
    expect(
      grupoDeCheck({
        lab: '',
        st: '',
        val: '',
        nor: '',
        guide: '',
        go: ['entradas', 'bomba.margen'],
      }),
    ).toBe('bomba');
    expect(
      grupoDeCheck({ lab: '', st: '', val: '', nor: '', guide: '', go: ['entradas', 'sia.L'] }),
    ).toBe('montantes');
    expect(grupoDeCheck({ lab: '', st: '', val: '', nor: '', guide: '', go: ['hidraulica'] })).toBe(
      'hidraulica',
    );
    expect(grupoDeCheck({ lab: '', st: '', val: '', nor: '', guide: '', go: ['sismo'] })).toBe(
      'normativa',
    );
    expect(grupoDeCheck({ lab: '', st: '', val: '', nor: '', guide: '' })).toBe('generales');
  });

  it('la DMR se agrupa en Rociadores aunque su "go" apunte al dibujo', () => {
    expect(
      grupoDeCheck({
        lab: 'Distancia de ramales a muros ≤ DMR',
        st: 'CUMPLE',
        val: '',
        nor: '',
        guide: '',
        go: ['rociadores', 'rectangulo'],
      }),
    ).toBe('rociadores');
  });
});

describe('rowsModel · flujo completo dibujo → sembrar → compute', () => {
  it('la planta extraída, sembrada con planta = planId, computa: la red cierra en la derivación', () => {
    /* Planta mínima: T1 (planta) → T2 (a la derivación del montante), 2 ramales con rociadores. */
    const doc = crearDocumentoPlantaRci();
    const gris = extraerGris([{ planId: '9', label: 'P1', npt: 0, doc }]);
    const est = sembrarRci(gris.estado, 'Torre');
    est.clas.sistema = 'Húmedo';
    /* Numéricos VACÍOS por defecto (ped. usuario): aquí se digitan K/S/L — el conteo del
       área de diseño los necesita (los defaults de norma cubren presión/velocidad). */
    est.roc.K = 5.6;
    est.roc.S = 4.3;
    est.roc.L = 3.53;
    /* La semilla conecta el piso con la red de su plano: planta = planId = clave de la red.
       (El motor lee la planta con toUpperCase: los planIds numéricos son invariantes.) */
    expect(est.pisos.rows[0].planta).toBe('9');
    const tips = clasificar(est);
    const R2 = compute(est, tips);
    expect(R2.edif.typ.T1.pend).toBeFalsy();
    expect(R2.red?.rt?.solved).toBe(true);
    expect(R2.red?.errs).toEqual([]);
    expect(R2.Nop).toBeGreaterThan(0);
    /* La fila de ramales de la UI refleja el cálculo del motor. */
    const rams = filasRamales(est.redes['9'], R2.red);
    expect(rams.every((f) => f.ok)).toBe(true);
    expect(rams.every((f) => (f.Q ?? 0) > 0)).toBe(true);
  });

  it('planta sembrada «A» con planId real: la tipología resuelve su red y no queda «Sin red»', () => {
    /* Orig. usuario: Piso 2 completo en la tabla pero chip «Sin red» — la fila quedó con
     * planta='A' (fallback de antes de tener plano) y la red vive bajo su planId real.
     * La semilla la calienta y clasificar resuelve la planta desde el planId. */
    const est = crearEstadoEjemplo();
    const redBuena = est.redes['A'];
    delete est.redes['A'];
    est.redes['77'] = redBuena;
    for (const f of est.pisos.rows) {
      f.planta = 'A';
      (f as { planId?: string }).planId = '77';
    }
    const sembrado = sembrarRci(est, 'T');
    expect(sembrado.pisos.rows[0].planta).toBe('77');
    const tipsHealed = clasificar(sembrado);
    expect(tipsHealed.groups[0].planta).toBe('77');
    /* Y aun sin pasar por la semilla, clasificar resuelve desde el planId de la fila. */
    const tipsDirecto = clasificar(est);
    expect(tipsDirecto.groups[0].planta).toBe('77');
    /* Planta sembrada como ETIQUETA ('P2', proyectos viejos): también se cura al planId. */
    for (const f of est.pisos.rows) f.planta = 'P2';
    expect(clasificar(est).groups[0].planta).toBe('77');
    expect(sembrarRci(est, 'T').pisos.rows[0].planta).toBe('77');
  });
});

describe('rowsModelRci2 · rectángulo de fuego y sismo', () => {
  it('datosRectangulo: 11.94 × 8.29 m con 7 rociadores (3 + 3 + 1)', () => {
    const { R } = ejemploCalculado();
    const r = datosRectangulo(R.roc);
    cerca(r.Llargo, 11.94, 0.05);
    cerca(r.Acorto, 8.29, 0.05);
    cerca(r.Adis, 1066.24, 0.5);
    expect(r.Nreq).toBe(7);
    expect(r.Nramal).toBe(3);
    expect(r.Nramales).toBe(3);
    cerca(r.S, 4.3);
    cerca(r.L, 3.53);
  });

  it('inchOf: catálogo PIPES primero y parseo de strings de pulgadas después', () => {
    expect(inchOf('Acero SCH 10', '4"')).toBe(4);
    expect(inchOf('Acero SCH 40', '2 1/2"')).toBe(2.5);
    expect(inchOf('Material sin catálogo', '1 1/4"')).toBe(1.25);
    expect(inchOf('Material sin catálogo', '3/4"')).toBe(0.75);
    expect(inchOf('Acero SCH 40', 'auto')).toBeNull();
  });

  it('sismoConteo: montante 14.7 m, four = 1 (losaRestr Sí), acop = 6 y holgura de 100 mm desde 4"', () => {
    const { st, R } = ejemploCalculado();
    const k = sismoConteo(R.edif, st.pisos.rows, st.sp, st.local, st.redes)!;
    cerca(k.hM, 14.7, 0.05);
    expect(k.nPen).toBe(2);
    expect(k.losaR).toBe(true);
    expect(k.fourInt).toBe(0);
    expect(k.four).toBe(1);
    expect(k.acop).toBe(6);
    expect(k.nM).toBe(1);
    cerca(k.Lc, 3, 0.01);
    expect(k.latC).toBe(1);
    expect(k.tips).toHaveLength(1);
    const t1 = k.tips[0];
    expect(t1.id).toBe('T1');
    expect(t1.nF).toBe(3);
    expect(t1.pisos).toBe('P1, P2, P3');
    cerca(t1.Lm!, 8.59, 0.05);
    expect(t1.lat).toBe(1);
    expect(t1.lon).toBe(1);
    /* Ningún ramal llega a 2½": los 3 van con restricción. */
    expect(t1.ramG).toBe(0);
    expect(t1.restr).toBe(3);
    const h4 = k.holg[k.holg.length - 1];
    expect(h4.dn).toBe('4"');
    expect(h4.mm).toBe(100);
    expect(k.holg[0].mm).toBe(50);
  });

  it('rangoTipologia y caso losaRestr "No": fourInt pasa a 1 y four a 2', () => {
    const { st, tips, R } = ejemploCalculado();
    expect(rangoTipologia(tips.groups[0], st.pisos.rows)).toBe('P1, P2, P3');
    const localNo = { ...st.local, losaRestr: 'No' };
    const k2 = sismoConteo(R.edif, st.pisos.rows, st.sp, localNo, st.redes)!;
    expect(k2.losaR).toBe(false);
    expect(k2.fourInt).toBe(1);
    expect(k2.four).toBe(2);
    expect(k2.acop).toBe(6);
  });
});

describe('rowsModelRci2 · strip de derivación', () => {
  it('stripDerivacion: 311.17 gpm @ 45.08 psi; null sin red o con avisos', () => {
    const { R } = ejemploCalculado();
    const s = stripDerivacion(R.red);
    cerca(s!.Q, 311.17);
    cerca(s!.P, 45.08, 0.5);
    expect(stripDerivacion(null)).toBeNull();
    const est2 = crearEstadoEjemplo();
    est2.redes.A.ramales = [];
    const R2 = compute(est2, clasificar(est2));
    expect(R2.red!.errs.length).toBeGreaterThan(0);
    expect(stripDerivacion(R2.red)).toBeNull();
  });
});

describe('rowsModelRci2 · mapa de navegación (RUTA_DE + SUBS_POR_TAB)', () => {
  it('entradas: sub por prefijo del path (local/clas/tub-mang/sp-mont/sia/tanque/pisos)', () => {
    expect(RUTA_DE(['entradas', 'local.reqSismo'])).toEqual({
      tab: 'entradas',
      sub: 'normativa',
      campo: 'local.reqSismo',
    });
    expect(RUTA_DE(['entradas', 'clas.riesgo']).sub).toBe('clasificacion');
    expect(RUTA_DE(['entradas', 'tub.Vmax']).sub).toBe('tuberia');
    expect(RUTA_DE(['entradas', 'mang.duracion']).sub).toBe('tuberia');
    expect(RUTA_DE(['entradas', 'sp.diam']).sub).toBe('montantes');
    expect(RUTA_DE(['entradas', 'mont.hD']).sub).toBe('montantes');
    expect(RUTA_DE(['entradas', 'sia.L']).sub).toBe('siamesa');
    expect(RUTA_DE(['entradas', 'tanque.vextra']).sub).toBe('tanque');
    expect(RUTA_DE(['entradas', 'pisos.zBomba']).sub).toBe('seleccion');
  });

  it('bomba: seleccion (margen/fchurn…), succion (zFondo/npshr…) y jockey (qjockey)', () => {
    expect(RUTA_DE(['entradas', 'bomba.margen']).sub).toBe('seleccion');
    expect(RUTA_DE(['entradas', 'bomba.qrManual']).sub).toBe('seleccion');
    expect(RUTA_DE(['entradas', 'bomba.fchurn']).sub).toBe('seleccion');
    expect(RUTA_DE(['entradas', 'bomba.zFondo']).sub).toBe('succion');
    expect(RUTA_DE(['entradas', 'bomba.hmin']).sub).toBe('succion');
    expect(RUTA_DE(['entradas', 'bomba.npshr']).sub).toBe('succion');
    expect(RUTA_DE(['entradas', 'bomba.qjockey'])).toEqual({
      tab: 'entradas',
      sub: 'jockey',
      campo: 'bomba.qjockey',
    });
  });

  it('las demás pestañas: rociadores/pisos/hidraulica/gabinetes/perfil/bomba/sismo/verificaciones', () => {
    expect(RUTA_DE(['rociadores', 'roc.S']).sub).toBe('datos');
    expect(RUTA_DE(['rociadores', 'clas.qr']).sub).toBe('datos');
    expect(RUTA_DE(['rociadores']).sub).toBe('criterios');
    expect(RUTA_DE(['pisos', 'piso:0:vrp'])).toEqual({
      tab: 'tipologias',
      sub: 'pisos',
      campo: 'piso:0:vrp',
    });
    expect(RUTA_DE(['tipologias', 'pisos'])).toEqual({ tab: 'tipologias', sub: 'pisos' });
    expect(RUTA_DE(['hidraulica'])).toEqual({ tab: 'hidraulica', sub: 'ramales' });
    expect(RUTA_DE(['hidraulica', '', 'tramos']).sub).toBe('tramos');
    expect(RUTA_DE(['gabinetes'])).toEqual({ tab: 'gabinetes', sub: 'ruta' });
    expect(RUTA_DE(['perfil'])).toEqual({ tab: 'perfil', sub: 'grafico' });
    expect(RUTA_DE(['bomba'])).toEqual({ tab: 'bomba', sub: 'demanda' });
    expect(RUTA_DE(['sismo'])).toEqual({ tab: 'verificaciones', sub: 'todas' });
    expect(RUTA_DE([])).toEqual({ tab: 'verificaciones', sub: 'todas' });
  });

  it('los go reales del ejemplo caen todos en una sub-pestaña del mapa (sin huérfanas)', () => {
    const { R } = ejemploCalculado();
    const subs = new Set(Object.keys(SUBS_POR_TAB));
    const subIds = new Map(
      Object.entries(SUBS_POR_TAB).map(([t, ss]) => [t, new Set(ss.map((s) => s.id))]),
    );
    for (const v of R.checks) {
      const r = RUTA_DE(v.go || []);
      expect(subs.has(r.tab)).toBe(true);
      expect(subIds.get(r.tab)!.has(r.sub)).toBe(true);
    }
  });
});
