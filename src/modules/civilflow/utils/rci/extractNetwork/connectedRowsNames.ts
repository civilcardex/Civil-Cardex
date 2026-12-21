// Nombrador de filas de tramo T de la red conectada RCI (Red Contra Incendio): la
// etiqueta del trazo del dibujo manda («RRCI3»), con #2, #3… si el mismo trazo emite
// varias; sin etiqueta, la numeración T clásica. Extraído de connectedRows.ts (9.1).
export function crearNombradorTramos() {
  let iT = 0;
  const nPorRotulo = new Map<string, number>();
  /** Siguiente nombre T clásico. Ej: primera llamada → 'T1'. */
  const nombreT = (): string => `T${++iT}`;
  /** Nombre desde la etiqueta del trazo. Ej: 'RRCI3' dos veces → 'RRCI3', 'RRCI3#2'. */
  const nombreTDe = (rotuloTrazo: string): string => {
    const rot = String(rotuloTrazo || '').trim();
    if (!rot) return nombreT();
    const n = (nPorRotulo.get(rot) || 0) + 1;
    nPorRotulo.set(rot, n);
    return n === 1 ? rot : `${rot}#${n}`;
  };
  return { nombreT, nombreTDe };
}
