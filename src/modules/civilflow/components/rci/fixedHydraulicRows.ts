/** Qué columnas de una fila vienen del dibujo (gris 🔒): material/diámetro solo si el trazo
 *  los trae. El candado se busca por ID ESTABLE de la fila: el orden de la red mezclada ya no
 *  coincide con el del gris (el orden manual del diseñador sobrevive al re-merge). */
export interface FijosFila {
  dn: boolean;
  mat: boolean;
}

/** Id del trazo del dibujo desde el id de fila de tramo (formato `plan|trazoId#sufijo`
 *  o `trazoId#sufijo`): el sufijo «#…» (s0t, sendt, número) se recorta; un doble `#`
 *  (sufijo corrupto) no declara trazo y devuelve vacío (no se escribe el dibujo).
 *  Ej: idTrazoDeFilaTramo('p1|RRCI4#s0t', 'p1') -> 'RRCI4'. */
export function idTrazoDeFilaTramo(id: string, plan: string): string {
  const texto = (id ?? '').trim();
  if (!texto) return '';
  const ultimo = texto.slice(texto.lastIndexOf('|') + 1) || texto;
  if (texto.includes('|') && plan && texto.slice(0, texto.lastIndexOf('|')) !== plan) return '';
  const [trazo, ...resto] = ultimo.split('#');
  if (!trazo || resto.some((x) => x === '' || x.includes('#'))) return '';
  return trazo;
}

/** Candados por id para ramales o tramos de la red gris. */
export function fijosPorId(
  filas: readonly { id?: unknown; dn?: unknown; mat?: unknown }[] | undefined,
): Map<string, FijosFila> {
  const m = new Map<string, FijosFila>();
  for (const f of filas || []) {
    m.set(String(f.id ?? ''), {
      dn: f.dn !== undefined && f.dn !== null && f.dn !== '' && f.dn !== 'auto',
      mat: f.mat !== undefined && f.mat !== null && f.mat !== '',
    });
  }
  return m;
}
