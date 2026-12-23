/** Reglas puras del Ø manual de la ruta de gabinetes RCI (Red Contra Incendio): resuelven el
 *  nudo `dnKey` hasta su piso y secciones de montante candidatas, la sección resultante y los
 *  pisos con «Montante pendiente». Ej: dnKey 'M1|piso:P2' con una sola sección en P2 → esa
 *  sección pasa a manual 4". */
import type { PisoRow, SeccionMontantePiso, PisoRowF } from '../../lib/rci/types.ts';
import { pisoDe } from './cabinetNode.ts';

/** Documento de plano con los bajantes dibujados (solo lo que la regla del Ø necesita). */
export interface DocBajantes {
  bajantes?: { id?: string; code?: string; net?: string; tipo?: string }[];
}

/** Nudo de la clave del Ø (`montanteId|nudo`): lo que va después del último `|`.
 *  Ej: 'M1|piso:P2' → 'piso:P2'. */
export const nudoDeDnKey = (dnKey: string): string => dnKey.slice(dnKey.lastIndexOf('|') + 1);

/** Piso al que apunta el nudo de la clave del Ø (`piso:<nombre>` o `plan:<planId>`).
 *  Ej: nudo 'piso:P2' → la fila de P2; 'plan:A' → la fila con planId A. */
export const pisoDeDnNudo = (pisos: readonly PisoRow[], nudo: string): PisoRow | undefined =>
  pisos.find((f) => nudo === 'piso:' + f.nombre || nudo === 'plan:' + f.planId);

/** Secciones de montante candidatas para el Ø manual de un piso: coinciden por piso (o planId)
 *  y, si el piso fija montanteId, por ese montante. Ej: piso P2 con montante M1 → solo
 *  secciones de P2/M1. */
export const seccionesDnCandidatas = (
  secciones: readonly SeccionMontantePiso[] | undefined,
  piso: PisoRow | undefined,
): SeccionMontantePiso[] =>
  (secciones || []).filter(
    (s) =>
      piso &&
      (s.piso ? s.piso === piso.nombre : s.planId === piso.planId) &&
      (!piso.montanteId || s.montanteId === piso.montanteId),
  );

/** Bajante/montante del dibujo al que corresponde una sección: coincide por id o code con
 *  `montanteId`; si no hay coincidencia y hay un único montante rci en el plano, ese.
 *  Ej: doc con montante M1 y sección montanteId 'M1' → el bajante M1. */
export const montanteObjetivoDn = (
  doc: DocBajantes | null,
  montanteId: string | undefined,
): { id?: string; code?: string; net?: string; tipo?: string } | null | undefined => {
  const mts = (doc?.bajantes || []).filter((b) => b.net === 'rci' && b.tipo === 'montante');
  return (
    mts.find((b) => String(b.id) === String(montanteId) || String(b.code) === String(montanteId)) ||
    (mts.length === 1 ? mts[0] : null)
  );
};

/** Sección del montante tras fijar el Ø manual: 'auto' la devuelve a modo auto y borra el Ø
 *  resuelto; cualquier otro valor la marca manual con ese Ø. Ej: valor '4"' → modo 'manual',
 *  dnResuelto '4"'. */
export const seccionConDn = (s: SeccionMontantePiso, valor: string): SeccionMontantePiso => {
  if (valor === 'auto') {
    const copia = { ...s, modo: 'auto' as const, dnNominal: '' };
    delete copia.dnResuelto;
    return copia;
  }
  return { ...s, modo: 'manual' as const, dnNominal: valor, dnResuelto: valor };
};

/** Lista de secciones de montante con el Ø manual aplicado SOLO a la sección elegida.
 *  Ej: [P3, P2] con cambio en P2/4" → P3 intacta y P2 en manual 4". */
export const seccionesConDnManual = (
  secciones: readonly SeccionMontantePiso[] | undefined,
  sec: SeccionMontantePiso,
  valor: string,
): SeccionMontantePiso[] =>
  (secciones || []).map((s) => {
    if (s.planId !== sec.planId || s.piso !== sec.piso || s.montanteId !== sec.montanteId) return s;
    return seccionConDn(s, valor);
  });

/** Pisos cuyo nudo inicial Gab/Cambio no tiene una única sección de montante asociada (aviso
 *  «Montante pendiente»). Ej: dos secciones con montanteId distinto en P2 → P2 en el set. */
export const pisosMontantePendiente = (
  filas: readonly { desde: string }[],
  floors: readonly Pick<PisoRowF, 'nombre' | 'planId' | 'montanteId'>[],
  secciones: readonly SeccionMontantePiso[],
): Set<string> => {
  const pendientes = new Set<string>();
  for (const f of filas) {
    const piso = pisoDe(f.desde);
    if (!piso) continue;
    const pisoRow = floors.find((x) => x.nombre === piso);
    if (!pisoRow) continue;
    let cand = secciones.filter((s) =>
      s.piso ? s.piso === pisoRow.nombre : pisoRow.planId ? s.planId === pisoRow.planId : false,
    );
    if (pisoRow.montanteId) cand = cand.filter((s) => (s.montanteId || '') === pisoRow.montanteId);
    if (!cand.length || new Set(cand.map((s) => s.montanteId || '')).size > 1) pendientes.add(piso);
  }
  return pendientes;
};
