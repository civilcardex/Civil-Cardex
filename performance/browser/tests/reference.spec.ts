import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { guardarMedicion } from '../reference.ts';

test('el modo de snapshots no cambia la referencia y una degradación sigue visible', async (_fixtures, info) => {
  mkdirSync(info.outputPath('anterior'), { recursive: true });
  const ruta = info.outputPath('anterior', 'prueba.json');
  const registro = { resultados: 120, fecha: new Date().toISOString(), head: 'prueba' };
  const inicial = JSON.stringify({ resultados: 10 });
  writeFileSync(ruta, inicial);
  for (const entorno of [{}, { CI: 'true', PERF_UPDATE: '1' }]) {
    const referencia = guardarMedicion(info, ruta, registro, entorno);
    expect(referencia()).toBe(10);
    expect(readFileSync(ruta, 'utf8')).toBe(inicial);
    expect(JSON.parse(readFileSync(info.outputPath('prueba.json'), 'utf8'))).toEqual(registro);
  }
  const actualizar = guardarMedicion(info, ruta, registro, { PERF_UPDATE: '1' });
  expect(readFileSync(ruta, 'utf8')).toBe(inicial);
  expect(actualizar()).toBeUndefined();
  expect(JSON.parse(readFileSync(ruta, 'utf8'))).toEqual(registro);
});
