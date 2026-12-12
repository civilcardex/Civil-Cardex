/**
 * Criterios de cobertura del motor RCI (Red Contra Incendio): el área de diseño según el
 * sistema (húmedo/seco) y la cobertura efectiva con distancia a muro (Dmuro en m: el lado
 * efectivo es max(separación, 2·Dmuro), pero el conteo de ramales usa la separación real).
 * Ej: S=3 m y Dmuro=2 m → lado efectivo 4 m → área 16 m².
 */
import { expect, it } from 'vitest';
import { criterios } from '../criteria.ts';

it.each([
  { caso: 'sin seleccionar', sistema: '', reduccion: 0, area: 1500 },
  { caso: 'húmedo', sistema: 'Húmedo', reduccion: 0.4, area: 900 },
  { caso: 'seco', sistema: 'Seco', reduccion: 0, area: 1950 },
])('aplica el área esperada con sistema $caso y respuesta rápida', (datos) => {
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
