/** Catálogo de rejillas según el país del proyecto: Nacionales/Importadas es RELATIVO al país.
 *  En Colombia las marcas locales son nacionales; fuera de Colombia, todas van como importadas.
 *  Ej: catalogoRejillasDe('Perú') → Silplas 510-030-15 con origen 'importado'. */
import { perfilDe } from '../countryStandards.ts';
import { CATALOGO_BASE, type RejRef } from './index.ts';

export function catalogoRejillasDe(pais: string | undefined): RejRef[] {
  if (perfilDe(pais).id === 'CO') return CATALOGO_BASE;
  return CATALOGO_BASE.map((r) => ({ ...r, origen: 'importado' as const }));
}
