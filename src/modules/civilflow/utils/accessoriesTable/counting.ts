import { ACC_MED_CODOS, CODO_90_IDS, type HidroEntry } from '../sanFittingsCatalog.ts';
import type { RamalDibujo, TribDibujo } from './collection';
import type { Tramo } from '../../context/tramosReducer';
import { contarTramo, pulgDeTramo } from './tramoAccessoryCounts.ts';

/** Añade un accesorio al total de un diámetro. */
export type AddAcc = (diam: string, accId: string, count: number) => void;

/**
 * Conteo de accesorios por diámetro: codons de mitad de ramal, uniones sanÑvent, yees y
 * accesorios de extremo. Devuelve el total y las dos funciones que usa el bloque de bushing.
 */
export function contarAccesorios(
  net: 'san' | 'll' | 'af' | 'ac' | 'gas' | 'rci',
  catalog: { id: string; nombre: string }[],
  summaryCatalog: { id: string; nombre: string }[],
  drawingRamales: RamalDibujo[],
  tribDrawing: TribDibujo[],
  yeeDiams: Record<string, { simple: string[]; doble: string[] }>,
  ventCodoCombos: Record<string, string[]>,
  hidroData: Record<string, HidroEntry>,
  tramos: Tramo[],
): {
  totals: Record<string, Record<string, number>>;
  pulgById: Record<string, number>;
  accMedCodoCounts: Record<string, Record<string, number>>;
  accMed45Counts: Record<string, Record<string, number>>;
  addAcc: AddAcc;
  countAccMedCodos: (r: { id: string; planId: string; accMed?: Record<string, string> }) => void;
} {
  const totals: Record<string, Record<string, number>> = {};
  // El codo sube/baja es el MISMO codo 90° — la distinción solo dice cómo se instala (apunta
  // hacia arriba o hacia abajo), no cambia la pieza. En AF/AC/LL todo codo de 90° (rc/rm/rl y
  // sube/baja, a mitad de ramal o en un extremo) se resume en la columna "Codo medio 90°"; en
  // san se generaliza a "Codo 90°".
  const codoTarget = (id: string): string => {
    if (net !== 'san' && CODO_90_IDS.has(id)) return 'codoMedio90';
    if (id === 'codo90rmSube' || id === 'codo90rmBaja') return 'codo90rm';
    // Gas: sube/baja suman en su tipo base (estándar o radio largo) — misma pieza, otra
    // orientación de instalación.
    if (id === 'codos_90_std_sube' || id === 'codos_90_std_baja') return 'codos_90_std';
    if (id === 'codos_90_rl_sube' || id === 'codos_90_rl_baja') return 'codos_90_rl';
    return id;
  };
  const addAcc = (diam: string, accId: string, count: number) => {
    const targetId = codoTarget(accId);
    // ponytail: skip ids not in the summary catalog (e.g. sifón) — avoid NaN on undefined column
    if (!summaryCatalog.some((a) => a.id === targetId)) return;
    if (!totals[diam]) {
      totals[diam] = {};
      for (const a of summaryCatalog) totals[diam][a.id] = 0;
    }
    totals[diam][targetId] += count;
  };

  // Codons de mitad de ramal (accMed) por tramo — se cuentan desde los marcadores del dibujo en
  // la columna "Codo medio 90°" (abajo) y esa misma porción se resta de lo que calcHydroAccessories
  // arrastró a hidroData con el id de catálogo del codo elegido, para no contarla dos veces. El
  // codo de 45° (codo45rc) va en su propia fila de catálogo, con el mismo patrón de dedupe.
  /* Ramales del dibujo por `id-planId`: para la regla «Ø del punto» (vértices accMed de un
     ramal que cambia de diámetro). Ej: 'RAF2-7' → su RamalDibujo con accMed y pts. */
  const ramalPorClave = new Map(
    [...drawingRamales, ...tribDrawing].map((r) => [`${r.id}-${r.planId}`, r]),
  );
  const accMedCodoCounts: Record<string, Record<string, number>> = {};
  const accMed45Counts: Record<string, Record<string, number>> = {};
  const countAccMedCodos = (r: { id: string; planId: string; accMed?: Record<string, string> }) => {
    if (!r.accMed) return;
    const key = String(r.id) + '-' + String(r.planId);
    const m = (accMedCodoCounts[key] = accMedCodoCounts[key] || {});
    const m45 = (accMed45Counts[key] = accMed45Counts[key] || {});
    for (const accId of Object.values(r.accMed)) {
      if (ACC_MED_CODOS.has(accId)) m[accId] = (m[accId] || 0) + 1;
      else if (accId === 'codo45rc') m45['codo45rc'] = (m45['codo45rc'] || 0) + 1;
    }
  };
  for (const r of drawingRamales) countAccMedCodos(r);
  for (const r of tribDrawing) countAccMedCodos(r);

  // Mapa id→pulgadas de los tramos, para respaldar el diámetro de ramales del dibujo cuyo
  // string `diametro` venga vacío (AF/AC guardan el número en diamDisPulg/diamPulg).
  const pulgById: Record<string, number> = {};
  for (const t of tramos) {
    if (t.esBajante) continue;
    const p = pulgDeTramo(t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg);
    pulgById[t.id] = p;
    pulgById[`${t.id}-${t.planId}`] = p;
  }

  // Extremos con aparato por tramo (del dibujo): el símbolo de aparato (inodoro, lavamanos...)
  // representa la conexión física — cada uno lleva un codo 90 del diámetro del extremo. Los
  // accesorios del extremo viajan junto al aparato para el dedupe (sifón ya produce un 90).
  const extremoSan = new Map<
    string,
    { apIni?: string; apFin?: string; accIni?: string; accFin?: string }
  >();
  for (const r of [...drawingRamales, ...tribDrawing]) {
    extremoSan.set(`${r.id}-${r.planId}`, {
      apIni: r.aparatoInicio || undefined,
      apFin: r.aparatoFin || undefined,
      accIni: r.accesorioInicio || undefined,
      accFin: r.accesorioFin || undefined,
    });
  }

  tramos.forEach((t) =>
    contarTramo(t, {
      net,
      catalog,
      hidroData,
      yeeDiams,
      ventCodoCombos,
      ramalPorClave,
      accMedCodoCounts,
      accMed45Counts,
      extremoSan,
      addAcc,
    }),
  );

  // 14. Bajante — ramal accessories (any net, not only sanitary)
  // simple (codo 90° del bajante + Y simple) / double (2×codo45 + Y doble) + bushing per spec
  return { totals, pulgById, accMedCodoCounts, accMed45Counts, addAcc, countAccMedCodos };
}
