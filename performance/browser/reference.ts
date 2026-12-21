import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestInfo } from '@playwright/test';

const raizRepo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Hash del commit actual para sellar cada medición. Ej: '6027f1b3…'; fuera de git devuelve 'unknown'. */
export function headActual(): string {
  try {
    return execSync('git rev-parse HEAD', { cwd: raizRepo, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

/** Guarda cada medición en la salida del test y lee la referencia para comparar.
 * Solo PERF_UPDATE=1 local permite reemplazarla. */
export function guardarMedicion<T>(
  info: TestInfo,
  ruta: string,
  registro: { resultados: T; fecha: string; head: string },
  entorno = process.env,
): () => T | undefined {
  const json = JSON.stringify(registro, null, 2) + '\n';
  writeFileSync(info.outputPath(basename(ruta)), json, 'utf8');
  // La medición sobrevive a un umbral fallido. Solo se permite actualizar después de validarla.
  return () => {
    if (entorno.PERF_UPDATE === '1' && !entorno.CI) {
      writeFileSync(ruta, json, 'utf8');
      info.annotations.push({ type: 'baseline', description: 'Referencia actualizada: ' + ruta });
      return undefined;
    }
    const base = JSON.parse(readFileSync(ruta, 'utf8'));
    if (base?.resultados == null) throw new Error('Referencia inválida: ' + ruta);
    return base.resultados as T;
  };
}
