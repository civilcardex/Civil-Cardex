// Contratos de compare.mjs con node:test: misma máquina compara entorno y medianas;
// --solo-checksums (CI, otra máquina) exige los mismos casos, ops y checksums.
// Ej: `node --test performance/compare.test.mjs`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparar } from './compare.mjs';

const entorno = { plataforma: 'win32', arch: 'x64' };
const fila = (nombre, medianaMs, checksum = 1, ops = 10) => ({
  nombre,
  perfil: 'micro',
  ops,
  medianaMs,
  checksum,
});
const datos = (resultados, ent = entorno) => ({ entorno: ent, resultados });

test('misma máquina: entorno incompatible falla', () => {
  assert.throws(
    () =>
      comparar(datos([fila('a', 1)]), datos([fila('a', 1)], { plataforma: 'linux', arch: 'x64' })),
    /Entornos incompatibles/,
  );
});

test('solo-checksums: entornos distintos son válidos y no falla', () => {
  const filas = comparar(
    datos([fila('a', 1)]),
    datos([fila('a', 2)], { plataforma: 'linux', arch: 'x64' }),
    { soloChecksums: true },
  );
  assert.equal(filas.length, 1);
  assert.equal(filas[0].estado, 'checksum OK');
});

test('solo-checksums: 3× es informativo, 11× y 100 ms -> 2000 ms fallan', () => {
  const [tres] = comparar(datos([fila('a', 100)]), datos([fila('a', 300)]), {
    soloChecksums: true,
  });
  assert.equal(tres.estado, 'checksum OK');
  assert.equal(tres.porcentaje, 200);
  assert.throws(
    () => comparar(datos([fila('a', 100)]), datos([fila('a', 1100)]), { soloChecksums: true }),
    /Degradación severa \(>10×\)/,
  );
  assert.throws(
    () => comparar(datos([fila('a', 100)]), datos([fila('a', 2000)]), { soloChecksums: true }),
    /Degradación severa/,
  );
});

test('checksum distinto falla siempre', () => {
  assert.throws(
    () => comparar(datos([fila('a', 1, 1)]), datos([fila('a', 2, 2)])),
    /Resultado distinto/,
  );
  assert.throws(
    () =>
      comparar(datos([fila('a', 1, 1)]), datos([fila('a', 2, 2)], { plataforma: 'linux' }), {
        soloChecksums: true,
      }),
    /Resultado distinto/,
  );
});

test('ops distinto o caso faltante falla también en solo-checksums', () => {
  assert.throws(
    () => comparar(datos([fila('a', 1)]), datos([fila('a', 1, 1, 11)]), { soloChecksums: true }),
    /a/,
  );
  assert.throws(
    () => comparar(datos([fila('a', 1)]), datos([fila('b', 1)]), { soloChecksums: true }),
    /Perfiles distintos/,
  );
  assert.throws(
    () => comparar(datos([fila('a', 1)]), datos([]), { soloChecksums: true }),
    /Sin resultados/,
  );
});

test('misma máquina: delta de mediana se clasifica', () => {
  const [estable] = comparar(datos([fila('a', 100)]), datos([fila('a', 105)]));
  assert.equal(estable.estado, 'estable');
  const [investigar] = comparar(datos([fila('a', 100)]), datos([fila('a', 115)]));
  assert.equal(investigar.estado, 'investigar');
  const [repetir] = comparar(datos([fila('a', 100)]), datos([fila('a', 130)]));
  assert.equal(repetir.estado, 'repetir');
});
