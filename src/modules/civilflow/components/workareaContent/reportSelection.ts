import type { MemoriaTable } from '../../utils/exportReportFinal.ts';
import { REDES } from '../../constants/uiConfig';
import { REGLAS_NORMATIVAS } from '../../lib/normative/rules.ts';
import { etiquetaEstado, textoAyuda } from '../shared/NormativeInfo.tsx';
import type { ChequeoNormativo } from '../../lib/normative/evaluate.ts';

/** Subconjunto de las tablas del Informe que compone la memoria: lo comparten la descarga,
 *  la vista previa y el inventario de selección (una sola verdad de qué sale). */
export interface TablasMemoria {
  ucSanTable: MemoriaTable | null;
  sanTable: MemoriaTable | null;
  bajVentSanTable: MemoriaTable | null;
  sanAccTable: MemoriaTable | null;
  tuberiasSanTable: MemoriaTable | null;
  llTable: MemoriaTable | null;
  llBajTable: MemoriaTable | null;
  llCanalTable: MemoriaTable | null;
  tuberiasLlTable: MemoriaTable | null;
  ucAfTable: MemoriaTable | null;
  afTable: MemoriaTable | null;
  accAfTable: MemoriaTable | null;
  accAfDiamTable: MemoriaTable | null;
  tuberiasAfTable: MemoriaTable | null;
  buildAcometidaTables: () => MemoriaTable[];
  ucAcTable: MemoriaTable | null;
  acTable: MemoriaTable | null;
  heaterTables: MemoriaTable[];
  accAcTable: MemoriaTable | null;
  accAcDiamTable: MemoriaTable | null;
  tuberiasAcTable: MemoriaTable | null;
  gasTable: MemoriaTable | null;
  buildBombaTables: () => MemoriaTable[];
  buildEpTables: () => MemoriaTable[];
  rciTables: MemoriaTable[];
  normChecks: ChequeoNormativo[];
}

// Opciones del PDF de planos (orig. usuario): equipos (bom/ep) NO son redes de tubería; una
// SUBRED solo se ofrece si su red padre está activa (vent→san, recolectora→ll, rejillas→gas).
export const EQUIPOS_NETS = new Set(['bom', 'ep']);
export const SUBRED_DE: Record<string, string> = {
  vent: 'san',
  recolectora: 'll',
  rejillas: 'gas',
};

/** Redes ofrecidas en el selector «Redes a descargar» del PDF de planos: las activas salvo equipos, y una subred
 * solo con su padre activo. Ej: con san apagada, vent no se ofrece aunque quede marcada. */
export function opcionesRedesPdf(redes: ReadonlySet<string>): string[] {
  return [...redes].filter(
    (n) => !EQUIPOS_NETS.has(n) && (!SUBRED_DE[n] || redes.has(SUBRED_DE[n])),
  );
}

/** Redes que nunca entran a la exportación: las desmarcadas en el selector más toda red del catálogo que no está
 * activa (regla «activa y chequeada»). Ej: af apagada → 'af' oculta aunque el selector nunca la mostrara. */
export function calcularRedesOcultasExport(
  excluidas: ReadonlySet<string>,
  activas: ReadonlySet<string>,
): Set<string> {
  const s = new Set(excluidas);
  for (const r of REDES) if (!activas.has(r.id)) s.add(r.id);
  return s;
}

/** Tabla «Normativa aplicable y resultados» de la memoria: una fila por chequeo con su regla, estado y cita. Ej: un
 * chequeo CUMPLE de velocidad muestra su valor, límite y enlace oficial. */
export function construirTablaNormativa(normChecks: ChequeoNormativo[]): MemoriaTable {
  return {
    title: 'Normativa aplicable y resultados',
    headers: ['Regla', 'Requisito', 'Estado', 'Valor', 'Límite', 'Unidad', 'Cita', 'Enlace'],
    rows: normChecks.map((c) => [
      c.reglaId,
      REGLAS_NORMATIVAS.find((r) => r.id === c.reglaId.split(':')[0])?.titulo ?? c.reglaId,
      etiquetaEstado(c),
      c.valor ?? '—',
      c.limite ?? '—',
      c.unidad || '—',
      `${c.cita}. ${textoAyuda(c)}`,
      c.url || '—',
    ]),
  };
}

/** Prepara las secciones de la memoria según las redes elegidas. Ej: si se desactiva una red principal, hay que
 * revisar también sus secciones dependientes. Etiqueta cada tabla con su red, descarta las nulas y filtra las
 * ocultas conservando el orden de grupos; la tabla de normativa va al final y nunca sale por el filtro. */
export function seleccionarTablasMemoria(args: {
  san: (MemoriaTable | null)[];
  ll: (MemoriaTable | null)[];
  af: (MemoriaTable | null)[];
  aco: MemoriaTable[];
  ac: (MemoriaTable | null)[];
  gas: (MemoriaTable | null)[];
  bom: MemoriaTable[];
  ep: MemoriaTable[];
  rci: (MemoriaTable | null)[];
  normativa: MemoriaTable;
  ocultas: ReadonlySet<string>;
}): MemoriaTable[] {
  const tag = (arr: (MemoriaTable | null)[], red: string): MemoriaTable[] =>
    arr.filter((t): t is MemoriaTable => t !== null).map((t) => ({ ...t, red }));
  return [
    ...tag(args.san, 'san'),
    ...tag(args.ll, 'll'),
    ...tag(args.af, 'af'),
    ...tag(args.aco, 'aco'),
    ...tag(args.ac, 'ac'),
    ...tag(args.gas, 'gas'),
    ...tag(args.bom, 'bom'),
    ...tag(args.ep, 'ep'),
    ...tag(args.rci, 'rci'),
    args.normativa,
    // "Redes a descargar" filtra TAMBIÉN las memorias (orig. usuario): el mismo selector
    // gobierna planos de red y memorias finales — y las redes NO activas tampoco entran
    // (regla "activa y chequeada"; bom/ep SÍ se filtran — están en REDES. Solo aco,
    // no presente en REDES, nunca sale del set).
  ].filter((t) => !t.red || !args.ocultas.has(t.red));
}

/** Todas las tablas de la memoria con su red asignada, sin filtrar: base del inventario de
 *  selección (Configuración de memorias) y de la descarga. Ej: san aporta 5 tablas. */
export function tablasMemoriaConRed(t: TablasMemoria): MemoriaTable[] {
  return seleccionarTablasMemoria({
    san: [t.ucSanTable, t.sanTable, t.bajVentSanTable, t.sanAccTable, t.tuberiasSanTable],
    ll: [t.llTable, t.llBajTable, t.llCanalTable, t.tuberiasLlTable],
    af: [t.ucAfTable, t.afTable, t.accAfTable, t.accAfDiamTable, t.tuberiasAfTable],
    aco: t.buildAcometidaTables(),
    ac: [
      t.ucAcTable,
      t.acTable,
      ...t.heaterTables,
      t.accAcTable,
      t.accAcDiamTable,
      t.tuberiasAcTable,
    ],
    gas: [t.gasTable],
    bom: t.buildBombaTables(),
    ep: t.buildEpTables(),
    rci: t.rciTables,
    normativa: construirTablaNormativa(t.normChecks),
    ocultas: new Set(),
  });
}

/** Tablas finales de la memoria: fuera las redes ocultas y las tablas desmarcadas. La MISMA
 *  lista alimenta la descarga y la vista previa. Ej: con «san|Redes sanitarias» excluida no sale. */
export function tablasDeMemoria(
  t: TablasMemoria,
  ocultas: ReadonlySet<string>,
  excluidasTablas?: ReadonlySet<string>,
): MemoriaTable[] {
  return tablasMemoriaConRed(t).filter(
    (x) =>
      (!x.red || !ocultas.has(x.red)) && (!x.red || !excluidasTablas?.has(`${x.red}|${x.title}`)),
  );
}
