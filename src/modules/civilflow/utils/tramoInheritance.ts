/** Aparatos heredados de un montante: une los libros que la asociación entre
 *  pisos dejó en el destino (`ucAplicado`) con el máximo por aparato, no la suma,
 *  porque cada pieza trae la misma carga. Ej: {p1:{ino:2},p2:{lvm:1}} → {ino:2,lvm:1}. */
export function heredadoDeMontante(b: {
  origenId?: string | null;
  descargaEnId?: string | null;
  ucAplicado?: Record<string, Record<string, number>>;
}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of Object.values(b.ucAplicado || {}))
    for (const [k, v] of Object.entries(m)) out[k] = Math.max(out[k] || 0, Number(v) || 0);
  return out;
}
