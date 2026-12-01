/**
 * Genera src/lib/database.types.ts desde la base LOCAL de Supabase (H ponytail 2026-12-01:
 * el parser regex de migraciones + firmas RPC a mano se retiró — el CLI genera desde el
 * esquema REAL, siempre exacto). Requiere la base local levantada: `supabase start` y las
 * migraciones aplicadas (`supabase db reset --local`). Ej: tras una migración nueva ->
 * `supabase db reset --local && node scripts/genDbTypes.mjs`.
 */
import { execSync } from 'node:child_process';

const SALIDA = 'src/lib/database.types.ts';

try {
  execSync(`npx supabase gen types typescript --local > ${SALIDA}`, { stdio: 'inherit' });
  console.log(`[genDbTypes] Tipos generados en ${SALIDA}`);
} catch {
  console.error(
    '[genDbTypes] Falló. Verifica que la base local esté levantada y migrada:\n' +
      '  supabase start && supabase db reset --local\n' +
      'y que la CLI de Supabase esté disponible (npx supabase --version).',
  );
  process.exit(1);
}
