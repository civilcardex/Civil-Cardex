/** Corte del edificio por tipologías (ElevSvg) y textos del perfil de presiones: pisos apilados
 *  por NPT (Nivel de Piso Terminado), coloreados por tipología, con montante y bomba. Ej:
 *  <ElevSvg pisos={estado.pisos.rows} groups={tips} zBomba={estado.pisos.zBomba} />.
 *  Las bandas y las vistas viven en buildingElevation.tsx; las notas, en buildingNotes.tsx. */
import type { NumIn, PisoRow, Tipologia, Tips } from '../../lib/rci/types';
import { num } from '../../lib/rci/hydraulics';
import { COL_TEMA } from './RCISvgSchemas';
import { ELEV_MAX, elevCompact, elevScale, tipOfDeGrupos } from './buildingElevation';

export {
  PF_NOTAS,
  PERFIL_SIDE_INFO,
  perfilSideFilas,
  type NotaRci,
  type FilaPerfilSide,
} from './buildingNotes';

/* ---------------- Componente ---------------- */

/** Corte del edificio por tipologías: a escala de NPT (Nivel de Piso Terminado) hasta ELEV_MAX
 *  pisos; arriba de eso (o con compact) agrupa pisos consecutivos de la misma tipología. Ej:
 *  <ElevSvg pisos={estado.pisos.rows} groups={tips} zBomba={estado.pisos.zBomba} compact />. */
export function ElevSvg({
  pisos,
  groups,
  zBomba,
  compact,
}: {
  pisos: PisoRow[];
  groups: Tips | Tipologia[];
  zBomba?: NumIn;
  compact?: boolean;
}) {
  const grupos = Array.isArray(groups) ? groups : groups.groups;
  const tipOf = Array.isArray(groups) ? tipOfDeGrupos(pisos.length, grupos) : groups.tipOf;
  const n = pisos.filter((p) => num(p.npt) !== null).length;
  const zb = num(zBomba) ?? 0;
  const usarCompact = compact ?? n > ELEV_MAX;
  const c = COL_TEMA;
  return usarCompact
    ? elevCompact(pisos, grupos, tipOf, zb, c)
    : elevScale(pisos, grupos, tipOf, zb, c);
}
