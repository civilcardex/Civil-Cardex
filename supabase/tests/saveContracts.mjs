// Contrato SCRIPT (sin test()): se corre tal cual con Node (en CI va antes que la pasada
// `node --test`). Siembra un esqueleto mínimo (auth y empresa_* simulados) y aplica
// migraciones REALES de guardado; la secuencia prueba concurrencia por token de versión,
// guardado parcial (omitida vs vacía), rollback y lectura por rol. La base es UNA PGlite
// desechable: dos guardados «concurrentes» comparten conexión, no hay contención real.
// La preparación vive en saveTestDatabase.mjs y las verificaciones, por familia, en
// saveRoleChecks.mjs; esta entrada solo crea la conexión, la entrega y la cierra.
import { createRequire } from 'node:module';
import { prepareSaveTestDatabase } from './saveTestDatabase.mjs';
import { runSaveRoleChecks } from './saveRoleChecks.mjs';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const db = new PGlite();

try {
  const prepared = await prepareSaveTestDatabase(db);
  await runSaveRoleChecks(prepared);
} finally {
  await db.close();
}
