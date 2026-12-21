// Remote node key resolution for a whole ramal row of the connected RCI (Red Contra
// Incendio) network: the far end of the ramal may land on a named node, a split
// contact or a registered key. Extracted from connectedRows.ts (stage 9.6) with no
// behavior change; proximity wins over the first name match.
import type { Punto } from './types.ts';

/** Resolves the key of the remote end: closest candidate to the remote point wins;
 *  if none is close, the first match by name is kept (historic behavior).
 *  Ej: nombre 'B' con registro lejos y nudo 'B' cerca -> clave del nudo. */
export function resolverClaveRemota({
  nombreRemoto,
  puntoRemoto,
  tolRemoto,
  clavePorNombre,
  nudos,
  splitPuntos,
  puntoTroncoEn,
}: {
  nombreRemoto: string;
  puntoRemoto: Punto;
  tolRemoto: number;
  clavePorNombre: ReadonlyMap<string, { clave: string; punto: Punto }>;
  nudos: ReadonlyArray<{ letra: string; def?: boolean; nombre?: string; pos: number }>;
  splitPuntos: ReadonlyArray<{ punto: Punto; key: string; nombre: string }>;
  puntoTroncoEn: (pos: number) => Punto | null;
}): string | undefined {
  // Mismo nombre en dos posiciones: manda el candidato cercano al extremo remoto
  // (tolerancia de contacto del trazo, la de claveSplitEn); si ninguno queda cerca,
  // se conserva la primera coincidencia por nombre, como antes.
  const cercaDelRemoto = (q: Punto): boolean =>
    Math.hypot(q.x - puntoRemoto.x, q.y - puntoRemoto.y) <= tolRemoto;
  const regRemoto = nombreRemoto ? clavePorNombre.get(nombreRemoto) : undefined;
  const nodosRemoto = nombreRemoto ? nudos.filter((n) => n.def && n.nombre === nombreRemoto) : [];
  const splitsRemoto = nombreRemoto ? splitPuntos.filter((s) => s.nombre === nombreRemoto) : [];
  return (
    (regRemoto && cercaDelRemoto(regRemoto.punto) ? regRemoto.clave : undefined) ??
    nodosRemoto.find((n) => {
      const pt = puntoTroncoEn(n.pos);
      return !!pt && cercaDelRemoto(pt);
    })?.letra ??
    splitsRemoto.find((s) => cercaDelRemoto(s.punto))?.key ??
    regRemoto?.clave ??
    nodosRemoto[0]?.letra ??
    splitsRemoto[0]?.key
  );
}
