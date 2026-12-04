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
