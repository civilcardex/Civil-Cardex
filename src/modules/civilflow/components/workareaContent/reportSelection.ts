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

/** Redes/equipos ofrecidos en el selector «Redes/equipos a descargar»: TODAS las activas
 *  (incluidos los equipos ep = Equipo presión y bom = Bomba aguas residuales) y una subred
 *  solo con su padre activo, en el orden del catálogo. Ej: con san apagada, vent no se ofrece. */
export function opcionesRedesPdf(redes: ReadonlySet<string>): string[] {
  // Todas las activas (incluidos los equipos ep/bom) en el orden del catálogo REDES; una
  // subred solo se ofrece con su padre activo.
  return REDES.map((r) => r.id).filter(
    (n) => redes.has(n) && (!SUBRED_DE[n] || redes.has(SUBRED_DE[n])),
  );
}

/** Redes que se listan en «Configuración de memorias»: las mismas de planos más los equipos
 *  (ep = Equipo presión · bom = Bomba aguas residuales) que tengan tablas de memoria, en el
 *  orden del catálogo. Ej: ep con 13 tablas → ['san', …, 'ep', 'bom', 'rci']. */
export function opcionesRedesMemoria(
  redesPdf: readonly string[],
  redesConTablas: readonly string[],
): string[] {
  const todas = new Set(redesPdf);
  for (const r of redesConTablas) if (EQUIPOS_NETS.has(r)) todas.add(r);
  return REDES.map((r) => r.id).filter((id) => todas.has(id));
}

/** Categorías de las tablas de la memoria EPC, en el orden de la memoria del HTML V24. */
const GRUPOS_TABLAS_EP: { titulo: string; coincide: (titulo: string) => boolean }[] = [
  { titulo: 'Generalidades', coincide: (t) => t.startsWith('Memoria EPC ·') },
  { titulo: 'Entrada y configuración', coincide: (t) => /^[1-3]\. /.test(t) },
  { titulo: 'Cálculo hidráulico', coincide: (t) => /^[4-8]\. /.test(t) },
  { titulo: 'Diámetros', coincide: (t) => t.startsWith('9.') },
  { titulo: 'Cisterna', coincide: (t) => t.startsWith('10. Cisterna') },
  {
    titulo: 'Equipo sugerido y recomendaciones',
    coincide: (t) => /Equipo sugerido|Recomendaciones/.test(t),
  },
];

/** Agrupa las tablas de EPC por categoría para «Configuración de memorias», igual que los
 *  grupos de RCI. Las tablas desconocidas caen en «Otras» al final.
 *  Ej: ['Memoria EPC · Datos generales', '1. Parámetros…', '3. Configuración…'] →
 *  [Generalidades (1), Entrada y configuración (2)]. */
export function agruparTablasEp<T extends { id: string; titulo: string }>(
  tablas: readonly T[],
): Array<{ titulo: string; tablas: T[] }> {
  const usadas = new Set<string>();
  const grupos: Array<{ titulo: string; tablas: T[] }> = [];
  for (const g of GRUPOS_TABLAS_EP) {
    const ts = tablas.filter((t) => !usadas.has(t.id) && g.coincide(t.titulo));
    for (const t of ts) usadas.add(t.id);
    if (ts.length) grupos.push({ titulo: g.titulo, tablas: ts });
  }
  const otras = tablas.filter((t) => !usadas.has(t.id));
  if (otras.length) grupos.push({ titulo: 'Otras', tablas: otras });
  return grupos;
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
 * ocultas conservando el orden de grupos. La tabla de normativa NO entra a la memoria final
 * (ped. usuario 2026-12-30): `args.normativa` se conserva en la firma pero no se incluye. */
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
