/** Qué columnas de una fila vienen del dibujo (gris 🔒): material/diámetro solo si el trazo
 *  los trae. El candado se busca por ID ESTABLE de la fila: el orden de la red mezclada ya no
 *  coincide con el del gris (el orden manual del diseñador sobrevive al re-merge). */
export interface FijosFila {
  dn: boolean;
  mat: boolean;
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
