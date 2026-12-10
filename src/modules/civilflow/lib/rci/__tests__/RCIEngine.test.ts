/**
 * Test de CONTRATO del motor RCI (Red Contra Incendio): reproduce el «ejemplo de verificación»
 * del HTML de referencia (CIVILFLOW RCI v1.7.79, Archivo → Cargar ejemplo de verificación) y
 * fija los números de aceptación de la comprobación a mano (doc «Ejemplo guía»). Si este test
 * se rompe, el port se desvió del motor original.
 *
 * Fixture: ejemploVerificacion() es el objeto EXAMPLE() del HTML copiado TAL CUAL (ver
 * types.ts). Tolerancias ±0.05 (o ±0.5 en presiones grandes).
 */
import { describe, it, expect } from 'vitest';
import { compute, clasificar, type PipeCalc } from '../index';
import { ejemploVerificacion } from '../example.ts';
import { pipeRow, suggestDn } from '../hydraulics.ts';
import { cOf, PIPES } from '../tables.ts';
import { diamListPorMaterial } from '../../../constants/engineeringDataMaterials.ts';

/** El proyecto de ejemplo del HTML, sin ninguna mutación. */
const st = ejemploVerificacion();
const tips = clasificar(st);
const R = compute(st, tips);

it('comparte diámetro CAD y C de catálogo, y cambia el cálculo con el sistema', () => {
  const ctx = {
    cmat: { 'Acero SCH 40': { h: 150, s: 150 } },
    K: 5.6,
    Pmin: 7,
    sistema: 'Húmedo',
    Vmax: 6,
    Pcomp: 175,
    PreqSP: 100,
    claseSP: 'Clase I',
    branches: {},
  };
  const acero = { mat: 'Acero SCH 40', dn: '4"', L: 6 };
  const humedo = pipeRow(acero, 100, 250, ctx) as PipeCalc;
  const seco = pipeRow(acero, 100, 250, { ...ctx, sistema: 'Seco' }) as PipeCalc;
  expect(humedo.C).toBe(120);
  expect(seco.C).toBe(100);
  expect(seco.Pf).toBeGreaterThan(humedo.Pf);
  const c900 = pipeRow({ ...acero, mat: 'PVC C900 DR18' }, 100, 250, ctx) as PipeCalc;
  expect(c900.id).toBe(108.34);
  expect(c900.C).toBe(150);
  expect(diamListPorMaterial('PVC C900 RDE 18')[0].id).toBe(c900.id);
  expect(PIPES['CPVC SDR 13,5']['2"'].id).toBe(50.9);
  /* Plástico en seco: el catálogo dice «no aplica» → no se calcula con un C prestado ni cero. */
  expect(
    pipeRow({ mat: 'CPVC SDR 13,5', dn: '2"', L: 6 }, 7, 50, { ...ctx, sistema: 'Seco' }),
  ).toMatchObject({ ok: false, err: expect.stringContaining('no aplica en sistema seco') });
  expect(
    pipeRow({ ...acero, mat: 'PVC C900 RDE 18' }, 100, 250, { ...ctx, sistema: 'Seco' }),
  ).toMatchObject({ ok: false });
  /* Sistema sin definir = húmedo asumido (ped. usuario 2026-12-03): calcula con el C húmedo. */
  expect(pipeRow(acero, 100, 250, { ...ctx, sistema: '' })).toMatchObject({ ok: true, C: 120 });
  /* Sin material elegido = el del selector por defecto (orig. usuario 2026-12-10: el
   * desplegable sin tocar mostraba Acero SCH 40 sin guardar y la ruta de gabinetes
   * salía entera «Incompleto» por catálogo). */
  expect(pipeRow({ dn: '4"', L: 6 }, 100, 250, ctx)).toMatchObject({ ok: true, C: 120 });
  expect(suggestDn(250, '', 6)).toBe('2 1/2"');
  expect(cOf('Acero SCH 40', '')).toBe(120);
  expect(cOf('Acero SCH 10', 'Seco')).toBe(100);
  expect(cOf('CPVC SDR 13,5', 'Seco')).toBeNull();
});

it('Ø de montante/siamesa <4″ guardado cae al mínimo de diseño (sin opciones <4″)', () => {
  const next = ejemploVerificacion();
  next.mont = { ...next.mont, mat: 'Acero SCH 40', dn: '1/2"' };
  next.sia = { ...next.sia, dn: '1/2"' };
  const r2 = compute(next, clasificar(next));
  expect(r2.edif.dnM).toBe('4"');
  expect(r2.sia?.rows.at(-1)?.dn).toBe('4"');
});

it('distingue el consumo faltante del cero y conserva la reserva de incendio', () => {
  const next = ejemploVerificacion();
  next.tanque = { vextra: 3 };
  expect(compute(next, clasificar(next)).tanque.Vtotal).toBeNull();
  next.tanque.vconsumo = 0;
  expect(compute(next, clasificar(next)).tanque.Vtotal).toBeCloseTo(R.tanque.Vincendio + 3);
  next.tanque.vconsumo = 10.5;
  const tanque = compute(next, clasificar(next)).tanque;
  expect(tanque.Vincendio).toBe(R.tanque.Vincendio);
  expect(tanque.Vtotal).toBeCloseTo(tanque.Vincendio + 13.5);
});

const cerca = (x: number | null | undefined, esperado: number, tol = 0.05): void => {
  expect(x).not.toBeUndefined();
  expect(Math.abs((x as number) - esperado)).toBeLessThanOrEqual(tol);
};

describe('rciEngine · contrato con el ejemplo de verificación del HTML', () => {
  it('fixture: el estado del ejemplo es el del HTML (NPT, techo, S/L, montante, altitud)', () => {
    expect(st.meta.proyecto).toContain('Ejemplo de verificación');
    expect(st.pisos.rows.map((p) => p.nombre)).toEqual(['P3', 'P2', 'P1']);
    expect(st.pisos.rows.map((p) => p.npt)).toEqual([12.2, 6.1, 0]);
    expect(st.clas.htecho).toBe(5.3);
    expect(st.roc.S).toBe(4.3);
    expect(st.roc.L).toBe(3.53);
    expect(st.mont.mat).toBe('Acero SCH 10');
    expect(st.mont.dn).toBe('4"');
    expect(st.bomba.altitud).toBe(959);
    expect(st.redes.A.raiz).toBe('C');
    expect(st.redes.A.ramales.map((r) => r.nombre)).toEqual(['R2', 'R1', 'R3']);
  });

  it('tipologías: una sola T1 con los 3 pisos y representativo P3 (el más alto)', () => {
    expect(tips.groups).toHaveLength(1);
    const g = tips.groups[0];
    expect(g.id).toBe('T1');
    expect(g.pisos).toEqual([2, 1, 0]);
    expect(g.highest).toBe(0);
    expect(g.rep).toBe(0);
    expect(g.planta).toBe('A');
  });

  it('área de diseño (NFPA 13 cap. 19): 1066.2 ft² → 7 rociadores en 3 ramales (3+3+1)', () => {
    const { Adis, Nreq, Nramal, Nramales, Nultimo, Q1, Prem, Qteo, Llargo } = R.roc;
    cerca(Adis, 1066.24);
    expect(Nreq).toBe(7);
    expect(Nramal).toBe(3);
    expect(Nramales).toBe(3);
    expect(Nultimo).toBe(1);
    cerca(Q1, 16.34);
    cerca(Prem, 8.51);
    cerca(Qteo, 106.62);
    cerca(Llargo, 11.94);
    /* Doctrina «fluyen = los dibujados con flujo» (ped. usuario 2026-11-19): el extractor
     *  cuenta los rociadores de cada ramal (excluye los NF) y TODOS participan — el
     *  reparto por área de diseño ya no recorta. Nop 16 ≥ Nreq 7 (chequeo lo vigila). */
    const rams = R.red!.rams;
    expect(rams.map((x) => x.nombre)).toEqual(['R2', 'R1', 'R3']);
    expect(rams.map((x) => x.fl)).toEqual([5, 5, 6]);
    expect(rams.map((x) => x.n0)).toEqual([1, 6, 11]);
    expect(R.red!.Nop).toBe(16);
  });

  it('rociador más remoto y ramales: 16.34 gpm @ 8.51 psi; R1 gobierna el nudo A con 19.70 psi', () => {
    const [r2c, r1c, r3c] = R.red!.rams;
    /* Rociador más remoto (primer rociador de R2): q = K·√Prem = 16.34 gpm a 8.51 psi
       (no cambia: la presión de partida es la misma) */
    cerca(r2c.res!.rows[0].q, 16.34);
    cerca(r2c.res!.rows[0].Pini, 8.51);
    /* Diámetros automáticos por velocidad con los caudales mayores: R2 y R1 de 1½" */
    expect(r2c.res!.dn).toBe('1 1/2"');
    expect(r1c.res!.dn).toBe('1 1/2"');
    /* R1: 87.87 gpm @ 19.70 psi en el nudo A; brazo = 22.20 − 4·4.30 = 5.00 m (5 fluyen) */
    cerca(r1c.brazo, 5.0);
    cerca(r1c.res!.Qend, 87.87);
    cerca(r1c.res!.Pend, 19.7);
    /* R2 llega a A pidiendo 13.84 psi con 87.87 gpm → se equilibra a la presión de A */
    cerca(r2c.res!.Qend, 87.87);
    cerca(r2c.res!.Pend, 13.84);
    /* R3: 110.37 gpm @ 23.34 psi, K equivalente 22.85 */
    cerca(r3c.res!.Qend, 110.37);
    cerca(r3c.res!.Pend, 23.34);
    cerca(r3c.res!.Keq, 22.85);
    /* Nudo A: gobierna R1; caudal equilibrado 192.70 gpm */
    const A = R.red!.nodes.A;
    cerca(A.P!, 19.7);
    cerca(A.Q!, 192.7);
    expect(A.gov!.tipo).toBe('ramal');
    expect((A.gov as { x: { nombre: string } }).x.nombre).toBe('R1');
  });

  it('tramos hasta la derivación C: T2 suma 4.72 m (1.92 planta + 2.80 bajada) y 2 codos; C = 311.17 gpm @ 45.08 psi', () => {
    const [t1, t2] = R.red!.tramos;
    /* T1 (A→B): 3.87 m + tee 2.44 m con 192.70 gpm → 7.19 psi; B queda en 26.89 psi */
    expect(t1.t.L).toBe(3.87);
    const f1 = t1.res!.rows[0] as PipeCalc;
    cerca(f1.Lt, 6.92); // tee 2.44 m pasa a leq 3.05 con el DN 1½" del tramo (caudal mayor)
    cerca(f1.Pf, 7.19);
    cerca(t1.res!.Pend, 26.89);
    /* T2 (B→C): L de la fila = 4.72 m (1.92 de planta + 2.80 de bajada), 2 codos + tee +
       mariposa + detector de flujo (DF del catálogo) = 13.65 m equivalentes con el DN 2½"
       que elige el cálculo para los 311 gpm de los 16 rociadores que fluyen. */
    expect(t2.t.L).toBe(4.72);
    expect(t2.t.c90).toBe(2);
    expect(t2.t.mar).toBe(1);
    expect(t2.t.esp).toBe('DF');
    expect(t2.res!.rows[0].dnUsed).toBe('2 1/2"');
    const f2 = t2.res!.rows[0] as PipeCalc;
    cerca(f2.leq, 13.65);
    cerca(f2.Lt, 18.37);
    cerca(f2.Pf, 14.21);
    /* Desnivel de la bajada: 2.80 m × 1.4206 = 3.98 psi */
    cerca(f2.Pe, 3.98);
    /* Derivación C (raíz de la red): 311.17 gpm @ 45.08 psi */
    cerca(R.red!.rt!.Q!, 311.17);
    cerca(R.red!.rt!.P!, 45.08);
    expect(R.red!.errs).toEqual([]);
  });

  it('gabinetes Clase III (NFPA 14): 500 gpm @ 127.36 psi en la brida de la bomba', () => {
    expect(R.sp.activo).toBe(true);
    expect(R.sp.Qreq).toBe(500);
    expect(R.sp.Preq).toBe(100);
    cerca(R.gab!.Qend, 500);
    cerca(R.gab!.Pend, 127.36);
    /* Ruta: 2 salidas activas de 250 gpm (P3 y P2) + paso por P1 + cuarto de bombas
       (las filas de ENTRADA con salida viven en R.sp.rows; las calculadas no arrastran el flag) */
    expect(R.sp.rows.filter((r) => r.salida)).toHaveLength(2);
    expect(R.sp.rows).toHaveLength(4);
  });

  it('siamesa: 125.1 psi en las entradas con 500 gpm', () => {
    cerca(R.sia!.P, 125.1);
    cerca(R.sia!.Q, 500);
    expect(R.sia!.alto).toBe(false);
  });

  it('perfil de presiones: sin VRP, válvula reguladora en los 3 pisos, estática máx 174.2 psi', () => {
    const pf = R.edif.pf;
    cerca(pf[0].Preq!, 45.08); // = P en la derivación C (45.08) con los 311 gpm de los 16 rociadores
    pf.forEach((o) => {
      expect(o.vrp).toBe(false);
      expect(o.reg).toBe(true);
      expect(o.okH).toBe(true);
    });
    /* Residual 1½" de 152 a 170 psi > 100 → reguladora en P3, P2 y P1 */
    cerca(pf[0].res15!, 152.21, 0.5);
    cerca(pf[2].res15!, 169.66, 0.5);
    /* Estática en derivaciones: 153.3 a 170.6 psi < 175 psi (componentes) */
    cerca(pf[2].Pst!, 170.62, 0.5);
    cerca(R.edif.PstMax!, 174.17, 0.5);
  });

  it('bomba (NFPA 20): D2 128.16 psi netos → 500 gpm @ 141 psi, motor 75 HP, churn 169.2 psi', () => {
    const b = R.bomba;
    /* D1 rociadores: 411.17 gpm (311.17 de los 16 rociadores + 100 de mangueras) */
    cerca(b.D1.Q, 411.17);
    cerca(b.D1.P, 70.19, 0.5);
    /* D2 montantes gobierna: 127.36 − (−0.80) = 128.16 psi netos */
    cerca(b.D2!.Q, 500);
    cerca(b.D2!.Pdes, 127.36);
    cerca(b.D2!.Psuc, -0.8);
    cerca(b.D2!.P, 128.16);
    /* Selección: 128.16 × 1.10 = 140.98 → 141 psi con 500 gpm */
    expect(b.Qnom).toBe(500);
    expect(b.Pnom).toBe(141);
    cerca(b.Pchurn, 169.2);
    cerca(b.P150, 91.65);
    /* Motor comercial sin sobrecarga al 150 %: 75 HP */
    expect(b.HPmot).toBe(75);
    /* Presión máxima del sistema: churn + succión máxima = 174.2 psi ≤ 175 */
    cerca(b.Pmaxsis, 174.17, 0.5);
    /* Succión: NPSH disponible 7.20 m; jockey 2 gpm, para a 169.9, arranca a 159.9, principal 154.9 */
    cerca(b.NPSHd, 7.2);
    cerca(b.JkStop, 169.91, 0.5);
    cerca(b.JkStart, 159.91, 0.5);
    cerca(b.PpStart, 154.91, 0.5);
    expect(b.Qjockey).toBe(2);
    /* La demanda D2 queda dentro de la curva: disponible (141) ≥ requerida (128.16) */
    cerca(b.D2!.disp!, 141);
  });

  it('tanque (NFPA 22): 56.8 m³ útiles gobernados por los montantes (30 min) · rociadores 46.7', () => {
    cerca(R.tanque.V, 56.78);
    cerca(R.tanque.Vsp, 56.78);
    cerca(R.tanque.Vroc, 46.69);
    expect(R.tanque.dur).toBe(30);
    expect(R.tanque.tip).toBe('T1');
  });

  it('verificaciones: el ejemplo cierra 43 CUMPLE con T2 en 2½" y sin almacenamiento', () => {
    expect(R.checks).toHaveLength(43);
    expect(R.count).toEqual({ CUMPLE: 43 });
    expect(R.checks.filter((v) => v.st !== 'CUMPLE')).toEqual([]);
  });

  it('verificaciones: forzar T2 a 2" con 311 gpm sí dispara el REVISAR de velocidad', () => {
    /* El ejemplo trae T2 en 'auto' para que todo CUMPLE, pero el chequeo de velocidad debe
       seguir cubierto: con el diámetro fijo en 2" el tramo pasa a 8,34 m/s. */
    const stFijo = ejemploVerificacion();
    stFijo.redes.A.tramos[1].dn = '2"';
    const Rfijo = compute(stFijo, clasificar(stFijo));
    expect(Rfijo.count).toEqual({ CUMPLE: 42, REVISAR: 1 });
    const nc = Rfijo.checks.filter((v) => v.st !== 'CUMPLE');
    expect(nc).toHaveLength(1);
    expect(nc[0].lab).toContain('Velocidad');
    expect(nc[0].guide).toContain('diámetro');
  });

  it('verificación de almacenamiento: la restricción G2 aplica SOLO al piso con Sí', () => {
    const stAlmacen = ejemploVerificacion();
    /* Almacenamiento POR PISO (2026-11-27): solo el piso marcado «Sí» se evalúa. */
    stAlmacen.pisos.rows[0].almacen = 'Sí';
    stAlmacen.pisos.rows[0].riesgo = 'Riesgo ordinario G1';
    stAlmacen.pisos.rows[1].riesgo = 'Riesgo leve';

    const lab = 'Riesgo NFPA 13 compatible con almacenamiento';
    const checkG1 = compute(stAlmacen, clasificar(stAlmacen)).checks.find(
      (check) => check.lab === lab,
    );
    expect(checkG1?.st).toBe('NO CUMPLE');
    expect(checkG1?.val).toContain('Riesgo ordinario G1');
    expect(checkG1?.guide).toContain('Riesgo ordinario G2');
    expect(checkG1?.go).toEqual(['tipologias', 'piso:0:almacen']);

    /* G2 en el piso con Sí: sin aviso — y el piso SIN almacenamiento no genera fila alguna
       aunque su riesgo sea leve. */
    stAlmacen.pisos.rows[0].riesgo = 'Riesgo ordinario G2';
    expect(
      compute(stAlmacen, clasificar(stAlmacen)).checks.find((check) => check.lab === lab),
    ).toBeUndefined();

    stAlmacen.pisos.rows[0].riesgo = 'Riesgo leve';
    const checkLeve = compute(stAlmacen, clasificar(stAlmacen)).checks.find(
      (check) => check.lab === lab,
    );
    expect(checkLeve?.st).toBe('NO CUMPLE');
  });

  it('revisa las zonas del piso con Sí, avisa huérfanas y suspende todo con No', () => {
    const estado = ejemploVerificacion();
    const piso = estado.pisos.rows[0];
    Object.assign(piso, { planId: 'piso-1', riesgo: 'Riesgo ordinario G2', htecho: 4 });
    piso.almacen = 'Sí';
    estado.clas.zonasAlmacenamiento = [
      {
        id: 'z1',
        piso: 'piso-1',
        nombre: 'Repuestos',
        tipo: 'Arrume bajo',
        mercancia: 'Clase I',
        disposicion: 'Apilado en bloque sobre piso',
        embalaje: 'En cartón',
        estiba: 'Madera',
        arrume: '2',
        repisa: 'Por determinar', // no aplica y no deja la ficha pendiente
      },
      { id: 'z2', piso: 'eliminado', nombre: 'Archivo' },
    ];
    const revisar = () =>
      compute(estado).checks.filter((v) => v.lab.startsWith('Almacenamiento ·'));
    /* Solo las fichas del piso con Sí; la huérfana sale en SU fila «por reasignar». */
    expect(revisar()).toMatchObject([
      {
        lab: 'Almacenamiento · Repuestos',
        st: 'PENDIENTE',
        val: 'Datos completos · requiere revisión técnica',
        go: ['tipologias', 'piso:0:zonas'],
      },
    ]);
    expect(
      compute(estado).checks.filter((v) => v.lab === 'Zonas de almacenamiento por reasignar'),
    ).toMatchObject([
      { st: 'PENDIENTE', val: '1 ficha(s)', go: ['tipologias', 'zonas-reasignar'] },
    ]);
    /* Sin fichas en el piso con Sí: PENDIENTE con acceso a la celda Zonas. */
    estado.clas.zonasAlmacenamiento = [];
    expect(revisar()).toMatchObject([
      { lab: 'Almacenamiento · P3', st: 'PENDIENTE', go: ['tipologias', 'piso:0:zonas'] },
    ]);
    /* Con «No» no se evalúa ningún piso; las fichas conservadas (no se borran). */
    piso.almacen = 'No';
    estado.clas.zonasAlmacenamiento = [{ id: 'z2', piso: 'eliminado', nombre: 'Archivo' }];
    expect(revisar()).toEqual([]);
    expect(estado.clas.zonasAlmacenamiento).toHaveLength(1);
  });

  it('arrume > 3,66 m: zona NO CUMPLE «Fuera del alcance» y el dimensionamiento del piso no se da por válido', () => {
    const estado = ejemploVerificacion();
    const piso = estado.pisos.rows[0];
    Object.assign(piso, { planId: 'piso-1', riesgo: 'Riesgo ordinario G2', htecho: 6 });
    piso.almacen = 'Sí';
    const zona = {
      id: 'z1',
      piso: 'piso-1',
      nombre: 'Repuestos',
      tipo: 'Arrume bajo',
      mercancia: 'Clase I',
      disposicion: 'Apilado en bloque sobre piso',
      embalaje: 'En cartón',
      estiba: 'Madera',
      arrume: '3.661', // no se redondea a 3,66 para admitirlo
      repisa: 'Por determinar',
    };
    estado.clas.zonasAlmacenamiento = [zona];
    const L = compute(estado, clasificar(estado)).checks;
    expect(L.find((v) => v.lab === 'Almacenamiento · Repuestos')).toMatchObject({
      st: 'NO CUMPLE',
      val: 'Fuera del alcance · arrume 3,661 m > 3,66 m',
      go: ['tipologias', 'piso:0:zonas'],
    });
    /* El dimensionamiento de la tipología con ese piso no sale como «Cumple». */
    for (const lab of [
      'Área por rociador ≤ cobertura máxima',
      'Rociadores en operación ≥ requeridos por el área de diseño',
      'Caudal de rociadores ≥ densidad × área de diseño',
    ]) {
      const v = L.find((c) => c.lab === lab);
      expect(v?.st, lab).not.toBe('CUMPLE');
      expect(v?.val, lab).toContain('Fuera del alcance');
    }
    /* La ficha y su dato se conservan para corregirlos. */
    expect(estado.clas.zonasAlmacenamiento[0].arrume).toBe('3.661');
    /* 3,66 exactos (inclusive) vuelve al alcance: en revisión técnica, no en NO CUMPLE. */
    zona.arrume = '3.66';
    expect(
      compute(estado, clasificar(estado)).checks.find(
        (v) => v.lab === 'Almacenamiento · Repuestos',
      ),
    ).toMatchObject({ st: 'PENDIENTE', val: 'Datos completos · requiere revisión técnica' });
  });

  it('compute es determinista: dos corridas dan el mismo resultado (puro, sin estado global)', () => {
    const R2 = compute(ejemploVerificacion(), clasificar(ejemploVerificacion()));
    expect(R2.red!.rt!.Q).toBe(R.red!.rt!.Q);
    expect(R2.red!.rt!.P).toBe(R.red!.rt!.P);
    expect(R2.bomba.Pnom).toBe(R.bomba.Pnom);
    expect(R2.tanque.V).toBe(R.tanque.V);
    expect(R2.count).toEqual(R.count);
  });
});

describe('rciEngine · succión fuera del catálogo PIPES → verificaciones PENDIENTE', () => {
  it('CPVC 5" (no existe en PIPES): NPSH, velocidad y diámetro de succión quedan PENDIENTE', () => {
    const stSuc = ejemploVerificacion();
    stSuc.bomba.matSuc = 'CPVC SDR 13,5'; // el catálogo CPVC llega solo hasta 3"
    stSuc.bomba.dnSuc = '5"';
    const Rs = compute(stSuc, clasificar(stSuc));
    /* IDs de la succión NaN (pump.ts): los checks que la leen no pueden evaluarse. */
    expect(Number.isFinite(Rs.bomba.IDs)).toBe(false);
    const porLab = new Map(Rs.checks.map((v) => [v.lab, v]));
    for (const lab of [
      'Velocidad en succión al 150 % ≤ 4,57 m/s',
      'Diámetro de succión ≥ mínimo de tabla',
      'NPSH disponible ≥ NPSH requerido + margen',
    ]) {
      expect(porLab.get(lab)?.st).toBe('PENDIENTE');
      expect(porLab.get(lab)?.val).toBe('Sin datos de succión');
    }
  });
});

describe('rciEngine · geometría REAL del dibujo entre rociadores (posDib)', () => {
  it('el walk usa las distancias del dibujo (posDib/posConDib) cuadrando Lr', () => {
    const st2 = ejemploVerificacion();
    const key = Object.keys(st2.redes)[0];
    const r0 = st2.redes[key].ramales[0];
    // Fixture CUADRADO con Lr: 4 separaciones de 4.3675 + brazo 1.2 = 18.67 = Lr de R2.
    // (El fixture anterior ponía posConDib 9.2 con Lr 18.67 — incoherente, ocultaba H-01.)
    r0.posDib = [0, 4.3675, 8.735, 13.1025, 17.47];
    r0.posConDib = 18.67;
    const R2 = compute(st2, clasificar(st2));
    const ram = (R2.red as { rams: Array<{ rows: Array<{ L: unknown }>; brazo: number | null }> })
      .rams[0];
    expect(ram.rows.map((o) => Number(o.L).toFixed(2))).toEqual(
      ['4.37', '4.37', '4.37', '4.37'].concat('1.20'),
    );
    expect(ram.brazo).toBeCloseTo(1.2);
  });

  it('sin posDib (ramal manual/proyecto viejo) el walk sigue usando S/brazo', () => {
    const st3 = ejemploVerificacion();
    const R3 = compute(st3, clasificar(st3));
    const ram = R3.red as { rams: Array<{ rows: Array<{ L: unknown }>; brazo: number | null }> };
    expect(ram.rams[0].rows.length).toBeGreaterThan(0);
    expect(Number(ram.rams[0].rows[0].L)).toBeGreaterThan(0); // L = S del piso, no 0
  });

  it('posDib incoherente (desordenado / NaN / posConDib < último / longitud ≠ fluyen) → fallback S/brazo sin filas L=0', () => {
    const casos: Array<{ posDib: number[]; posConDib: number }> = [
      { posDib: [4, 0, 8.735, 13.1025, 17.47], posConDib: 18.67 }, // desordenado
      { posDib: [0, 4.3675, NaN, 13.1025, 17.47], posConDib: 18.67 }, // NaN
      { posDib: [0, 4.3675, 8.735, 13.1025, 17.47], posConDib: 16 }, // posConDib < último
      { posDib: [0, 4.3675, 8.735], posConDib: 18.67 }, // longitud ≠ fluyen
    ];
    for (const iny of casos) {
      const st = ejemploVerificacion();
      const r0 = st.redes[Object.keys(st.redes)[0]].ramales[0];
      r0.posDib = iny.posDib;
      r0.posConDib = iny.posConDib;
      const R = compute(st, clasificar(st));
      const ram = (R.red as { rams: Array<{ rows: Array<{ L: unknown }>; brazo: number | null }> })
        .rams[0];
      // Fallback: las L del walk salen de S parejo (17.47/4 = 4.3675 → el walk de S), NO ceros.
      expect(ram.rows.some((o) => Number(o.L) === 0)).toBe(false);
      expect(ram.brazo).not.toBeNull();
    }
  });
});
