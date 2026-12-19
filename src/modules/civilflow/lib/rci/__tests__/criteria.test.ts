/**
 * Criterios de cobertura del motor RCI (Red Contra Incendio): el área de diseño según el
 * sistema (húmedo/seco) y la cobertura efectiva con distancia a muro (Dmuro en m: el lado
 * efectivo es max(separación, 2·Dmuro), pero el conteo de ramales usa la separación real).
 * Ej: S=3 m y Dmuro=2 m → lado efectivo 4 m → área 16 m².
 */
import { expect, it } from 'vitest';
import { criterios } from '../criteria.ts';

for (const datos of [
  { caso: 'sin seleccionar', sistema: '', reduccion: 0, area: 1500 },
  { caso: 'húmedo', sistema: 'Húmedo', reduccion: 0.4, area: 900 },
  { caso: 'seco', sistema: 'Seco', reduccion: 0, area: 1950 },
])
  it('aplica el área esperada con sistema ' + datos.caso + ' y respuesta rápida', () => {
    const resultado = criterios(
      {
        riesgo: 'Riesgo leve',
        sistema: datos.sistema,
        htecho: 3,
        qr: 'Sí',
        constr: '',
        techoIncl: 'No',
        ocultoComb: 'No',
      },
      { K: 5.6, Pmin: 7, S: 3, L: 3, Dmuro: 1.5 },
    );

    expect(resultado.RedQR).toBe(datos.reduccion);
    expect(resultado.Adis).toBe(datos.area);
  });

it('la cobertura efectiva usa max(separación, 2·Dmuro) sin cambiar el N de ramales', () => {
  const r = criterios(
    {
      riesgo: 'Riesgo leve',
      sistema: '',
      htecho: 3,
      qr: 'No',
      constr: '',
      techoIncl: 'No',
      ocultoComb: 'No',
    },
    { K: 5.6, Pmin: 7, S: 3, L: 3, Dmuro: 2 },
  );
  // Cada lado efectivo: max(3, 2·2) = 4 m → área 16 m² (172,22 ft²).
  expect(r.Sef).toBe(4);
  expect(r.Lef).toBe(4);
  expect(r.Areal).toBeCloseTo(16 / 0.092903, 5);
  // Nramal sigue con la S REAL (3 m): 14,17 m de ramal / 3 → 5.
  expect(r.Nramal).toBe(5);
  // Sin Dmuro no hay aumento: el área vuelve a S × L.
  const sinMuro = criterios(
    {
      riesgo: 'Riesgo leve',
      sistema: '',
      htecho: 3,
      qr: 'No',
      constr: '',
      techoIncl: 'No',
      ocultoComb: 'No',
    },
    { K: 5.6, Pmin: 7, S: 3, L: 3, Dmuro: 0 },
  );
  expect(sinMuro.Sef).toBe(3);
  expect(sinMuro.Areal).toBeCloseTo(9 / 0.092903, 5);
});

/* Golden de la imagen NFPA 13 (adjunta por el usuario): reducción QR con área base leve
 * 1500 ft² y techo en m. y = 55 − 1,5·H (%) entre 10 y 20 ft; piso de 768 ft² no se alcanza
 * con las áreas HZ actuales (mínimo reducido: 1500·0,6 = 900). */
for (const { hM, desc, red, adis } of [
  { hM: 3.0, desc: '≤10 ft', red: 0.4, adis: 900 },
  { hM: 4.0, desc: '14 ft', red: 0.35315, adis: 970.28 },
  { hM: 5.3, desc: '17,39 ft (el ejemplo)', red: 0.28917, adis: 1066.25 },
  { hM: 6.0, desc: '19,69 ft', red: 0.25472, adis: 1117.9 },
  { hM: 6.5, desc: '>20 ft sin reducción', red: 0, adis: 1500 },
])
  it('QR imagen NFPA: techo ' + hM + ' m (' + desc + ') → Adis ' + adis + ' ft²', () => {
    const r = criterios(
      {
        riesgo: 'Riesgo leve',
        sistema: 'Húmedo',
        htecho: hM,
        qr: 'Sí',
        constr: '',
        techoIncl: 'No',
        ocultoComb: 'No',
      },
      { K: 5.6, Pmin: 7, S: 3, L: 3, Dmuro: 0 },
    );
    expect(r.RedQR).toBeCloseTo(red, 4);
    expect(r.Adis).toBeCloseTo(adis, 1);
  });

it('QR bordes exactos: H=10 ft → 40 %; H=20 ft → 25 % (1500→1125)', () => {
  const base = { K: 5.6, Pmin: 7, S: 3, L: 3, Dmuro: 0 };
  const c = (htecho: number) =>
    criterios(
      {
        riesgo: 'Riesgo leve',
        sistema: 'Húmedo',
        htecho,
        qr: 'Sí',
        constr: '',
        techoIncl: 'No',
        ocultoComb: 'No',
      },
      base,
    );
  expect(c(10 / 3.28084).RedQR).toBeCloseTo(0.4, 4);
  const b20 = c(20 / 3.28084);
  expect(b20.RedQR).toBeCloseTo(0.25, 4);
  expect(b20.Adis).toBeCloseTo(1125, 1);
});

it('QR excluido: riesgo extra (hz.qr=false) y sin QR no reducen aunque haya techo bajo', () => {
  const geo = { K: 5.6, Pmin: 7, S: 3, L: 3, Dmuro: 0 };
  const extra = criterios(
    {
      riesgo: 'Riesgo extra G1',
      sistema: 'Húmedo',
      htecho: 3,
      qr: 'Sí',
      constr: '',
      techoIncl: 'No',
      ocultoComb: 'No',
    },
    geo,
  );
  expect(extra.RedQR).toBe(0);
  expect(extra.Adis).toBe(2500);
  const sinQr = criterios(
    {
      riesgo: 'Riesgo leve',
      sistema: 'Húmedo',
      htecho: 3,
      qr: 'No',
      constr: '',
      techoIncl: 'No',
      ocultoComb: 'No',
    },
    geo,
  );
  expect(sinQr.RedQR).toBe(0);
  expect(sinQr.Adis).toBe(1500);
});
