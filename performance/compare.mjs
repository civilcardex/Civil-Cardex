import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

// En CI (otra máquina) la mediana no es comparable fina, pero >10× la referencia ya no
// es ruido de hardware: es un desastre (bucle infinito, algoritmo cuadrático). El resto
// de diferencias en --solo-checksums siguen siendo informativas.
export const DEGRADACION_SEVERA = 10;

function indice(datos) {
  assert.ok(datos.resultados?.length, 'Sin resultados');
  const map = new Map();
  for (const r of datos.resultados) {
    const id = r.nombre + ' / ' + r.perfil;
    assert.ok(
      !map.has(id) &&
        Number.isFinite(r.medianaMs) &&
        r.medianaMs >= 0 &&
        Number.isFinite(r.checksum) &&
        r.ops > 0,
      id,
    );
    map.set(id, r);
  }
  return map;
}

export function comparar(base, actual, { soloChecksums = false } = {}) {
  const previo = indice(base),
    nuevo = indice(actual);
  assert.deepEqual(new Set(previo.keys()), new Set(nuevo.keys()), 'Perfiles distintos');
  // Los checksums son portables (misma fórmula ⇒ mismo número en cualquier máquina).
  // Las medianas y el entorno solo se comparan en la misma máquina: en CI (Linux) el
  // baseline versionado viene de Windows, así que ahí se usa soloChecksums.
  if (!soloChecksums) {
    assert.ok(base.entorno, 'Falta el entorno de referencia');
    assert.deepEqual(base.entorno, actual.entorno, 'Entornos incompatibles');
  }
  return [...previo.entries()].map(([id, a]) => {
    const b = nuevo.get(id);
    assert.equal(a.ops, b.ops, id);
    assert.equal(a.checksum, b.checksum, 'Resultado distinto en ' + id);
    const delta = a.medianaMs ? 100 * (b.medianaMs / a.medianaMs - 1) : null;
    assert.ok(
      !(soloChecksums && a.medianaMs > 0 && b.medianaMs > a.medianaMs * DEGRADACION_SEVERA),
      `Degradación severa (>${DEGRADACION_SEVERA}×) en ${id}: ${a.medianaMs} ms -> ${b.medianaMs} ms`,
    );
    const estado = soloChecksums
      ? 'checksum OK'
      : delta === null
        ? 'sin referencia'
        : delta > 20
          ? 'repetir'
          : delta > 10
            ? 'investigar'
            : 'estable';
    return {
      id,
      antesMs: a.medianaMs,
      ahoraMs: b.medianaMs,
      porcentaje: delta === null ? null : +delta.toFixed(1),
      estado,
    };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const soloChecksums = args.includes('--solo-checksums');
  const archivos = args.filter((a) => !a.startsWith('--'));
  assert.equal(
    archivos.length,
    2,
    'Uso: node performance/compare.mjs [--solo-checksums] base.json actual.json',
  );
  const filas = comparar(...archivos.map((f) => JSON.parse(readFileSync(f, 'utf8'))), {
    soloChecksums,
  });
  console.log('| Caso | Antes (ms) | Ahora (ms) | Cambio (%) | Estado |\n|---|---:|---:|---:|---|');
  for (const f of filas) console.log('| ' + Object.values(f).join(' | ') + ' |');
}
