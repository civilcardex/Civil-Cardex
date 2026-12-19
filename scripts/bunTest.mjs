// Runner de las suites migradas a `bun test` (manifiesto scripts/bunTests.txt).
// Se ejecuta con bun (`bun run test:bun`): process.execPath es bun y se le pasa
// `test <archivos>`. Si alguien lo corre con node, falla ruidoso a propósito.
import { spawnSync } from 'node:child_process';
import { cargarManifiestoValidado } from './selectVitestTests.mjs';
import { basename } from 'node:path';

const ejecutor = basename(process.execPath).toLowerCase();
if (!ejecutor.startsWith('bun')) {
  console.error(
    `[bunTest] este runner exige Bun (process.execPath=${process.execPath}); usa: bun run test:bun`,
  );
  process.exit(1);
}

const { manifiesto, problemas } = cargarManifiestoValidado();
const archivos = [...manifiesto];
if (Object.values(problemas).some((lista) => lista.length) || !archivos.length) {
  console.error('[bunTest] manifiesto vacío o inválido');
  process.exit(1);
}

// --parallel: un worker por archivo con global fresco (implica --isolate). Sin esto,
// Bun comparte el global entre archivos y los singletons/storage se contaminan entre
// suites (80 fallos fantasma medidos): Vitest aísla por archivo y bun debe igualar eso.
const resultado = spawnSync(
  process.execPath,
  ['test', '--parallel', ...process.argv.slice(2), ...archivos.map((f) => './' + f)],
  { stdio: 'inherit' },
);
if (resultado.error) {
  console.error(`[bunTest] no se pudo lanzar bun test: ${resultado.error.message}`);
  process.exit(1);
}
process.exit(resultado.status ?? 1);
