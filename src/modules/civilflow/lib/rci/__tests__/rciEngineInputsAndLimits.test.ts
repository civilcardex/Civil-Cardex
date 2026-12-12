// Entradas y límites del motor RCI (Red Contra Incendio): catálogo de tuberías, diámetros
// mínimos guardados, consumo faltante vs cero, succión fuera de catálogo y geometría real
// del dibujo (posDib). El recorrido numérico completo queda en RCIEngine.test.ts.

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
