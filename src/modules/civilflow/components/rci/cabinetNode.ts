/** Helpers puros de los nombres de nudo de la ruta de gabinetes RCI (Red Contra Incendio):
 *  traducen entre «Gab P3»/«Cambio P2» y el nombre del piso. Ej: gabPiso('Gab P2') = 'P2';
 *  pisoDe('Cambio P3') = 'P3'. */

/** Quita el prefijo «Gab » del nudo inicial: 'Gab P3' → 'P3'; vacío → ''. */
export const gabPiso = (ni: unknown): string => String(ni || '').replace(/^Gab\s+/, '');

/** Nombre del piso de un nudo «Gab P2» o «Cambio P2»; null en Base/CB. Ej: 'Gab P2' → 'P2'. */
export const pisoDe = (desde: string): string | null =>
  desde.startsWith('Gab ') ? desde.slice(4) : desde.startsWith('Cambio ') ? desde.slice(7) : null;
